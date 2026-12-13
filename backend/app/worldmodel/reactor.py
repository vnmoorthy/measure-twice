"""FastPAN2 world model via the Reactor Generations API, with a process-wide token-bucket scheduler
and a content-addressed cache (first-frame hash + caption + seed + model)."""
from __future__ import annotations

import asyncio
import hashlib
import json
import os
import random
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Callable, Optional

import httpx

BASE = "https://api.reactor.inc"
MODEL = "reactor/fast-pan2"


class TokenBucket:
    """Reactor default quota: 10 generations/min, burst 3. Live requests pre-empt batch requests."""

    def __init__(self, capacity: int = 3, refill_s: float = 6.5):
        self.capacity = capacity
        self.refill_s = refill_s
        self.tokens = float(capacity)
        self.t = time.monotonic()
        self.queued = 0
        self._cond = asyncio.Condition()
        self._waiting_live = 0

    def _refill(self):
        now = time.monotonic()
        self.tokens = min(self.capacity, self.tokens + (now - self.t) / self.refill_s)
        self.t = now

    def snapshot(self) -> dict:
        self._refill()
        return {"tokens": round(self.tokens, 2), "capacity": self.capacity, "refill_s": self.refill_s, "queued": self.queued}

    async def acquire(self, priority: str = "live"):
        self.queued += 1
        if priority == "live":
            self._waiting_live += 1
        try:
            while True:
                self._refill()
                if self.tokens >= 1 and (priority == "live" or self._waiting_live == 0):
                    self.tokens -= 1
                    return
                wait = max(0.2, (1 - self.tokens) * self.refill_s)
                await asyncio.sleep(min(wait, 1.0))
        finally:
            self.queued -= 1
            if priority == "live":
                self._waiting_live -= 1

    def penalize(self, seconds: float):
        """On 429, drain the bucket so everyone backs off (does not stack across concurrent 429s)."""
        self._refill()
        self.tokens = min(self.tokens, -seconds / self.refill_s)


BUCKET = TokenBucket()


@dataclass
class Clip:
    video: Path
    last_frame: Optional[Path]
    caption: str
    latency_s: float
    cached: bool
    generation_id: str = ""


class ReactorFastPAN2:
    name = "FastPAN2 (Reactor)"

    def __init__(self, cache_dir: Path, api_key: Optional[str] = None, replay_only: bool = False):
        self.key = api_key or os.environ.get("REACTOR_API_KEY", "")
        self.cache_dir = cache_dir
        cache_dir.mkdir(parents=True, exist_ok=True)
        self._uploads: dict[str, tuple[str, float]] = {}  # image sha -> (file_id, uploaded_at); ids live 24 h
        self._client = httpx.AsyncClient(timeout=httpx.Timeout(60, connect=15))
        self.replay_only = replay_only

    @property
    def available(self) -> bool:
        return bool(self.key)

    def _h(self) -> dict:
        return {"Authorization": f"Bearer {self.key}", "Content-Type": "application/json"}

    @staticmethod
    def sha(b: bytes) -> str:
        return hashlib.sha256(b).hexdigest()

    def cache_key(self, image_sha: str, prompt: str, seed: int, seconds: int, mode: str) -> str:
        return self.sha(json.dumps([MODEL, image_sha, prompt, seed, seconds, mode]).encode())[:24]

    def cached(self, key: str) -> Optional[Clip]:
        d = self.cache_dir / key
        if (d / "output.mp4").exists():
            meta = json.loads((d / "meta.json").read_text()) if (d / "meta.json").exists() else {}
            return Clip(d / "output.mp4", d / "last_frame.png" if (d / "last_frame.png").exists() else None,
                        meta.get("caption", ""), meta.get("latency_s", 0.0), True, meta.get("generation_id", ""))
        return None

    async def upload(self, image: Path) -> str:
        data = image.read_bytes()
        s = self.sha(data)
        if s in self._uploads and time.time() - self._uploads[s][1] < 20 * 3600:
            return self._uploads[s][0]
        mime = "image/png" if image.suffix.lower() == ".png" else "image/jpeg"
        r = await self._client.post(f"{BASE}/files", headers=self._h(), json={"name": image.name, "size": len(data), "mime_type": mime})
        r.raise_for_status()
        f = r.json()
        put = await self._client.put(f["presigned_url"], content=data, headers={"Content-Type": mime}, timeout=300)
        put.raise_for_status()
        self._uploads[s] = (f["file_id"], time.time())
        return f["file_id"]

    async def generate(self, image: Optional[Path], prompt: str, seed: int, seconds: int = 5, prompt_mode: str = "raw",
                       priority: str = "live", on_status: Optional[Callable[[str], None]] = None) -> Clip:
        img_sha = self.sha(image.read_bytes()) if image else "none"
        key = self.cache_key(img_sha, prompt, seed, seconds, prompt_mode)
        hit = self.cached(key)
        if hit:
            return hit
        if not self.available or self.replay_only:
            raise RuntimeError("replay mode: no cached rollout for this exact request" if self.replay_only else "REACTOR_API_KEY not set and no cached rollout for this request")
        t0 = time.monotonic()
        file_id = None
        for attempt in range(3):
            try:
                file_id = await self.upload(image) if image else None
                break
            except httpx.HTTPError:
                if attempt == 2:
                    raise
                await asyncio.sleep(2 + attempt * 3)
        body = {"model": MODEL, "input": {"prompt": prompt, "seconds": seconds, "seed": seed, "prompt_mode": prompt_mode}}
        if file_id:
            body["input"]["starting_frame"] = file_id
        gen_id = None
        for attempt in range(8):
            await BUCKET.acquire(priority)
            if on_status:
                on_status("submitted")
            try:
                r = await self._client.post(f"{BASE}/generations", headers=self._h(), json=body)
            except httpx.TimeoutException:
                # the request may have created a generation; do NOT blindly resubmit in a tight loop
                await asyncio.sleep(5)
                continue
            if r.status_code == 202:
                gen_id = r.json()["id"]
                break
            if r.status_code in (429, 503):
                ra = float(r.headers.get("Retry-After", 10)) + random.uniform(0, 2)
                BUCKET.penalize(ra)
                await asyncio.sleep(ra)
                continue
            if r.status_code == 400 and "starting_frame" in r.text:
                self._uploads.clear()   # expired upload: re-upload once
                body["input"]["starting_frame"] = await self.upload(image)
                continue
            raise RuntimeError(f"Reactor {r.status_code}: {r.text[:400]}")
        if not gen_id:
            raise RuntimeError("Reactor: could not submit generation (rate limited)")
        if on_status:
            on_status("running")
        deadline = time.monotonic() + 240
        while True:
            if time.monotonic() > deadline:
                raise RuntimeError(f"FastPAN2 generation {gen_id} timed out after 240 s")
            await asyncio.sleep(2.5)
            try:
                g = await self._client.get(f"{BASE}/generations/{gen_id}", headers=self._h())
            except httpx.HTTPError:
                continue   # transient poll error: keep polling the SAME generation (never resubmit)
            if g.status_code in (502, 503, 504):
                await asyncio.sleep(float(g.headers.get("Retry-After", 5)))
                continue
            g.raise_for_status()
            j = g.json()
            if j["status"] == "succeeded":
                break
            if j["status"] == "failed":
                err = j.get("error") or {}
                raise RuntimeError(f"FastPAN2 failed: {err.get('code')}: {err.get('message')}")
            if j["status"] not in ("queued", "running"):
                raise RuntimeError(f"FastPAN2 unexpected status {j['status']}")
        d = self.cache_dir / key
        d.mkdir(parents=True, exist_ok=True)
        caption = prompt
        for f in j["files"]:
            resp = await self._client.get(f["url"], timeout=300)
            if resp.status_code in (401, 403):  # signed URL expired: refresh by polling again
                j2 = (await self._client.get(f"{BASE}/generations/{gen_id}", headers=self._h())).json()
                url = next(x["url"] for x in j2["files"] if x["name"] == f["name"])
                resp = await self._client.get(url, timeout=300)
            resp.raise_for_status()
            tmp = d / (f["name"] + ".part")
            tmp.write_bytes(resp.content)
            tmp.rename(d / f["name"])
        try:
            res = json.loads((d / "result.json").read_text())
            msg = next(m for m in res["messages"] if m["type"] == "clip_generated")
            caption = msg["data"]["clip"].get("caption") or prompt
        except Exception:
            pass
        latency = round(time.monotonic() - t0, 1)
        (d / "meta.json").write_text(json.dumps({"caption": caption, "latency_s": latency, "generation_id": gen_id, "seed": seed}))
        return Clip(d / "output.mp4", d / "last_frame.png" if (d / "last_frame.png").exists() else None, caption, latency, False, gen_id)

    async def aclose(self):
        await self._client.aclose()
