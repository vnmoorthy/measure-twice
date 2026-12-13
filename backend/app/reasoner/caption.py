"""Deterministic PAN 2 caption compiler + outcome-leak linter + schema validator.

The scene block (style/lighting/perspective/subjects/initial frame) is frozen per scene, so the four
plans differ ONLY in their timed action events: every rollout is a controlled experiment.
"""
from __future__ import annotations

import json
import re

from ..core.action import SECONDS, caption_events
from ..core.models import KIND_NOUN, ActionSpec, Layout

BANNED = ["fall", "falls", "fell", "falling", "tip", "tips", "tipped", "topple", "topples", "toppled", "knock", "knocks",
          "knocked", "spill", "spills", "crash", "crashes", "shatter", "break", "breaks", "collapse", "collapses", "drop",
          "drops", "dropped", "tumble", "tumbles", "roll off", "off the table", "off the edge", "over the edge", "onto the floor"]
KEYS = ["video_style", "lighting", "perspective_view", "subjects_lifecycle", "init_frame_visual_description", "events", "quality"]
CAMERA_TAGS = {"static", "pan_left", "pan_right", "tilt_up", "tilt_down", "track_left", "track_right", "dolly_forward",
               "dolly_backward", "dolly_up", "dolly_down", "zoom_in", "zoom_out", "roll_clockwise", "roll_counterclockwise", "unstable"}


def _where(x: float, y: float) -> str:
    lr = "left" if x < -0.15 else "right" if x > 0.15 else "center"
    fb = "near the front edge" if y < -0.15 else "toward the back" if y > 0.15 else "in the middle"
    if lr == "center":
        return f"{fb}, centered left-to-right"
    return f"{fb}, on the {lr} side"


def subject_ids(layout: Layout) -> dict[str, str]:
    ids = {"pusher": "<|Subject1|>"}
    for i, o in enumerate(layout.objects):
        ids[o.id] = f"<|Subject{i + 2}|>"
    return ids


def template_scene_block(layout: Layout) -> dict:
    """Used for twin scenes when the LLM is unavailable (and as the LLM's starting point)."""
    descs = []
    for o in layout.objects:
        descs.append(f"a {o.label} stands {_where(o.x, o.y)}")
    desc = ("A rectangular light-oak wooden table seen from the front at a steep downward angle, its four edges fully visible, "
            "with a dark grey floor and wall behind it. " + "; ".join(descs).capitalize() + ". "
            )
    return {
        "video_style": "Clean studio robotics test footage with simple solid-colored objects on a wooden table, filmed in one uninterrupted continuous shot with no cuts.",
        "lighting": "Soft even studio light from the upper left with gentle shadows cast toward the lower right; neutral color balance.",
        "perspective_view": "Fixed camera at the front of the table, elevated and looking down at about sixty degrees, framing the whole tabletop.",
        "init_frame_visual_description": desc,
    }


def subjects_lifecycle(layout: Layout) -> list[dict]:
    sid = subject_ids(layout)
    subs = [{"subject_id": sid["pusher"], "display_name": "robot paddle",
             "subject_attribute": "Small bright orange rectangular paddle mounted on the end of a thin dark metal robot arm; it slides along the tabletop to push objects."}]
    for o in layout.objects:
        attr = {
            "cup": f"Solid {o.color} plastic cup, about 11 cm tall, light and smooth-bottomed.",
            "glass": "Clear drinking glass, about 11 cm tall, fragile.",
            "bottle": f"Tall narrow {o.color} bottle, about 24 cm tall with a thin neck, with a narrow base and most of its height above it.",
            "ball": f"Small glossy {o.color} ball, about 7 cm across, rolls freely.",
            "box": f"Solid {o.color} wooden cube, 9 cm on each side, heavy.",
            "tower": f"Tower of {o.levels} small colorful wooden blocks stacked straight up, each 4.5 cm, loosely balanced.",
        }[o.kind]
        subs.append({"subject_id": sid[o.id], "display_name": o.label if o.kind != "tower" else "block tower", "subject_attribute": attr})
    return subs


def paddle_sentence(spec: ActionSpec, layout: Layout) -> str:
    from ..core.action import DIR_WORDS
    tgt = layout.get(spec.target)
    side = DIR_WORDS[spec.approach][0]
    return (f" A small bright orange rectangular robot paddle, mounted on the end of a thin dark metal robot arm that rises out of frame, "
            f"rests on the tabletop right next to the {tgt.label}, {side}.")


def compile_caption(spec: ActionSpec, layout: Layout, scene_block: dict, with_paddle: bool = True) -> dict:
    sid = subject_ids(layout)
    init = " ".join(scene_block["init_frame_visual_description"].split()[:150]) + (paddle_sentence(spec, layout) if with_paddle else
            " A small bright orange robot paddle on a thin dark arm enters from the edge of the frame.")
    return {
        "video_style": scene_block["video_style"],
        "lighting": scene_block["lighting"],
        "perspective_view": scene_block["perspective_view"],
        "subjects_lifecycle": subjects_lifecycle(layout),
        "init_frame_visual_description": init,
        "events": caption_events(spec, layout, sid),
        "quality": {"video_quality": "Sharp, stable, physically realistic motion with consistent object shapes and colors.", "text_logos_overlays": None, "artifacts": None},
    }


def _strings(x) -> list[str]:
    if isinstance(x, str):
        return [x]
    if isinstance(x, dict):
        return [s for v in x.values() for s in _strings(v)]
    if isinstance(x, list):
        return [s for v in x for s in _strings(v)]
    return []


def lint(caption: dict) -> dict:
    """Outcome-leak linter: the caption may describe the ACTION, never the RESULT. Checks EVERY string field."""
    text = " ".join(_strings(caption)).lower()
    hits = sorted({w for w in BANNED if re.search(r"\b" + re.escape(w) + r"\b", text)})
    return {"ok": not hits, "banned": hits}


def validate(caption: dict, seconds: int = SECONDS) -> list[str]:
    errs = []
    if list(caption.keys()) != KEYS:
        errs.append("keys/order mismatch")
    prev = 0.0
    for i, e in enumerate(caption["events"]):
        if e["event_index"] != i:
            errs.append(f"event_index {i}")
        a, b = (float(v) for v in e["time_range_sec"].split(" to "))
        if abs(a - prev) > 1e-6:
            errs.append(f"gap before event {i}")
        prev = b
        for cm in e["camera_motion"]:
            if not set(cm["camera_motion"]) <= CAMERA_TAGS:
                errs.append("bad camera tag")
        for act in e["contained_actions"]:
            if not act["action"].startswith("<|Subject"):
                errs.append("action must start with subject id")
    if abs(prev - seconds) > 1e-6:
        errs.append("events do not cover clip")
    if len(caption["init_frame_visual_description"].split()) > 200:
        errs.append("init frame description > 200 words")
    return errs


def serialize(caption: dict) -> str:
    return json.dumps(caption, ensure_ascii=False, separators=(",", ":"))


def plan_label(spec: ActionSpec, layout: Layout) -> str:
    o = layout.get(spec.target)
    side = {"left": "from the left", "right": "from the right", "front": "from the front", "back": "from the back"}[spec.approach]
    return f"Push {o.label} {side} · {spec.distance} · {spec.speed}"
