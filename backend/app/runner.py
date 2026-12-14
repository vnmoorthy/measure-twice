"""Run orchestration: plan → caption → imagine (FastPAN2) → judge → gate → lock → act (referee) → score."""
from __future__ import annotations

import asyncio
import hashlib
import json
import os
import time
import uuid
from collections import defaultdict
from pathlib import Path
from typing import Any, Optional

from .core.action import DIR_WORDS, staging
from .core.models import DISTANCE_M, ActionSpec, Layout, Outcome, SceneObject
from .ledger import Ledger, canon
from .reasoner import predicate as P
from .reasoner.caption import compile_caption, lint, plan_label, serialize, template_scene_block, validate
from .reasoner.llm import Judge, Planner
from .twin import referee
from .twin.render import blender_available, render_clip, render_first_frame, sample_frames
from .worldmodel.reactor import BUCKET, ReactorFastPAN2

DATA = Path(os.environ.get("MT_DATA", Path(__file__).resolve().parents[1] / "data"))
SEEDS = [11, 23]
PLAN_IDS = ["A", "B", "C", "D"]


def media_url(p: Path) -> str:
    return "/media/" + str(p.resolve().relative_to(DATA.resolve()))


def _ckey(*parts) -> str:
    return hashlib.sha256(json.dumps(parts, sort_keys=True, default=str).encode()).hexdigest()[:24]


def cache_get(kind: str, key: str):
    f = DATA / "llm_cache" / kind / f"{key}.json"
    return json.loads(f.read_text()) if f.exists() else None


def cache_put(kind: str, key: str, value) -> None:
    d = DATA / "llm_cache" / kind
    d.mkdir(parents=True, exist_ok=True)
    tmp = d / f"{key}.tmp"
    tmp.write_text(json.dumps(value))
    tmp.rename(d / f"{key}.json")


class Hub:
    """Per-run event fan-out for SSE + recorded timeline (used for exports / static demo)."""

    def __init__(self):
        self.subs: dict[str, list[asyncio.Queue]] = defaultdict(list)
        self.timeline: dict[str, list[dict]] = defaultdict(list)
        self.t0: dict[str, float] = {}

    def subscribe(self, rid: str) -> asyncio.Queue:
        q: asyncio.Queue = asyncio.Queue()
        self.subs[rid].append(q)
        return q

    def unsubscribe(self, rid: str, q: asyncio.Queue):
        if q in self.subs[rid]:
            self.subs[rid].remove(q)

    def emit(self, rid: str, type_: str, data: dict):
        t0 = self.t0.setdefault(rid, time.time())
        data = json.loads(json.dumps(data))  # snapshot: later mutations must not rewrite history
        self.timeline[rid].append({"t": round(time.time() - t0, 2), "type": type_, "data": data})
        for q in list(self.subs[rid]):
            q.put_nowait({"type": type_, "data": data})


class Engine:
    def __init__(self):
        DATA.mkdir(parents=True, exist_ok=True)
        self.ledger = Ledger(DATA / "ledger.sqlite")
        self.replay_only = os.environ.get("MT_MODE", "live") == "replay"
        self.wm = ReactorFastPAN2(DATA / "cache", replay_only=self.replay_only)
        self.planner = Planner()
        self.judge = Judge()
        self.hub = Hub()
        self.runs: dict[str, dict] = {}
        self.tasks: set[asyncio.Task] = set()
        self.priority: dict[str, str] = {}
        # runs orphaned by a restart can never finish: close them out honestly
        for r in self.ledger.all_runs():
            if r.get("status") in ("planning", "imagining", "judging"):
                r["status"], r["error"] = "error", "interrupted by a server restart"
                self.ledger.put_run(r)
            elif r.get("status") == "acting":
                r["status"] = "locked"
                self.ledger.put_run(r)

    # --------------------------------------------------------------- helpers
    def health(self) -> dict:
        return {"reactor": self.wm.available and not self.replay_only, "anthropic": self.planner.available, "openai": self.judge.available,
                "blender": blender_available(), "mode": "replay" if (self.replay_only or not self.wm.available) else "live", "bucket": BUCKET.snapshot()}

    def _spawn(self, coro):
        t = asyncio.create_task(coro)
        self.tasks.add(t)
        t.add_done_callback(self.tasks.discard)
        return t

    def save(self, run: dict):
        self.ledger.put_run(run)

    def get_run(self, rid: str) -> Optional[dict]:
        return self.runs.get(rid) or self.ledger.get_run(rid)

    def emit(self, run: dict, type_: str, data: dict, save: bool = True):
        if save:
            self.save(run)
        self.hub.emit(run["id"], type_, data)

    def set_status(self, run: dict, status: str):
        run["status"] = status
        self.emit(run, "status", {"status": status})

    # --------------------------------------------------------------- scenes
    async def create_twin_scene(self, layout: Layout) -> dict:
        sid = "s_" + hashlib.sha256(canon(layout.model_dump()).encode()).hexdigest()[:12]
        existing = self.ledger.get_scene(sid)
        ff = DATA / "scenes" / sid / "first_frame.png"
        if existing and ff.exists():
            return existing
        await render_first_frame(layout.model_dump(), ff.parent)
        scene = {"id": sid, "kind": "twin", "layout": layout.model_dump(), "objects": [{"id": o.id, "label": o.label} for o in layout.objects],
                 "first_frame_url": media_url(ff), "created_at": time.time()}
        self.ledger.put_scene(scene)
        return scene

    async def create_photo_scene(self, data: bytes, suffix: str) -> dict:
        from PIL import Image
        import io
        sid = "p_" + hashlib.sha256(data).hexdigest()[:12]
        d = DATA / "scenes" / sid
        d.mkdir(parents=True, exist_ok=True)
        img = Image.open(io.BytesIO(data)).convert("RGB")
        # crop to 16:9 ourselves so PAN 2's centre-crop never cuts objects
        w, h = img.size
        tw, th = (w, int(w * 9 / 16)) if w * 9 / 16 <= h else (int(h * 16 / 9), h)
        img = img.crop(((w - tw) // 2, (h - th) // 2, (w - tw) // 2 + tw, (h - th) // 2 + th)).resize((1248, 704))
        ff = d / "first_frame.png"
        img.save(ff)
        objs = await self.planner.detect_objects(ff)
        layout = Layout(objects=[SceneObject(**{**o, "x": max(-0.55, min(0.55, o["x"])), "y": max(-0.35, min(0.35, o["y"]))}) for o in objs])
        scene = {"id": sid, "kind": "photo", "layout": layout.model_dump(), "objects": [{"id": o.id, "label": o.label} for o in layout.objects],
                 "first_frame_url": media_url(ff), "created_at": time.time()}
        self.ledger.put_scene(scene)
        return scene

    # --------------------------------------------------------------- runs
    async def create_run(self, scene_id: str, objective: str, n_plans: int = 4, n_seeds: int = 2, command: Optional[str] = None,
                         priority: str = "live") -> dict:
        scene = self.ledger.get_scene(scene_id)
        if not scene:
            raise KeyError("scene not found")
        rid = "r_" + uuid.uuid4().hex[:10]
        if command:
            n_plans, objective = 1, command
        run = {"id": rid, "scene": scene, "objective": objective, "status": "planning", "plans": [], "predicate": None,
               "selected_plan_id": None, "lock": None, "replay": self.replay_only or not self.wm.available, "created_at": time.time(),
               "n_seeds": max(1, min(2, n_seeds)), "preflight": bool(command)}
        self.runs[rid] = run
        self.priority[rid] = priority
        self.hub.t0[rid] = time.time()
        self.save(run)
        self._spawn(self._imagine(run, max(1, min(4, n_plans))))
        return run

    def _action_text(self, spec: ActionSpec, layout: Layout) -> str:
        o = layout.get(spec.target)
        side, toward = DIR_WORDS[spec.approach]
        return f"push the {o.label} {side} about {int(DISTANCE_M[spec.distance] * 100)} cm {toward}, {'slowly' if spec.speed == 'gentle' else 'fast'}"

    async def _imagine(self, run: dict, n_plans: int):
        try:
            scene = run["scene"]
            layout = Layout(**scene["layout"])
            ff = DATA / scene["first_frame_url"].removeprefix("/media/")
            self.emit(run, "log", {"message": f"Conceptual reasoner ({self.planner.available and 'Claude Opus 5.5' or 'template'}) planning…"})
            pkey = _ckey(scene["id"], run["objective"].strip().lower(), n_plans)
            cached_plan = cache_get("plans", pkey)
            if cached_plan:
                out = {**cached_plan, "plans": [ActionSpec(**p) for p in cached_plan["plans"]]}
                self.emit(run, "log", {"message": "Rehearsed scene + objective: reusing the locked-in plan set (cache)."})
            else:
                out = await self.planner.plan(layout, run["objective"], n_plans, ff)
                if not out.get("planner_error"):
                    cache_put("plans", pkey, {**out, "plans": [p.model_dump() for p in out["plans"]]})
            if out.get("planner_error"):
                self.emit(run, "log", {"message": "Planner fell back to templates: " + out["planner_error"][:160]})
            labels = {o.id: o.label for o in layout.objects}
            run["predicate"] = {"json": out["predicate"], "text": P.to_text(out["predicate"], labels)}
            run["scene_block"] = out["scene_block"]
            self.emit(run, "predicate", run["predicate"])
            plans = []
            for pid, spec in zip(PLAN_IDS, out["plans"]):
                cap = compile_caption(spec, layout, out["scene_block"], with_paddle=scene["kind"] == "twin")
                if not lint(cap)["ok"]:  # LLM scene block leaked an outcome word: use the deterministic block
                    out["scene_block"] = template_scene_block(layout)
                    run["scene_block"] = out["scene_block"]
                    cap = compile_caption(spec, layout, out["scene_block"], with_paddle=scene["kind"] == "twin")
                errs = validate(cap)
                plans.append({"plan_id": pid, "spec": spec.model_dump(), "label": plan_label(spec, layout), "caption": cap,
                              "lint": {**lint(cap), "schema_errors": errs},
                              "rollouts": [{"seed": s, "status": "queued"} for s in SEEDS[:run["n_seeds"]]],
                              "verdict": None, "reason": None, "referee": {"status": "pending"}})
            run["plans"] = plans
            self.emit(run, "plans", {"plans": plans})
            # pre-push pose frames (contact-free move done before the rehearsal), content-addressed
            self.emit(run, "log", {"message": "Rendering pre-push poses in the digital twin…"})

            async def plan_frame(p):
                spec = ActionSpec(**p["spec"])
                pose = staging(spec, layout)
                key = hashlib.sha256(canon([scene["layout"], [round(pose[0], 4), round(pose[1], 4)], spec.approach]).encode()).hexdigest()[:12]
                d = DATA / "scenes" / scene["id"] / f"pose_{key}"
                f = d / "first_frame.png"
                if not f.exists():
                    tmp = d.parent / f"{d.name}.tmp-{uuid.uuid4().hex[:6]}"
                    if scene["kind"] == "twin":
                        await render_first_frame(scene["layout"], tmp, pusher_pose=pose, along_x=spec.approach in ("left", "right"))
                    else:
                        tmp.mkdir(parents=True, exist_ok=True)
                        (tmp / "first_frame.png").write_bytes(ff.read_bytes())
                    try:
                        tmp.rename(d)
                    except OSError:  # another run rendered the same pose first
                        import shutil
                        shutil.rmtree(tmp, ignore_errors=True)
                p["first_frame_url"] = media_url(f)
                self.emit(run, "plan_frame", {"plan_id": p["plan_id"], "first_frame_url": p["first_frame_url"]}, save=False)

            await asyncio.gather(*[plan_frame(p) for p in plans])
            self.save(run)
            self.set_status(run, "imagining")
            objects = [(o.id, o.label) for o in layout.objects]

            async def one(plan, ri):
                ro = plan["rollouts"][ri]
                spec = ActionSpec(**plan["spec"])

                def st(s):
                    ro["status"] = "running" if s in ("submitted", "running") else s
                    ro["started_at"] = ro.get("started_at") or time.time()
                    self.emit(run, "rollout", {"plan_id": plan["plan_id"], "rollout": ro}, save=False)

                try:
                    pf = DATA / plan["first_frame_url"].removeprefix("/media/")
                    prio = self.priority.get(run["id"], "live")
                    try:
                        clip = await self.wm.generate(pf, serialize(plan["caption"]), ro["seed"], 5, "raw", prio, st)
                    except Exception as e1:  # noqa: BLE001 — one retry for model-side failures (never after a timeout)
                        if "timed out" in str(e1) or "replay mode" in str(e1):
                            raise
                        self.emit(run, "log", {"message": f"rollout {plan['plan_id']}/{ro['seed']} retrying after {type(e1).__name__}"}, save=False)
                        clip = await self.wm.generate(pf, serialize(plan["caption"]), ro["seed"], 5, "raw", prio, st)
                    ro.update(status="judging", video_url=media_url(clip.video), latency_s=clip.latency_s, cached=clip.cached)
                    self.emit(run, "rollout", {"plan_id": plan["plan_id"], "rollout": ro})
                    frames = await sample_frames(clip.video, clip.video.parent / "frames", 8)
                    jkey = _ckey("judge", str(clip.video), objects, self._action_text(spec, layout))
                    hit = cache_get("judge", jkey)
                    if hit:
                        oc = Outcome(**hit)
                    else:
                        try:
                            oc = await self.judge.judge_clip(frames, objects, self._action_text(spec, layout))
                        except Exception:  # noqa: BLE001
                            oc = await self.judge.judge_clip(frames, objects, self._action_text(spec, layout))
                        cache_put("judge", jkey, oc.model_dump())
                    ro["outcome"] = oc.model_dump()
                    ro["passes"] = P.evaluate(run["predicate"]["json"], oc)
                    ro["valid"] = oc.action_fidelity and not oc.physics_break
                    ro["status"] = "done"
                except Exception as e:  # noqa: BLE001
                    import traceback
                    traceback.print_exc()
                    ro.update(status="error", error=(f"{type(e).__name__}: {e}")[:300], passes=None, valid=False)
                self.emit(run, "rollout", {"plan_id": plan["plan_id"], "rollout": ro})

            async def baseline(plan):
                try:
                    spec = ActionSpec(**plan["spec"])
                    pf = DATA / plan["first_frame_url"].removeprefix("/media/")
                    bkey = _ckey("baseline", str(pf), objects, self._action_text(spec, layout))
                    hit = cache_get("baseline", bkey)
                    if hit:
                        oc = Outcome(**hit)
                    else:
                        oc = await self.judge.predict_from_photo(pf, objects, self._action_text(spec, layout))
                        cache_put("baseline", bkey, oc.model_dump())
                    plan["baseline"] = {"outcome": oc.model_dump(), "passes": P.evaluate(run["predicate"]["json"], oc)}
                    self.emit(run, "baseline", {"plan_id": plan["plan_id"], "baseline": plan["baseline"]})
                except Exception as e:  # noqa: BLE001
                    self.emit(run, "log", {"message": f"baseline {plan['plan_id']} failed: {str(e)[:120]}"})

            # schedule seed-major so every plan gets a provisional verdict early
            jobs = [one(p, ri) for ri in range(run["n_seeds"]) for p in plans]
            await asyncio.gather(*jobs, *[baseline(p) for p in plans])
            self.set_status(run, "judging")
            for p in plans:
                self._gate(run, p)
            self._select(run)
            self.set_status(run, "gated")
            self.emit(run, "log", {"message": "Imagination complete. Ready to lock predictions."})
        except Exception as e:  # noqa: BLE001
            run["status"] = "error"
            run["error"] = str(e)[:400]
            self.emit(run, "error", {"message": run["error"]})

    def _gate(self, run: dict, p: dict):
        ro = [r for r in p["rollouts"] if r.get("status") == "done"]
        if not ro:
            p["verdict"], p["reason"] = "ASK", "no valid imagined future (generation failed)"
        elif any(not (r.get("outcome") or {}).get("action_fidelity", True) for r in ro):
            p["verdict"], p["reason"] = "ASK", "in at least one imagined future the commanded push did not happen"
        elif all((r.get("outcome") or {}).get("physics_break") for r in ro):
            p["verdict"], p["reason"] = "ASK", "every imagined future broke physics (objects morphed or vanished)"
        elif len(ro) < len(p["rollouts"]):
            p["verdict"] = "ASK"
            p["reason"] = "only one imagined future survived — not enough to commit"
        elif all(r["passes"] for r in ro):
            warn = " (one future glitched — see Break Report)" if any((r.get("outcome") or {}).get("physics_break") for r in ro) else ""
            p["verdict"], p["reason"] = "GO", f"all {len(ro)} imagined futures satisfy the rule{warn}"
        elif not any(r["passes"] for r in ro):
            p["verdict"], p["reason"] = "BLOCK", f"all {len(ro)} imagined futures violate the rule"
        else:
            p["verdict"], p["reason"] = "ASK", "imagined futures disagree — the world model is uncertain"
        self.emit(run, "verdict", {"plan_id": p["plan_id"], "verdict": p["verdict"], "reason": p["reason"]})

    def _select(self, run: dict):
        gos = [p for p in run["plans"] if p["verdict"] == "GO"]

        def collateral(p):
            tot = 0.0
            for r in p["rollouts"]:
                for oid, o in (r.get("outcome") or {}).get("objects", {}).items():
                    if oid != p["spec"]["target"]:
                        tot += int(o["moved"]) + 2 * int(o["toppled"]) + 3 * int(o["off_table"])
            return (tot, 0 if p["spec"]["speed"] == "gentle" else 1)

        sel = min(gos, key=collateral) if gos else None
        run["selected_plan_id"] = sel["plan_id"] if sel else None
        self.emit(run, "selected", {"plan_id": run["selected_plan_id"]})

    # --------------------------------------------------------------- lock & act
    def lock(self, rid: str) -> dict:
        run = self.get_run(rid)
        if not run:
            raise KeyError(rid)
        if run.get("lock"):
            return run["lock"]
        if run["status"] not in ("gated",):
            raise ValueError("imagination not finished")
        ff = DATA / run["scene"]["first_frame_url"].removeprefix("/media/")
        payload = {
            "scene_sha256": hashlib.sha256(ff.read_bytes()).hexdigest(),
            "objective": run["objective"], "predicate": run["predicate"]["json"],
            "plans": [{"plan_id": p["plan_id"], "spec": p["spec"], "caption_sha256": hashlib.sha256(serialize(p["caption"]).encode()).hexdigest(),
                       "verdict": p["verdict"], "seeds": [{"seed": r["seed"], "passes": r.get("passes"), "outcome": (r.get("outcome") or {}).get("objects")} for r in p["rollouts"]],
                       "baseline_passes": (p.get("baseline") or {}).get("passes")} for p in run["plans"]],
            "selected_plan_id": run["selected_plan_id"],
        }
        lk = self.ledger.append_lock(rid, payload)
        run["lock"] = lk
        self.runs[rid] = run
        self.set_status(run, "locked")
        self.emit(run, "locked", {"lock": lk})
        return lk

    def act(self, rid: str, which: Any) -> None:
        run = self.get_run(rid)
        if not run:
            raise KeyError(rid)
        if not run.get("lock"):
            raise PermissionError("not locked")
        if run["status"] == "acting":
            raise PermissionError("already acting")
        self.runs[rid] = run
        known = [p["plan_id"] for p in run["plans"]]
        ids = known if which == "all" else [i for i in which if i in known]
        if not ids:
            raise PermissionError("no such plans")
        run["status"] = "acting"
        self._spawn(self._act_safe(run, ids))

    async def _act_safe(self, run: dict, ids: list[str]):
        try:
            await self._act(run, ids)
        except Exception as e:  # noqa: BLE001
            import traceback
            traceback.print_exc()
            for p in run["plans"]:
                if (p.get("referee") or {}).get("status") in ("running", "pending") and p["plan_id"] in ids:
                    p["referee"] = {"status": "error", "error": str(e)[:200]}
            run["status"] = "locked"
            self.emit(run, "error", {"message": f"referee failed: {str(e)[:200]}"})
            self.emit(run, "status", {"status": "locked"})

    async def _act(self, run: dict, ids: list[str]):
        scene = run["scene"]
        if scene["kind"] != "twin":
            self.emit(run, "log", {"message": "Photo scene: perform the push for real, then record the outcome."})
            return
        self.set_status(run, "acting")
        layout = Layout(**scene["layout"])
        objects = [(o.id, o.label) for o in layout.objects]
        plans = [p for p in run["plans"] if p["plan_id"] in ids]
        renders = []
        # 1) exact physics verdicts for every plan first (<0.2 s each) so all reality stamps land together
        for p in plans:
            spec = ActionSpec(**p["spec"])
            res = await asyncio.to_thread(referee.simulate, layout, spec)
            passes = P.evaluate(run["predicate"]["json"], res.outcome)
            pred = {"GO": True, "BLOCK": False}.get(p.get("verdict"))
            p["referee"] = {"status": "rendering", "outcome": res.outcome.model_dump(), "passes": passes,
                            "correct": None if pred is None else pred == passes}
            renders.append((p, res, spec))
        for p, _, _ in renders:
            self.emit(run, "referee", {"plan_id": p["plan_id"], "referee": p["referee"]})

        async def dist(p, spec):
            # 2) reality distribution (±5% friction/mass/pose) — does PAN 2's seed disagreement track real uncertainty?
            try:
                p["referee"]["distribution"] = await asyncio.to_thread(referee.distribution, layout, spec, 8, 7)
                self.emit(run, "referee", {"plan_id": p["plan_id"], "referee": p["referee"]})
            except Exception as e:  # noqa: BLE001
                self.emit(run, "log", {"message": f"distribution skipped: {str(e)[:80]}"})

        async def render(p, res, spec):
            try:
                along_x = spec.approach in ("left", "right")
                # deterministic physics => identical clip for identical (layout, action): render once, reuse forever
                rkey = _ckey("referee-v1", layout.model_dump(), p["spec"]["target"], p["spec"]["approach"], p["spec"]["distance"], p["spec"]["speed"])
                out_dir = DATA / "cache" / f"referee_{rkey}"
                mp4 = out_dir / "referee.mp4"
                if not mp4.exists():
                    tmp = DATA / "cache" / f"referee_{rkey}.tmp-{uuid.uuid4().hex[:6]}"
                    await render_clip(layout.model_dump(), res.poses, along_x, tmp)
                    try:
                        tmp.rename(out_dir)
                    except OSError:
                        import shutil
                        shutil.rmtree(tmp, ignore_errors=True)
                p["referee"]["video_url"] = media_url(mp4)
                p["referee"]["status"] = "done"
                self.emit(run, "referee", {"plan_id": p["plan_id"], "referee": p["referee"]})
                # judge validity: run the same blind judge on the referee clip and compare with exact physics
                try:
                    jk = _ckey("judge-referee", str(mp4), objects, self._action_text(spec, layout))
                    hit = cache_get("judge", jk)
                    if hit:
                        jo = Outcome(**hit)
                    else:
                        frames = await sample_frames(mp4, out_dir / "frames", 8)
                        jo = await self.judge.judge_clip(frames, objects, self._action_text(spec, layout))
                        cache_put("judge", jk, jo.model_dump())
                    p["referee"]["judge_outcome"] = jo.model_dump()
                    p["referee"]["judge_passes"] = P.evaluate(run["predicate"]["json"], jo)
                    self.save(run)
                except Exception as e:  # noqa: BLE001
                    self.emit(run, "log", {"message": f"judge-validity check skipped: {str(e)[:100]}"})
            except Exception as e:  # noqa: BLE001
                p["referee"]["status"] = "done"
                p["referee"]["render_error"] = str(e)[:200]
                self.emit(run, "referee", {"plan_id": p["plan_id"], "referee": p["referee"]})

        await asyncio.gather(*[render(*x) for x in renders], *[dist(p, spec) for p, _, spec in renders])
        done = [p for p in run["plans"] if p["referee"].get("passes") is not None]
        correct = sum(1 for p in done if p["referee"].get("correct"))
        judged = sum(1 for p in done if p["referee"].get("correct") is not None)
        run["summary"] = {"correct": correct, "total": judged}
        self.set_status(run, "scored")
        self.emit(run, "scored", {"summary": run["summary"]})
        self.emit(run, "done", {})

    def human(self, rid: str, plan_id: str, outcome: dict) -> dict:
        run = self.get_run(rid)
        if not run or not run.get("lock"):
            raise PermissionError("not locked")
        if run["scene"]["kind"] == "twin":
            raise PermissionError("twin scenes are graded by the physics referee")
        if plan_id not in [p["plan_id"] for p in run["plans"]]:
            raise KeyError(f"unknown plan {plan_id}")
        objs = outcome["objects"]
        known = {o["id"] for o in run["scene"]["objects"]}
        oc = Outcome(objects={k: {"moved": bool(v.get("moved")), "toppled": bool(v.get("toppled")), "off_table": bool(v.get("off_table")),
                                  "displacement_cm": 0.0} for k, v in objs.items() if k in known}, source="human")
        passes = P.evaluate(run["predicate"]["json"], oc)
        p = next(p for p in run["plans"] if p["plan_id"] == plan_id)
        pred = {"GO": True, "BLOCK": False}.get(p.get("verdict"))
        p["referee"] = {"status": "done", "outcome": oc.model_dump(), "passes": passes, "correct": None if pred is None else pred == passes, "human": True}
        self.runs[rid] = run
        self.emit(run, "referee", {"plan_id": plan_id, "referee": p["referee"]})
        done = [q for q in run["plans"] if (q.get("referee") or {}).get("passes") is not None]
        run["summary"] = {"correct": sum(1 for q in done if q["referee"].get("correct")), "total": sum(1 for q in done if q["referee"].get("correct") is not None)}
        self.set_status(run, "scored")
        self.emit(run, "scored", {"summary": run["summary"]})
        return run

    # --------------------------------------------------------------- read models
    def ledger_view(self) -> dict:
        entries = []
        for r in self.ledger.all_runs():
            if not r.get("lock"):
                continue
            entries.append({
                "run_id": r["id"], "created_at": r["created_at"], "objective": r["objective"], "first_frame_url": r["scene"]["first_frame_url"],
                "hash": r["lock"]["hash"], "prev_hash": r["lock"]["prev_hash"],
                "plans": [{"plan_id": p["plan_id"], "label": p["label"], "verdict": p.get("verdict"),
                           "passes_pred": {"GO": True, "BLOCK": False}.get(p.get("verdict")),
                           "passes_true": (p.get("referee") or {}).get("passes"), "correct": (p.get("referee") or {}).get("correct"),
                           "video_url": next((x.get("video_url") for x in p["rollouts"] if x.get("video_url")), None),
                           "referee_video_url": (p.get("referee") or {}).get("video_url")} for p in r["plans"]],
            })
        return {"chain_valid": self.ledger.verify_chain(), "entries": entries}

    def breaks(self) -> list[dict]:
        out = []
        for r in self.ledger.all_runs():
            for p in r.get("plans", []):
                ref = p.get("referee") or {}
                for x in p.get("rollouts", []):
                    oc = x.get("outcome") or {}
                    base = {"run_id": r["id"], "plan_id": p["plan_id"], "seed": x.get("seed"), "video_url": x.get("video_url"),
                            "referee_video_url": ref.get("video_url"), "label": p.get("label")}
                    if not x.get("video_url"):
                        continue
                    if oc.get("physics_break"):
                        out.append({**base, "type": "physics_break", "notes": oc.get("notes", "")})
                    elif oc and not oc.get("action_fidelity", True):
                        out.append({**base, "type": "skipped_action", "notes": oc.get("notes", "")})
                    elif ref.get("passes") is not None and x.get("passes") is not None and x["passes"] != ref["passes"]:
                        committed = p.get("verdict") in ("GO", "BLOCK")
                        if committed and x is not p["rollouts"][0]:
                            continue  # list confidently-wrong plans once
                        out.append({**base, "type": "confidently_wrong" if committed else "wrong_outcome",
                                    "notes": f"imagined {'pass' if x['passes'] else 'fail'}, reality {'pass' if ref['passes'] else 'fail'}. " + oc.get("notes", "")})
        return out

    def export(self, rid: str) -> dict:
        run = self.get_run(rid)
        return {"run": run, "events": self.hub.timeline.get(rid, [])}
