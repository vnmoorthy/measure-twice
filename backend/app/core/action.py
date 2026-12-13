"""One ActionSpec, two renderings: a robot trajectory and the PAN 2 caption events.

Coordinates: metres, table centred at origin, +x to the camera's right, +y away from the camera,
z up with the table top at z=0. The camera looks from the front (-y) side.
"""
from __future__ import annotations

from .models import DISTANCE_M, DISTANCE_WORDS, KIND_RADIUS, PUSH_SECONDS, ActionSpec, Layout

PAD_HALF_THICK = 0.011
PAD_Z = 0.031            # paddle centre height when on the table
LIFT_Z = 0.32            # transit height (clears the tallest object)
SECONDS = 5

# approach side -> unit push direction
PUSH_DIR = {"left": (1.0, 0.0), "right": (-1.0, 0.0), "front": (0.0, 1.0), "back": (0.0, -1.0)}
DIR_WORDS = {
    "left": ("from its left side", "toward the right side of the table"),
    "right": ("from its right side", "toward the left side of the table"),
    "front": ("from the side nearest the camera", "away from the camera, toward the far edge"),
    "back": ("from the far side", "toward the camera, toward the near edge"),
}


def phases(spec: ActionSpec) -> dict[str, tuple[float, float]]:
    push = PUSH_SECONDS[spec.speed]
    t_start = 0.6
    t_push_end = round(t_start + push, 1)
    return {"approach": (0.0, t_start), "push": (t_start, t_push_end), "retract": (t_push_end, float(SECONDS))}


def staging(spec: ActionSpec, layout: Layout) -> tuple[float, float]:
    """Pre-push pose: paddle resting on the table just behind the target on the approach side."""
    tgt = layout.get(spec.target)
    dx, dy = PUSH_DIR[spec.approach]
    r = KIND_RADIUS[tgt.kind]
    standoff = r + PAD_HALF_THICK + 0.012
    return tgt.x - dx * standoff, tgt.y - dy * standoff


def trajectory(spec: ActionSpec, layout: Layout) -> list[list[float]]:
    """Returns [[t, x, y, z], ...] for the paddle centre (piecewise linear), starting at the pre-push pose.
    The robot reaches the pre-push pose BEFORE the rehearsal (a contact-free move); PAN 2 imagines the contact-rich part."""
    dx, dy = PUSH_DIR[spec.approach]
    sx, sy = staging(spec, layout)
    travel = 0.012 + DISTANCE_M[spec.distance]
    ex, ey = sx + dx * travel, sy + dy * travel
    ph = phases(spec)
    t0, t1 = ph["approach"]
    _, t2 = ph["push"]
    return [
        [0.0, sx, sy, PAD_Z],
        [t1, sx, sy, PAD_Z],
        [t2, ex, ey, PAD_Z],
        [min(t2 + 0.5, SECONDS - 0.5), ex - dx * 0.04, ey - dy * 0.04, LIFT_Z * 0.5],
        [float(SECONDS), ex - dx * 0.10, ey - dy * 0.10, LIFT_Z * 0.6],
    ]


def _fmt(t: float) -> str:
    s = f"{t:.1f}"
    return s[:-2] if s.endswith(".0") else s


def caption_events(spec: ActionSpec, layout: Layout, subject_ids: dict[str, str]) -> list[dict]:
    """PAN 2 `events` for this action. Outcome-free by construction (no falling/tipping words)."""
    tgt = layout.get(spec.target)
    pad = subject_ids["pusher"]
    tid = subject_ids.get(spec.target, "")
    side, toward = DIR_WORDS[spec.approach]
    ph = phases(spec)
    a0, a1 = ph["approach"]
    p0, p1 = ph["push"]
    r0, r1 = ph["retract"]
    speed_word = "slowly and steadily" if spec.speed == "gentle" else "quickly and forcefully"
    rng = lambda a, b: f"{_fmt(a)} to {_fmt(b)}"
    return [
        {
            "event_index": 0,
            "time_range_sec": rng(a0, a1),
            "event_description": f"The orange robot paddle rests motionless on the tabletop, touching the {tgt.label} {side}. Nothing moves yet.",
            "camera_motion": [{"time_range_sec": rng(a0, a1), "camera_motion": ["static"]}],
            "contained_actions": [],
        },
        {
            "event_index": 1,
            "time_range_sec": rng(p0, p1),
            "event_description": f"The paddle slides along the tabletop {speed_word}, pushing the {tgt.label} {DISTANCE_WORDS[spec.distance]} {toward}. Everything on the table reacts naturally to the push.",
            "camera_motion": [{"time_range_sec": rng(p0, p1), "camera_motion": ["static"]}],
            "contained_actions": [{"time_range_sec": rng(p0, p1), "action": f"{pad} pushes {tid or 'the ' + tgt.label} {speed_word} {toward}"}],
        },
        {
            "event_index": 2,
            "time_range_sec": rng(r0, r1),
            "event_description": "The paddle rises up away from the tabletop on its arm while the objects settle.",
            "camera_motion": [{"time_range_sec": rng(r0, r1), "camera_motion": ["static"]}],
            "contained_actions": [{"time_range_sec": rng(r0, r1), "action": f"{pad} rises away from the tabletop"}],
        },
    ]


def instruction_card(spec: ActionSpec, layout: Layout) -> str:
    """Human-actuator instruction (for real-world trials with a ruler)."""
    tgt = layout.get(spec.target)
    side, toward = DIR_WORDS[spec.approach]
    cm = int(DISTANCE_M[spec.distance] * 100)
    return f"Place the ruler against the {tgt.label} {side}. Push it {cm} cm {toward}, {'slowly (~2 s)' if spec.speed == 'gentle' else 'fast (<1 s)'}."
