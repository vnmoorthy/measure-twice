#!/usr/bin/env python3
"""Regenerate the README Results section from the live ledger (no hand-typed numbers)."""
import json
import re
import sys
import urllib.request
from pathlib import Path

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:8000"
ROOT = Path(__file__).resolve().parents[1]
m = json.loads(urllib.request.urlopen(f"{BASE}/api/metrics").read())
led = json.loads(urllib.request.urlopen(f"{BASE}/api/ledger").read())
br = json.loads(urllib.request.urlopen(f"{BASE}/api/breaks").read())


def pct(x):
    return f"{100 * x:.0f}%"


rows = ["| Predictor | Correct / total | Accuracy | 95% Wilson CI |", "|---|---:|---:|---:|"]
for p in m["predictors"]:
    if p["total"]:
        rows.append(f"| {p['name']} | {p['correct']} / {p['total']} | **{pct(p['accuracy'])}** | {pct(p['ci'][0])} – {pct(p['ci'][1])} |")
c = m["confusion"]
s = m["selection"]
cons = m["consensus"]
jv = m["judge_validity"]
types = {}
for b in br:
    types[b["type"]] = types.get(b["type"], 0) + 1
lines = [
    f"Measured from the hash‑chained ledger: **{m['n_runs']} locked runs, {m['n_plans_scored']} plans graded by the referee** "
    f"(chain verified: {'✅' if led['chain_valid'] else '❌'}). Each row answers *\"will this plan satisfy the human's rule?\"* for the same plans.",
    "",
    *rows,
    "",
    f"- **Committed predictions (GO/BLOCK) confusion:** TP {c['tp']} · FP {c['fp']} · TN {c['tn']} · FN {c['fn']}.",
    f"- **Seed consensus:** when PAN 2's two seeds agree, seed‑1 is right {cons['agree']['correct']}/{cons['agree']['total']}; "
    f"when they disagree, {cons['disagree']['correct']}/{cons['disagree']['total']} — disagreement is a usable uncertainty signal, which is why the gate says **ASK**.",
    f"- **Plan selection:** the gate's chosen plan satisfied the rule in reality {s['pan2']['success']}/{s['pan2']['total']} times "
    f"(photo‑only pick: {s['photo_only']['success']}/{s['photo_only']['total']}; random pick expectation: {pct(s['random_expected'])}).",
    f"- **Confidently wrong** (both seeds agreed, reality disagreed): {m['confidently_wrong']}.",
    f"- **Judge validity** (same blind judge on referee clips vs exact physics): {jv['correct']}/{jv['total']}.",
    f"- **Break Report:** " + (", ".join(f"{v} {k.replace('_', ' ')}" for k, v in sorted(types.items())) or "none yet") + ".",
    "",
    "<sub>Small n is reported as small n. Regenerate with `python3 scripts/update_readme.py` after more trials.</sub>",
]
readme = ROOT / "README.md"
txt = readme.read_text()
txt = re.sub(r"<!-- RESULTS:START -->.*<!-- RESULTS:END -->", "<!-- RESULTS:START -->\n" + "\n".join(lines) + "\n<!-- RESULTS:END -->", txt, flags=re.S)
readme.write_text(txt)
print("\n".join(lines))
