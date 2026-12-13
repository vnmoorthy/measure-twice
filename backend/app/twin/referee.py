"""MuJoCo physics referee: executes an ActionSpec exactly and reports ground-truth outcomes.

The referee is an instrumented oracle, not "the world": a deterministic rigid-body engine with exact
state, used to grade every imagined future (including the plans we did not choose) at scale.
"""
from __future__ import annotations

import math
from dataclasses import dataclass

import mujoco
import numpy as np

from ..core.action import SECONDS, trajectory
from ..core.models import TABLE_D, TABLE_W, ActionSpec, Layout, ObjectOutcome, Outcome

FPS = 24
TOWER_BLOCK = 0.045
COLORS = {
    "red": "0.80 0.05 0.04 1", "blue": "0.05 0.25 0.85 1", "green": "0.06 0.55 0.20 1", "yellow": "0.95 0.72 0.05 1",
    "white": "0.85 0.85 0.82 1", "black": "0.05 0.05 0.05 1", "orange": "0.95 0.35 0.02 1", "purple": "0.40 0.10 0.65 1",
    "teal": "0.0 0.55 0.55 1", "pink": "0.95 0.40 0.60 1",
}


def _parts(layout: Layout) -> dict[str, list[str]]:
    out = {}
    for o in layout.objects:
        out[o.id] = [f"{o.id}__{i}" for i in range(o.levels)] if o.kind == "tower" else [o.id]
    return out


def build_mjcf(layout: Layout, jitter: dict | None = None) -> str:
    j = jitter or {}
    fr = j.get("friction", 1.0)
    bodies = []
    for o in layout.objects:
        rgba = COLORS.get(o.color, COLORS["red"])
        x, y = o.x + j.get("dx", {}).get(o.id, 0.0), o.y + j.get("dy", {}).get(o.id, 0.0)
        m = j.get("mass", 1.0)
        if o.kind in ("cup", "glass"):
            bodies.append(f'<body name="{o.id}" pos="{x} {y} 0.0551"><freejoint/><geom type="cylinder" size="0.042 0.055" mass="{0.06*m}" rgba="{rgba}" friction="{0.45*fr} 0.005 0.0001"/></body>')
        elif o.kind == "bottle":
            bodies.append(f'<body name="{o.id}" pos="{x} {y} 0.1201"><freejoint/><geom type="cylinder" size="0.032 0.06" pos="0 0 -0.06" mass="{0.20*m}" rgba="{rgba}" friction="{0.5*fr} 0.005 0.0001"/><geom type="cylinder" size="0.015 0.06" pos="0 0 0.06" mass="{0.03*m}" rgba="{rgba}"/></body>')
        elif o.kind == "ball":
            bodies.append(f'<body name="{o.id}" pos="{x} {y} 0.0351"><freejoint/><geom type="sphere" size="0.035" condim="6" mass="{0.05*m}" rgba="{rgba}" friction="{0.4*fr} 0.01 0.002"/></body>')
        elif o.kind == "box":
            bodies.append(f'<body name="{o.id}" pos="{x} {y} 0.0451"><freejoint/><geom type="box" size="0.045 0.045 0.045" mass="{0.6*m}" rgba="{rgba}" friction="{0.7*fr} 0.005 0.0001"/></body>')
        elif o.kind == "tower":
            for i in range(o.levels):
                z = TOWER_BLOCK / 2 + i * TOWER_BLOCK + 0.0002 * (i + 1)
                bodies.append(f'<body name="{o.id}__{i}" pos="{x} {y} {z}"><freejoint/><geom type="box" size="0.0225 0.0225 0.0225" mass="{0.03*m}" rgba="{rgba}" friction="{0.6*fr} 0.005 0.0001"/></body>')
    hx, hy = layout.pusher_home
    return f"""
<mujoco model="measure_twice">
  <option timestep="0.002" gravity="0 0 -9.81" integrator="implicitfast"/>
  <default><geom condim="4" solref="0.004 1" solimp="0.95 0.99 0.001"/></default>
  <worldbody>
    <geom name="floor" type="plane" size="5 5 0.1" pos="0 0 -0.72"/>
    <geom name="table" type="box" size="{TABLE_W/2} {TABLE_D/2} 0.02" pos="0 0 -0.02" friction="0.6 0.005 0.0001"/>
    <body name="pusher" mocap="true" pos="{hx} {hy} 0.031">
      <geom name="paddle" type="box" size="0.011 0.055 0.03" rgba="0.95 0.35 0.02 1" friction="0.6 0.005 0.0001"/>
    </body>
    {''.join(bodies)}
  </worldbody>
</mujoco>"""


@dataclass
class RefereeResult:
    outcome: Outcome
    poses: list[dict[str, list[float]]]   # per frame (24 fps): name -> [x,y,z,qw,qx,qy,qz]
    tracks: dict[str, list[list[float]]]   # object id -> [[t,x,y],...] every 0.25 s


def _interp(traj: list[list[float]], t: float) -> tuple[float, float, float]:
    for a, b in zip(traj, traj[1:]):
        if a[0] <= t <= b[0]:
            u = 0.0 if b[0] == a[0] else (t - a[0]) / (b[0] - a[0])
            return tuple(a[k] + (b[k] - a[k]) * u for k in (1, 2, 3))
    return tuple(traj[-1][1:4])


def _paddle_dims(traj: list[list[float]]) -> bool:
    """True if the push is along x (paddle face spans y)."""
    a, b = traj[3], traj[4]
    return abs(b[1] - a[1]) >= abs(b[2] - a[2])


def simulate(layout: Layout, spec: ActionSpec | None, jitter: dict | None = None, record: bool = True) -> RefereeResult:
    model = mujoco.MjModel.from_xml_string(build_mjcf(layout, jitter))
    data = mujoco.MjData(model)
    traj = trajectory(spec, layout) if spec else [[0, *layout.pusher_home, 0.031], [SECONDS, *layout.pusher_home, 0.031]]
    if spec and not _paddle_dims(traj):
        gid = mujoco.mj_name2id(model, mujoco.mjtObj.mjOBJ_GEOM, "paddle")
        model.geom_size[gid] = [0.055, 0.011, 0.03]
    parts = _parts(layout)
    names = [n for ps in parts.values() for n in ps]
    bid = {n: mujoco.mj_name2id(model, mujoco.mjtObj.mjOBJ_BODY, n) for n in names}
    mujoco.mj_forward(model, data)
    start = {n: data.xpos[bid[n]].copy() for n in names}
    steps_per_frame = int(round(1 / (FPS * model.opt.timestep)))
    poses, tracks = [], {o: [] for o in parts}
    total_frames = FPS * SECONDS + 1
    for f in range(total_frames):
        t = f / FPS
        if record:
            fr = {n: [*map(float, data.xpos[bid[n]]), *map(float, data.xquat[bid[n]])] for n in names}
            px, py, pz = _interp(traj, t)
            fr["pusher"] = [px, py, pz, 1.0, 0.0, 0.0, 0.0]
            poses.append(fr)
        if f % 6 == 0:
            for o, ps in parts.items():
                c = np.mean([data.xpos[bid[n]] for n in ps], axis=0)
                tracks[o].append([round(t, 2), round(float(c[0]), 3), round(float(c[1]), 3)])
        if f == total_frames - 1:
            break
        for s in range(steps_per_frame):
            ts = t + s * model.opt.timestep
            data.mocap_pos[0] = _interp(traj, ts)
            mujoco.mj_step(model, data)
    # settle a little so final states are at rest
    for _ in range(250):
        mujoco.mj_step(model, data)

    objs = {}
    for o, ps in parts.items():
        cur = [data.xpos[bid[n]] for n in ps]
        st = [start[n] for n in ps]
        disp = max(float(np.linalg.norm((c - s)[:2])) for c, s in zip(cur, st))
        off = any(c[2] < -0.05 for c in cur)
        if len(ps) > 1:
            toppled = any((s[2] - c[2]) > TOWER_BLOCK / 2 for c, s in zip(cur, st))
        else:
            q = data.xquat[bid[ps[0]]]
            up_z = 1 - 2 * (q[1] ** 2 + q[2] ** 2)
            toppled = math.degrees(math.acos(max(-1.0, min(1.0, up_z)))) > 45 and layout.get(o).kind != "ball"
        c = np.mean(cur, axis=0)
        objs[o] = ObjectOutcome(moved=disp > 0.02, toppled=bool(toppled), off_table=bool(off),
                                displacement_cm=round(disp * 100, 1), x=round(float(c[0]), 3), y=round(float(c[1]), 3))
    return RefereeResult(outcome=Outcome(objects=objs, source="referee"), poses=poses, tracks=tracks)


def distribution(layout: Layout, spec: ActionSpec, n: int = 10, seed: int = 0) -> dict[str, dict[str, float]]:
    """Reality distribution: jitter friction/mass/pose ±5% and report per-object outcome frequencies."""
    rng = np.random.default_rng(seed)
    counts: dict[str, dict[str, float]] = {o.id: {"moved": 0, "toppled": 0, "off_table": 0} for o in layout.objects}
    for _ in range(n):
        jit = {
            "friction": float(rng.uniform(0.9, 1.1)),
            "mass": float(rng.uniform(0.9, 1.1)),
            "dx": {o.id: float(rng.normal(0, 0.004)) for o in layout.objects},
            "dy": {o.id: float(rng.normal(0, 0.004)) for o in layout.objects},
        }
        r = simulate(layout, spec, jit, record=False)
        for oid, oo in r.outcome.objects.items():
            for k in ("moved", "toppled", "off_table"):
                counts[oid][k] += int(getattr(oo, k))
    return {oid: {k: v / n for k, v in d.items()} for oid, d in counts.items()}
