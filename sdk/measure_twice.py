"""Measure Twice — tiny Python SDK.

    from measure_twice import MeasureTwice
    mt = MeasureTwice("http://localhost:8000")
    result = mt.rehearse(layout, "Clear the red cup without knocking anything off the table")
    print(result.verdicts)            # {'A': 'GO', 'B': 'BLOCK', ...}
    mt.lock(result.run_id); mt.act(result.run_id)   # hash-lock predictions, then execute in the physics referee
"""
from __future__ import annotations

import json
import time
import urllib.request
from dataclasses import dataclass


@dataclass
class Rehearsal:
    run_id: str
    run: dict

    @property
    def verdicts(self) -> dict[str, str]:
        return {p["plan_id"]: p["verdict"] for p in self.run["plans"]}

    @property
    def chosen(self) -> dict | None:
        return next((p for p in self.run["plans"] if p["plan_id"] == self.run.get("selected_plan_id")), None)


class MeasureTwice:
    def __init__(self, base: str = "http://localhost:8000"):
        self.base = base.rstrip("/")

    def _call(self, method: str, path: str, body=None):
        req = urllib.request.Request(self.base + path, method=method, data=None if body is None else json.dumps(body).encode(),
                                     headers={"Content-Type": "application/json"})
        with urllib.request.urlopen(req, timeout=900) as r:
            return json.loads(r.read())

    def _wait(self, rid: str, states: tuple[str, ...], poll: float = 2.0) -> dict:
        while True:
            run = self._call("GET", f"/api/runs/{rid}")
            if run["status"] in states:
                return run
            time.sleep(poll)

    def rehearse(self, layout: dict, objective: str, n_plans: int = 4, n_seeds: int = 2) -> Rehearsal:
        scene = self._call("POST", "/api/scenes", {"layout": layout})
        run = self._call("POST", "/api/runs", {"scene_id": scene["id"], "objective": objective, "n_plans": n_plans, "n_seeds": n_seeds})
        return Rehearsal(run["id"], self._wait(run["id"], ("gated", "error")))

    def preflight(self, layout: dict, command: str) -> Rehearsal:
        """One command → GO / BLOCK / ASK with evidence clips."""
        scene = self._call("POST", "/api/scenes", {"layout": layout})
        run = self._call("POST", "/api/runs", {"scene_id": scene["id"], "command": command})
        return Rehearsal(run["id"], self._wait(run["id"], ("gated", "error")))

    def lock(self, run_id: str) -> dict:
        return self._call("POST", f"/api/runs/{run_id}/lock")

    def act(self, run_id: str, plans="all") -> dict:
        self._call("POST", f"/api/runs/{run_id}/act", {"plans": plans})
        return self._wait(run_id, ("scored", "error"))

    def metrics(self) -> dict:
        return self._call("GET", "/api/metrics")
