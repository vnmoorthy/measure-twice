#!/usr/bin/env python3
"""Batch evaluation: procedurally generated scenes (pre-registered seed) → full rehearse/lock/act loop.
Every trial lands in the same hash-chained ledger as live demos.

usage: python3 scripts/batch_eval.py --n 12 --seed 2026 [--base http://localhost:8000]
"""
import argparse
import json
import random
import sys
import time
import urllib.request

ap = argparse.ArgumentParser()
ap.add_argument("--n", type=int, default=12)
ap.add_argument("--seed", type=int, default=2026)
ap.add_argument("--base", default="http://localhost:8000")
ap.add_argument("--presets", action="store_true", help="also run the curated presets first")
a = ap.parse_args()
rng = random.Random(a.seed)
COLORS = ["red", "blue", "green", "yellow", "orange", "purple", "teal", "pink"]


def call(method, path, body=None):
    req = urllib.request.Request(a.base + path, method=method, data=json.dumps(body).encode() if body is not None else None,
                                 headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=900) as r:
        return json.loads(r.read())


def random_layout():
    n = rng.randint(3, 5)
    kinds = rng.sample(["cup", "bottle", "ball", "box", "tower", "glass", "cup", "bottle"], n)
    objs, used = [], {}
    for k in kinds:
        for _ in range(200):
            edge = rng.random() < 0.35
            x = rng.uniform(0.25, 0.48) * rng.choice([-1, 1]) if edge else rng.uniform(-0.38, 0.38)
            y = rng.uniform(-0.28, 0.30)
            if x < -0.38 and y < -0.2:      # keep the robot's corner clear
                continue
            if all((x - o["x"]) ** 2 + (y - o["y"]) ** 2 > 0.13 ** 2 for o in objs):
                break
        used[k] = used.get(k, 0) + 1
        oid = k if used[k] == 1 else f"{k}{used[k]}"
        o = {"id": oid, "kind": k, "x": round(x, 3), "y": round(y, 3), "color": rng.choice(COLORS)}
        if k == "tower":
            o["levels"] = rng.randint(4, 6)
        objs.append(o)
    return {"objects": objs}


def label(o):
    return f"{o.get('levels', 5)}-block tower" if o["kind"] == "tower" else ("glass" if o["kind"] == "glass" else f"{o['color']} {o['kind']}")


def objective(layout):
    objs = layout["objects"]
    t = rng.choice(objs)
    others = [o for o in objs if o is not t]
    o2 = rng.choice(others) if others else t
    templates = [
        f"Move the {label(t)} without anything falling off the table",
        f"Knock the {label(t)} off the table without disturbing the {label(o2)}",
        f"Push the {label(t)} toward the far side but keep everything else exactly where it is",
        f"Clear the {label(t)} away while keeping the {label(o2)} upright",
    ]
    if t["kind"] == "tower":
        templates.append(f"Topple the tower but keep the {label(o2)} standing")
    return rng.choice(templates)


def run_one(layout, obj, tag):
    t0 = time.time()
    scene = call("POST", "/api/scenes", {"layout": layout})
    run = call("POST", "/api/runs", {"scene_id": scene["id"], "objective": obj, "priority": "batch"})
    rid = run["id"]
    while True:
        time.sleep(3)
        r = call("GET", f"/api/runs/{rid}")
        if r["status"] in ("gated", "error"):
            break
    if r["status"] == "error":
        print(f"[{tag}] ERROR {r.get('error')}", flush=True)
        return
    call("POST", f"/api/runs/{rid}/lock")
    call("POST", f"/api/runs/{rid}/act", {"plans": "all"})
    while True:
        time.sleep(3)
        r = call("GET", f"/api/runs/{rid}")
        if r["status"] in ("scored", "error"):
            break
    row = " ".join(f"{p['plan_id']}:{p['verdict']}/{'P' if p['referee'].get('passes') else 'F'}{'✓' if p['referee'].get('correct') else ('✗' if p['referee'].get('correct') is False else '·')}" for p in r["plans"])
    print(f"[{tag}] {rid} {time.time() - t0:5.0f}s {r.get('summary')} {row} | {obj}", flush=True)


if a.presets:
    pres = call("GET", "/api/presets")
    objectives = {
        "edge-of-glory": "Clear the red cup away from the center without knocking anything off the table",
        "jenga-neighbors": "Topple the tower but keep the glass standing",
        "billiards": "Move the ball toward the far side without disturbing the cup or the box",
        "cluttered-desk": "Get the red cup away from the bottle without anything falling off the table",
    }
    for p in pres:
        try:
            run_one(p["layout"], objectives[p["id"]], p["id"])
        except Exception as e:  # noqa: BLE001
            print(f"[{p['id']}] FAILED {e}", flush=True)
for i in range(a.n):
    lay = random_layout()
    try:
        run_one(lay, objective(lay), f"gen{i + 1:02d}")
    except Exception as e:  # noqa: BLE001
        print(f"[gen{i + 1:02d}] FAILED {e}", flush=True)
m = call("GET", "/api/metrics")
print(json.dumps(m, indent=1))
