"""A tiny, auditable predicate language over the Outcome schema.

Atoms:   {"field": "moved"|"toppled"|"off_table", "object": "<id>"|"*"|"others:<id>", "value": true|false}
         {"field": "displacement_cm", "object": "<id>", "op": ">="|"<=", "value": 10}
Combine: {"and": [...]}, {"or": [...]}, {"not": {...}}
"*" = any object; "others:<id>" = any object except <id>. For boolean atoms with "*", value true means
"at least one object has it", value false means "no object has it".
"""
from __future__ import annotations

from ..core.models import Outcome

FIELDS = {"moved", "toppled", "off_table", "displacement_cm"}


def _objs(sel: str, outcome: Outcome) -> list[str]:
    ids = list(outcome.objects)
    if sel == "*":
        return ids
    if sel.startswith("others:"):
        ex = sel.split(":", 1)[1]
        return [i for i in ids if i != ex]
    return [sel] if sel in outcome.objects else []


def evaluate(p: dict, outcome: Outcome) -> bool:
    if "and" in p:
        return all(evaluate(q, outcome) for q in p["and"])
    if "or" in p:
        return any(evaluate(q, outcome) for q in p["or"])
    if "not" in p:
        return not evaluate(p["not"], outcome)
    field, sel = p["field"], p.get("object", "*")
    ids = _objs(sel, outcome)
    if field == "displacement_cm" and outcome.source != "referee":
        # judges see video, not centimetres: interpret ">= v" as "moved" and "<= v" as "not moved"
        vals = [outcome.objects[i].moved for i in ids]
        return bool(vals) and (all(vals) if p.get("op", ">=") == ">=" else not any(vals))
    if field == "displacement_cm":
        op, v = p.get("op", ">="), float(p["value"])
        vals = [outcome.objects[i].displacement_cm for i in ids]
        if not vals:
            return False
        return all((x >= v) if op == ">=" else (x <= v) for x in vals)
    want = bool(p.get("value", True))
    vals = [getattr(outcome.objects[i], field) for i in ids]
    if sel == "*" or sel.startswith("others:"):
        return any(vals) if want else not any(vals)
    return bool(vals) and vals[0] == want


def validate(p: dict, object_ids: list[str]) -> list[str]:
    errs = []

    def walk(q):
        if not isinstance(q, dict):
            errs.append(f"not an object: {q}")
            return
        for k in ("and", "or"):
            if k in q:
                for s in q[k]:
                    walk(s)
                return
        if "not" in q:
            walk(q["not"])
            return
        if q.get("field") not in FIELDS:
            errs.append(f"bad field {q.get('field')}")
        sel = q.get("object", "*")
        if sel != "*" and not sel.startswith("others:") and sel not in object_ids:
            errs.append(f"unknown object {sel}")

    walk(p)
    return errs


def to_text(p: dict, labels: dict[str, str]) -> str:
    def name(sel):
        if sel == "*":
            return "any object"
        if sel.startswith("others:"):
            return f"anything except the {labels.get(sel.split(':', 1)[1], sel)}"
        return f"the {labels.get(sel, sel)}"

    def t(q):
        if "and" in q:
            return " AND ".join(t(s) for s in q["and"])
        if "or" in q:
            return "(" + " OR ".join(t(s) for s in q["or"]) + ")"
        if "not" in q:
            return "NOT " + t(q["not"])
        f, sel, v = q["field"], q.get("object", "*"), q.get("value", True)
        if f == "displacement_cm":
            return f"{name(sel)} moves {'≥' if q.get('op', '>=') == '>=' else '≤'} {v} cm"
        word = {"moved": "moves", "toppled": "topples", "off_table": "falls off the table"}[f]
        if sel == "*" or sel.startswith("others:"):
            return f"{'some' if v else 'no'} {name(sel).replace('any object', 'object')} {word}" if v else f"nothing{'' if sel == '*' else ' else'} {word}"
        return f"{name(sel)} {word if v else 'does not ' + word.replace('moves', 'move').replace('topples', 'topple').replace('falls', 'fall')}"

    return t(p)


def normalize(p: dict) -> dict:
    """Video judges cannot measure centimetres: rewrite displacement atoms into moved/not-moved atoms so
    imagination and reality are evaluated against the SAME predicate."""
    if "and" in p:
        return {"and": [normalize(q) for q in p["and"]]}
    if "or" in p:
        return {"or": [normalize(q) for q in p["or"]]}
    if "not" in p:
        return {"not": normalize(p["not"])}
    if p.get("field") == "displacement_cm":
        moved = p.get("op", ">=") == ">="
        return {"field": "moved", "object": p.get("object", "*"), "value": moved}
    return p
