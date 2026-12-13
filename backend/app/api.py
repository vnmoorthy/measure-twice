"""FastAPI app: REST + SSE. Serves media and (if built) the frontend."""
from __future__ import annotations

import asyncio
import json
import os
from pathlib import Path
from typing import Any, Optional, Union

from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parents[2]
load_dotenv(ROOT / ".env")

from fastapi import FastAPI, File, HTTPException, Request, UploadFile  # noqa: E402
from fastapi.middleware.cors import CORSMiddleware  # noqa: E402
from fastapi.responses import FileResponse, JSONResponse  # noqa: E402
from fastapi.staticfiles import StaticFiles  # noqa: E402
from pydantic import BaseModel  # noqa: E402
from sse_starlette.sse import EventSourceResponse  # noqa: E402

from .core.models import Layout  # noqa: E402
from .presets import PRESETS  # noqa: E402
from .runner import DATA, Engine  # noqa: E402

app = FastAPI(title="Measure Twice", version="1.0.0", description="Simulate twice, act once — PAN 2 rehearsal + hash-locked predictions + physics referee.")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])
engine: Engine = None  # type: ignore


@app.on_event("startup")
async def _startup():
    global engine
    engine = Engine()


class SceneIn(BaseModel):
    layout: Layout


class RunIn(BaseModel):
    scene_id: str
    objective: str = ""
    n_plans: int = 4
    n_seeds: int = 2
    command: Optional[str] = None
    priority: str = "live"


class ActIn(BaseModel):
    plans: Union[str, list[str]] = "all"


class HumanIn(BaseModel):
    plan_id: str
    outcome: dict[str, Any]


def _run_or_404(rid: str) -> dict:
    run = engine.get_run(rid)
    if not run:
        raise HTTPException(404, "run not found")
    return run


@app.get("/api/health")
async def health():
    return engine.health()


@app.get("/api/presets")
async def presets():
    return PRESETS


@app.post("/api/scenes")
async def create_scene(body: SceneIn):
    if not body.layout.objects:
        raise HTTPException(400, "add at least one object")
    ids = [o.id for o in body.layout.objects]
    if len(set(ids)) != len(ids):
        raise HTTPException(400, "object ids must be unique")
    if len(ids) > 8:
        raise HTTPException(400, "at most 8 objects")
    for o in body.layout.objects:
        if not o.id or o.id == "pusher" or not o.id.replace("_", "").replace("-", "").isalnum():
            raise HTTPException(400, f"invalid object id '{o.id}'")
        if o.kind == "tower" and not (1 <= o.levels <= 8):
            raise HTTPException(400, "tower levels must be 1..8")
        if not (-0.56 <= o.x <= 0.56 and -0.36 <= o.y <= 0.36):
            raise HTTPException(400, f"{o.id} is off the table")
    objs = body.layout.objects
    for i, a in enumerate(objs):
        for b in objs[i + 1:]:
            if (a.x - b.x) ** 2 + (a.y - b.y) ** 2 < 0.09 ** 2:
                raise HTTPException(400, f"{a.id} and {b.id} overlap — move them apart")
    try:
        return await engine.create_twin_scene(body.layout)
    except Exception as e:  # noqa: BLE001
        raise HTTPException(500, f"render failed: {e}")


@app.post("/api/scenes/photo")
async def create_photo_scene(file: UploadFile = File(...)):
    data = await file.read()
    if len(data) > 20 * 1024 * 1024:
        raise HTTPException(413, "image too large")
    try:
        return await engine.create_photo_scene(data, Path(file.filename or "x.jpg").suffix)
    except Exception as e:  # noqa: BLE001
        raise HTTPException(400, f"could not use that image: {str(e)[:160]}")


@app.get("/api/scenes/{sid}")
async def get_scene(sid: str):
    s = engine.ledger.get_scene(sid)
    if not s:
        raise HTTPException(404, "scene not found")
    return s


@app.post("/api/runs")
async def create_run(body: RunIn):
    if not body.objective and not body.command:
        raise HTTPException(400, "objective or command required")
    try:
        return await engine.create_run(body.scene_id, body.objective, body.n_plans, body.n_seeds, body.command,
                                       "batch" if body.priority == "batch" else "live")
    except KeyError:
        raise HTTPException(404, "scene not found")


@app.get("/api/runs")
async def list_runs():
    return [{"id": r["id"], "objective": r["objective"], "status": r["status"], "created_at": r["created_at"],
             "first_frame_url": r["scene"]["first_frame_url"]} for r in engine.ledger.all_runs()[:50]]


@app.get("/api/runs/{rid}")
async def get_run(rid: str):
    return _run_or_404(rid)


@app.get("/api/runs/{rid}/events")
async def run_events(rid: str, request: Request):
    _run_or_404(rid)
    q = engine.hub.subscribe(rid)

    async def gen():
        try:
            yield {"event": "snapshot", "data": json.dumps(engine.get_run(rid))}
            while True:
                if await request.is_disconnected():
                    break
                try:
                    ev = await asyncio.wait_for(q.get(), timeout=15)
                    yield {"event": ev["type"], "data": json.dumps(ev["data"])}
                except asyncio.TimeoutError:
                    yield {"event": "ping", "data": "{}"}
        finally:
            engine.hub.unsubscribe(rid, q)

    return EventSourceResponse(gen())


@app.post("/api/runs/{rid}/lock")
async def lock(rid: str):
    _run_or_404(rid)
    try:
        return engine.lock(rid)
    except ValueError as e:
        raise HTTPException(409, str(e))


@app.post("/api/runs/{rid}/act", status_code=202)
async def act(rid: str, body: ActIn):
    _run_or_404(rid)
    try:
        engine.act(rid, body.plans)
    except PermissionError as e:
        raise HTTPException(409, str(e) or "not locked")
    return {"ok": True}


@app.post("/api/runs/{rid}/human")
async def human(rid: str, body: HumanIn):
    _run_or_404(rid)
    try:
        return engine.human(rid, body.plan_id, body.outcome)
    except PermissionError as e:
        raise HTTPException(409, str(e) or "not locked")
    except (KeyError, StopIteration, ValueError) as e:
        raise HTTPException(400, f"bad outcome: {e}")


@app.get("/api/runs/{rid}/export")
async def export(rid: str):
    _run_or_404(rid)
    return engine.export(rid)


@app.get("/api/ledger")
async def ledger():
    return engine.ledger_view()


@app.get("/api/metrics")
async def metrics():
    return engine.ledger.metrics()


@app.get("/api/breaks")
async def breaks():
    return engine.breaks()


DATA.mkdir(parents=True, exist_ok=True)
for sub in ("scenes", "cache", "runs"):  # never expose the ledger database or anything else under DATA
    (DATA / sub).mkdir(parents=True, exist_ok=True)
    app.mount(f"/media/{sub}", StaticFiles(directory=str(DATA / sub)), name=f"media-{sub}")

DIST = (ROOT / "frontend" / "dist").resolve()


@app.get("/{path:path}")
async def spa(path: str):
    if not (DIST / "index.html").exists():
        return JSONResponse({"detail": "UI not built — run `cd frontend && pnpm build` (API is at /api)"}, status_code=404)
    f = (DIST / path).resolve()
    if path and f.is_file() and f.is_relative_to(DIST):
        cache = "public, max-age=31536000, immutable" if path.startswith("assets/") else "no-cache"
        return FileResponse(f, headers={"Cache-Control": cache})
    return FileResponse(DIST / "index.html", headers={"Cache-Control": "no-cache"})
