"""Hash-chained prediction ledger (SQLite) + metrics.

Predictions are written and chained BEFORE any action executes; reality is appended afterwards.
Each lock entry hashes (prev_hash || canonical JSON of the locked predictions), so editing any past
prediction breaks every later hash.
"""
from __future__ import annotations

import hashlib
import json
import math
import sqlite3
import threading
import time
from pathlib import Path
from typing import Any, Optional

GENESIS = "0" * 64


def canon(obj: Any) -> str:
    return json.dumps(obj, sort_keys=True, separators=(",", ":"), ensure_ascii=False)


def wilson(k: int, n: int, z: float = 1.96) -> tuple[float, float]:
    if n == 0:
        return (0.0, 0.0)
    p = k / n
    d = 1 + z * z / n
    c = p + z * z / (2 * n)
    m = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n))
    return (round(max(0.0, (c - m) / d), 3), round(min(1.0, (c + m) / d), 3))


class Ledger:
    def __init__(self, path: Path):
        path.parent.mkdir(parents=True, exist_ok=True)
        self.db = sqlite3.connect(str(path), check_same_thread=False)
        self.lock = threading.Lock()
        with self.lock:
            self.db.executescript("""
            create table if not exists scenes(id text primary key, data text, created_at real);
            create table if not exists runs(id text primary key, data text, created_at real);
            create table if not exists chain(seq integer primary key autoincrement, run_id text, hash text, prev_hash text, payload text, locked_at real);
            """)
            self.db.commit()

    # ------------------------------------------------------------------ storage
    def put_scene(self, scene: dict):
        with self.lock:
            self.db.execute("insert or replace into scenes values(?,?,?)", (scene["id"], json.dumps(scene), scene["created_at"]))
            self.db.commit()

    def get_scene(self, sid: str) -> Optional[dict]:
        row = self.db.execute("select data from scenes where id=?", (sid,)).fetchone()
        return json.loads(row[0]) if row else None

    def put_run(self, run: dict):
        with self.lock:
            self.db.execute("insert or replace into runs values(?,?,?)", (run["id"], json.dumps(run), run["created_at"]))
            self.db.commit()

    def get_run(self, rid: str) -> Optional[dict]:
        row = self.db.execute("select data from runs where id=?", (rid,)).fetchone()
        return json.loads(row[0]) if row else None

    def all_runs(self) -> list[dict]:
        return [json.loads(r[0]) for r in self.db.execute("select data from runs order by created_at desc")]

    # ------------------------------------------------------------------ chain
    def head(self) -> str:
        row = self.db.execute("select hash from chain order by seq desc limit 1").fetchone()
        return row[0] if row else GENESIS

    def append_lock(self, run_id: str, payload: dict) -> dict:
        with self.lock:
            prev = self.head()
            locked_at = time.time()
            body = canon({"run_id": run_id, "locked_at": round(locked_at, 3), "predictions": payload})
            h = hashlib.sha256((prev + body).encode()).hexdigest()
            self.db.execute("insert into chain(run_id,hash,prev_hash,payload,locked_at) values(?,?,?,?,?)", (run_id, h, prev, body, locked_at))
            self.db.commit()
        return {"hash": h, "prev_hash": prev, "locked_at": locked_at}

    def verify_chain(self) -> bool:
        prev = GENESIS
        for h, p, body in self.db.execute("select hash, prev_hash, payload from chain order by seq"):
            if p != prev or hashlib.sha256((prev + body).encode()).hexdigest() != h:
                return False
            prev = h
        return True

    def locked_payload(self, run_id: str) -> Optional[dict]:
        row = self.db.execute("select payload from chain where run_id=? order by seq desc limit 1", (run_id,)).fetchone()
        return json.loads(row[0]) if row else None

    # ------------------------------------------------------------------ metrics
    def metrics(self) -> dict:
        """Fair scoring: every predictor is evaluated on the SAME plans. Predictions come from the hash-locked
        chain payload (not the mutable run record). Repeated (scene, objective) pairs count once (latest run)."""
        latest: dict[tuple, dict] = {}
        for r in sorted(self.all_runs(), key=lambda r: r["created_at"]):
            if r.get("lock"):
                latest[(r["scene"]["id"], r["objective"].strip().lower())] = r
        rows = []  # one row per graded plan
        runs_used = 0
        sel_rows = []
        for r in latest.values():
            locked = self.locked_payload(r["id"]) or {}
            lp = {p["plan_id"]: p for p in locked.get("predictions", {}).get("plans", [])}
            graded = []
            for p in r["plans"]:
                ref = p.get("referee") or {}
                if ref.get("passes") is None or p["plan_id"] not in lp:
                    continue
                L = lp[p["plan_id"]]
                seeds = [x.get("passes") for x in L.get("seeds", []) if x.get("passes") is not None]
                row = {"truth": bool(ref["passes"]), "verdict": L.get("verdict"), "seeds": seeds,
                       "photo": L.get("baseline_passes"), "judge_ref": ref.get("judge_passes"),
                       "judge_fields": ref.get("judge_outcome"), "ref_outcome": ref.get("outcome")}
                graded.append(row)
                rows.append(row)
            if graded:
                runs_used += 1
                sel_id = locked.get("predictions", {}).get("selected_plan_id")
                truth = {p["plan_id"]: (p.get("referee") or {}).get("passes") for p in r["plans"]}
                photo_pick = next((p["plan_id"] for p in r["plans"] if lp.get(p["plan_id"], {}).get("baseline_passes")), None)
                vals = [v for v in truth.values() if v is not None]
                sel_rows.append({"pan2": truth.get(sel_id) if sel_id else None, "photo": truth.get(photo_pick) if photo_pick else None,
                                 "rand": sum(vals) / len(vals) if vals else 0.0})

        def score(name, pairs):
            pairs = [(p, t) for p, t in pairs if p is not None]
            k, n = sum(int(p == t) for p, t in pairs), len(pairs)
            return {"name": name, "correct": k, "total": n, "accuracy": round(k / n, 3) if n else 0.0, "ci": list(wilson(k, n))}

        two = [r for r in rows if len(r["seeds"]) >= 2]
        committed = [r for r in two if r["verdict"] in ("GO", "BLOCK")]
        all_truth = [r["truth"] for r in rows]
        maj = sum(all_truth) * 2 >= len(all_truth) if all_truth else True
        predictors = [
            score("PAN 2 + judge · gated (committed plans)", [(r["verdict"] == "GO", r["truth"]) for r in committed]),
            score("Photo-only VLM · same committed plans", [(r["photo"], r["truth"]) for r in committed]),
            score("PAN 2 + judge · 1 seed (all plans)", [(r["seeds"][0] if r["seeds"] else None, r["truth"]) for r in rows]),
            score("Photo-only VLM (all plans)", [(r["photo"], r["truth"]) for r in rows]),
            score("Always GO (all plans)", [(True, r["truth"]) for r in rows]),
            score("Majority class · oracle (all plans)", [(maj, r["truth"]) for r in rows]),
        ]
        conf = {"tp": 0, "fp": 0, "tn": 0, "fn": 0}
        for r in committed:
            pred = r["verdict"] == "GO"
            conf[("tp" if r["truth"] else "fp") if pred else ("fn" if r["truth"] else "tn")] += 1
        agree = [r for r in two if len(set(r["seeds"])) == 1]
        disagree = [r for r in two if len(set(r["seeds"])) > 1]
        # judge validity: predicate-level AND field-level against exact physics
        jv = [(r["judge_ref"], r["truth"]) for r in rows if r["judge_ref"] is not None]
        fk = fn_ = 0
        for r in rows:
            jf, ro = r.get("judge_fields"), r.get("ref_outcome")
            if not jf or not ro:
                continue
            for oid, t in ro["objects"].items():
                j = jf["objects"].get(oid)
                if not j:
                    continue
                for f in ("moved", "toppled", "off_table"):
                    fn_ += 1
                    fk += int(bool(j[f]) == bool(t[f]))
        # safety view: of the plans that REALLY violated the rule, how many would each check have let through?
        fails = [r for r in rows if not r["truth"]]
        safety = {
            "real_failures": len(fails),
            "gate": {"let_through": sum(1 for r in fails if r["verdict"] == "GO"), "blocked": sum(1 for r in fails if r["verdict"] == "BLOCK"),
                     "asked": sum(1 for r in fails if r["verdict"] not in ("GO", "BLOCK"))},
            "photo_only": {"let_through": sum(1 for r in fails if r["photo"] is True), "blocked": sum(1 for r in fails if r["photo"] is False)},
            "go_precision": {"pan2": {"correct": sum(1 for r in committed if r["verdict"] == "GO" and r["truth"]), "total": sum(1 for r in committed if r["verdict"] == "GO")},
                             "photo_only": {"correct": sum(1 for r in rows if r["photo"] is True and r["truth"]), "total": sum(1 for r in rows if r["photo"] is True)}},
            "false_block": sum(1 for r in committed if r["verdict"] == "BLOCK" and r["truth"]),
            "asked_rate": round(len([r for r in rows if r["verdict"] not in ("GO", "BLOCK")]) / len(rows), 3) if rows else 0.0,
        }
        sel_p = [x["pan2"] for x in sel_rows if x["pan2"] is not None]
        sel_b = [x["photo"] for x in sel_rows if x["photo"] is not None]
        return {
            "n_runs": runs_used, "n_plans_scored": len(rows),
            "coverage": {"committed": len(committed), "asked": len([r for r in rows if r["verdict"] == "ASK"]), "total": len(rows)},
            "predictors": predictors,
            "selection": {"pan2": {"success": sum(sel_p), "total": len(sel_p), "abstained": len(sel_rows) - len(sel_p)},
                          "photo_only": {"success": sum(sel_b), "total": len(sel_b), "abstained": len(sel_rows) - len(sel_b)},
                          "random_expected": round(sum(x["rand"] for x in sel_rows) / len(sel_rows), 3) if sel_rows else 0.0},
            "confusion": conf,
            "consensus": {"agree": {"correct": sum(int(r["seeds"][0] == r["truth"]) for r in agree), "total": len(agree)},
                          "disagree": {"correct": sum(int(r["seeds"][0] == r["truth"]) for r in disagree), "total": len(disagree)}},
            "confidently_wrong": sum(1 for r in committed if (r["verdict"] == "GO") != r["truth"]),
            "judge_validity": {"correct": sum(int(a == b) for a, b in jv), "total": len(jv), "field_correct": fk, "field_total": fn_},
            "safety": safety,
        }
