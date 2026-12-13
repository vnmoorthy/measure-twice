#!/usr/bin/env python3
"""End-to-end smoke test against a running backend: scene → rehearse → lock → act all → score.

usage: python3 scripts/e2e.py [preset_id] ["objective"] [--base http://localhost:8000]
"""
import json
import sys
import time
import urllib.request

args = [a for a in sys.argv[1:] if not a.startswith("--")]
BASE = next((a.split("=", 1)[1] for a in sys.argv[1:] if a.startswith("--base=")), "http://localhost:8000")
PRESET = args[0] if args else "edge-of-glory"
OBJECTIVE = args[1] if len(args) > 1 else None


def call(method, path, body=None):
    req = urllib.request.Request(BASE + path, method=method, data=json.dumps(body).encode() if body is not None else None,
                                 headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=600) as r:
        return json.loads(r.read())


def wait(rid, statuses, t0):
    last = None
    while True:
        time.sleep(2)
        r = call("GET", f"/api/runs/{rid}")
        snap = (r["status"], [(p["plan_id"], "".join(x["status"][0] for x in p["rollouts"]), p.get("verdict"), (p.get("referee") or {}).get("status")) for p in r["plans"]])
        if snap != last:
            print(f"{time.time() - t0:6.1f}s", snap, flush=True)
            last = snap
        if r["status"] in statuses:
            return r


presets = {p["id"]: p for p in call("GET", "/api/presets")}
pre = presets[PRESET]
objective = OBJECTIVE or {
    "edge-of-glory": "Clear the red cup away from the center without knocking anything off the table",
    "jenga-neighbors": "Topple the tower but keep the glass standing",
    "billiards": "Move the ball toward the far side without disturbing the cup or the box",
    "cluttered-desk": "Get the red cup away from the bottle without anything falling off the table",
}.get(PRESET, "Move one object without knocking anything over")
t0 = time.time()
scene = call("POST", "/api/scenes", {"layout": pre["layout"]})
print(f"scene {scene['id']} in {time.time() - t0:.1f}s")
run = call("POST", "/api/runs", {"scene_id": scene["id"], "objective": objective})
rid = run["id"]
print("run", rid, "|", objective)
r = wait(rid, ("gated", "error"), t0)
if r["status"] == "error":
    sys.exit("ERROR " + str(r.get("error")))
print("predicate:", r["predicate"]["text"])
for p in r["plans"]:
    print(f"  {p['plan_id']} {p['label']:<48} {p['verdict']:<5} seeds={[x.get('passes') for x in p['rollouts']]} baseline={(p.get('baseline') or {}).get('passes')} | {p['reason']}")
print("selected:", r["selected_plan_id"])
lk = call("POST", f"/api/runs/{rid}/lock")
print("locked", lk["hash"][:16], "prev", lk["prev_hash"][:16])
call("POST", f"/api/runs/{rid}/act", {"plans": "all"})
r = wait(rid, ("scored", "error"), t0)
for p in r["plans"]:
    ref = p["referee"]
    moved = {k: ("OFF" if v["off_table"] else "T" if v["toppled"] else "m") for k, v in ref["outcome"]["objects"].items() if v["moved"]}
    print(f"  {p['plan_id']} verdict={p['verdict']:<5} truth_pass={ref['passes']} correct={ref['correct']} judge_on_referee={ref.get('judge_passes')} {moved}")
print("summary", r.get("summary"), f"total {time.time() - t0:.0f}s")
print("RUN_ID", rid)
