"""Blender headless digital twin for Measure Twice.

Run:  Blender --background --factory-startup --python blender_twin.py -- job.json

job.json:
{
  "mode": "frame" | "clip",              # frame = first-frame render; clip = replay MuJoCo poses and render
  "layout": {...},                         # see layout schema in app/twin/layout.py
  "poses": "/abs/poses.json",              # clip: list per frame of {name: [x,y,z,qw,qx,qy,qz]} from the MuJoCo referee
  "along_x": true,                         # clip: paddle orientation
  "out_dir": "/abs/dir",
  "frame_res": [1248, 704],
  "clip_res": [832, 470],
  "clip_fps": 12,
  "seconds": 5
}
Writes: first_frame.png | frames/*.png + states.json (act/sim).
"""
import json
import math
import os
import sys

import bpy
from mathutils import Vector

argv = sys.argv[sys.argv.index("--") + 1:]
JOB = json.load(open(argv[0]))
OUT = JOB["out_dir"]
os.makedirs(OUT, exist_ok=True)
LAYOUT = JOB["layout"]
FPS = 24
SECONDS = int(JOB.get("seconds", 5))
FRAME_END = FPS * SECONDS + 1

TABLE_W = LAYOUT.get("table", {}).get("w", 1.2)
TABLE_D = LAYOUT.get("table", {}).get("d", 0.8)
TABLE_TOP = 0.0
TABLE_T = 0.04
FLOOR_Z = -0.72

COLORS = {
    "red": (0.80, 0.05, 0.04, 1), "blue": (0.05, 0.25, 0.85, 1), "green": (0.06, 0.55, 0.20, 1),
    "yellow": (0.95, 0.72, 0.05, 1), "white": (0.85, 0.85, 0.82, 1), "black": (0.03, 0.03, 0.03, 1),
    "orange": (0.95, 0.35, 0.02, 1), "purple": (0.40, 0.10, 0.65, 1), "teal": (0.0, 0.55, 0.55, 1),
    "pink": (0.95, 0.40, 0.60, 1),
}


# ---------------------------------------------------------------- scene setup
def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.fps = FPS
    sc.frame_start = 1
    sc.frame_end = FRAME_END
    try:
        sc.render.engine = "BLENDER_EEVEE"
    except TypeError:
        sc.render.engine = "BLENDER_EEVEE_NEXT"
    try:
        sc.eevee.taa_render_samples = int(JOB.get("samples", 16))
    except Exception:
        pass
    sc.view_settings.view_transform = "AgX" if "AgX" in [v.identifier for v in sc.view_settings.bl_rna.properties["view_transform"].enum_items] else "Filmic"
    sc.view_settings.look = "None"
    return sc


def mat(name, color, rough=0.5, metallic=0.0, transmission=0.0, wood=False):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = color
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metallic
    if transmission:
        for key in ("Transmission Weight", "Transmission"):
            if key in bsdf.inputs:
                bsdf.inputs[key].default_value = transmission
    if wood:
        tc = nt.nodes.new("ShaderNodeTexCoord")
        mp = nt.nodes.new("ShaderNodeMapping")
        mp.inputs["Scale"].default_value = (2.0, 28.0, 2.0)
        noise = nt.nodes.new("ShaderNodeTexNoise")
        noise.inputs["Scale"].default_value = 4.0
        noise.inputs["Detail"].default_value = 12.0
        noise.inputs["Roughness"].default_value = 0.62
        ramp = nt.nodes.new("ShaderNodeValToRGB")
        ramp.color_ramp.elements[0].position = 0.35
        ramp.color_ramp.elements[0].color = (0.16, 0.07, 0.025, 1)
        ramp.color_ramp.elements[1].position = 0.72
        ramp.color_ramp.elements[1].color = (0.45, 0.24, 0.10, 1)
        nt.links.new(tc.outputs["Object"], mp.inputs["Vector"])
        nt.links.new(mp.outputs["Vector"], noise.inputs["Vector"])
        nt.links.new(noise.outputs["Fac"], ramp.inputs["Fac"])
        nt.links.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])
    return m


def add_rb(obj, *args, **kwargs):
    """Physics lives in the MuJoCo referee; Blender only renders."""
    return None


def build_world():
    sc = bpy.context.scene
    world = bpy.data.worlds.new("World")
    sc.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    bg.inputs["Color"].default_value = (0.55, 0.58, 0.62, 1)
    bg.inputs["Strength"].default_value = 0.25

    # floor
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, FLOOR_Z - 0.05))
    floor = bpy.context.active_object
    floor.name = "floor"
    floor.scale = (12, 12, 0.1)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    floor.data.materials.append(mat("floor", (0.08, 0.08, 0.09, 1), rough=0.8))
    add_rb(floor, "PASSIVE", shape="CONVEX_HULL")

    # table
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, TABLE_TOP - TABLE_T / 2))
    table = bpy.context.active_object
    table.name = "table"
    table.scale = (TABLE_W, TABLE_D, TABLE_T)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    table.data.materials.append(mat("wood", (0.5, 0.3, 0.12, 1), rough=0.45, wood=True))
    add_rb(table, "PASSIVE", friction=0.6, shape="CONVEX_HULL")
    for sx in (-1, 1):
        for sy in (-1, 1):
            bpy.ops.mesh.primitive_cube_add(size=1, location=(sx * (TABLE_W / 2 - 0.05), sy * (TABLE_D / 2 - 0.05), (FLOOR_Z + TABLE_TOP - TABLE_T) / 2))
            leg = bpy.context.active_object
            leg.scale = (0.05, 0.05, TABLE_TOP - TABLE_T - FLOOR_Z)
            leg.data.materials.append(bpy.data.materials["wood"])

    # back wall for context
    bpy.ops.mesh.primitive_plane_add(size=12, location=(0, 2.2, 1.0), rotation=(math.radians(90), 0, 0))
    wall = bpy.context.active_object
    wall.data.materials.append(mat("wall", (0.42, 0.44, 0.47, 1), rough=0.9))

    # lights
    bpy.ops.object.light_add(type="AREA", location=(-0.8, -0.6, 1.6))
    key = bpy.context.active_object
    key.data.energy = 90
    key.data.size = 1.2
    key.rotation_euler = (math.radians(35), math.radians(-30), 0)
    bpy.ops.object.light_add(type="SUN", location=(1, 1, 3))
    sun = bpy.context.active_object
    sun.data.energy = 1.1
    sun.rotation_euler = (math.radians(40), math.radians(25), math.radians(30))

    # camera: oblique overhead from the front
    cam_cfg = LAYOUT.get("camera", {})
    elev = math.radians(cam_cfg.get("elevation_deg", 58))
    dist = cam_cfg.get("distance", 1.45)
    loc = Vector((0, -dist * math.cos(elev), dist * math.sin(elev)))
    bpy.ops.object.camera_add(location=loc)
    cam = bpy.context.active_object
    direction = Vector((0, 0.02, 0)) - loc
    cam.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    cam.data.lens = cam_cfg.get("lens", 30)
    sc.camera = cam


def obj_color(o):
    return COLORS.get(o.get("color", "red"), COLORS["red"])


def build_object(o):
    """Returns list of blender objects that belong to this logical object."""
    kind = o["kind"]
    x, y = o["x"], o["y"]
    col = obj_color(o)
    parts = []
    if kind in ("cup", "glass"):
        r, h = 0.042, 0.11
        bpy.ops.mesh.primitive_cylinder_add(vertices=32, radius=r, depth=h, location=(x, y, TABLE_TOP + h / 2))
        ob = bpy.context.active_object
        # taper the cup slightly
        for v in ob.data.vertices:
            if v.co.z < 0:
                v.co.x *= 0.78
                v.co.y *= 0.78
        if kind == "glass":
            ob.data.materials.append(mat("glass_" + o["id"], (0.75, 0.9, 1.0, 1), rough=0.05, transmission=0.9))
        else:
            ob.data.materials.append(mat("cup_" + o["id"], col, rough=0.25))
        add_rb(ob, mass=0.06, friction=0.45, bounce=0.15)
        parts.append(ob)
    elif kind == "bottle":
        r, h = 0.032, 0.24
        bpy.ops.mesh.primitive_cylinder_add(vertices=32, radius=r, depth=h, location=(x, y, TABLE_TOP + h / 2))
        ob = bpy.context.active_object
        for v in ob.data.vertices:
            if v.co.z > h * 0.25:
                v.co.x *= 0.45
                v.co.y *= 0.45
        ob.data.materials.append(mat("bottle_" + o["id"], col, rough=0.15, transmission=0.3))
        add_rb(ob, mass=0.25, friction=0.5, bounce=0.05)
        parts.append(ob)
    elif kind == "ball":
        r = 0.035
        bpy.ops.mesh.primitive_uv_sphere_add(segments=32, ring_count=16, radius=r, location=(x, y, TABLE_TOP + r))
        ob = bpy.context.active_object
        bpy.ops.object.shade_smooth()
        ob.data.materials.append(mat("ball_" + o["id"], col, rough=0.35))
        add_rb(ob, mass=0.05, friction=0.4, bounce=0.5, shape="SPHERE")
        parts.append(ob)
    elif kind == "box":
        s = 0.09
        bpy.ops.mesh.primitive_cube_add(size=s, location=(x, y, TABLE_TOP + s / 2))
        ob = bpy.context.active_object
        ob.data.materials.append(mat("box_" + o["id"], col, rough=0.7))
        add_rb(ob, mass=0.6, friction=0.7, bounce=0.02, shape="BOX")
        parts.append(ob)
    elif kind == "tower":
        levels = int(o.get("levels", 5))
        s = 0.045
        palette = [COLORS["yellow"], COLORS["blue"], COLORS["red"], COLORS["green"], COLORS["purple"], COLORS["orange"]]
        for i in range(levels):
            bpy.ops.mesh.primitive_cube_add(size=s, location=(x, y, TABLE_TOP + s / 2 + i * s + 0.0002 * (i + 1)))
            ob = bpy.context.active_object
            ob.name = f"{o['id']}__{i}"
            ob.data.materials.append(mat(f"blk_{o['id']}_{i}", palette[i % len(palette)], rough=0.55))
            add_rb(ob, mass=0.03, friction=0.6, bounce=0.02, shape="BOX")
            parts.append(ob)
    else:
        raise ValueError("unknown kind " + kind)
    for p in parts:
        p["mt_id"] = o["id"]
    if len(parts) == 1:
        parts[0].name = o["id"]
    return parts


def build_pusher(x0, y0, z0=TABLE_TOP + 0.031, along_x=True):
    """Orange robot paddle + dark arm. Returns (paddle, arm, joint)."""
    bpy.ops.mesh.primitive_cube_add(size=1, location=(x0, y0, z0))
    pad = bpy.context.active_object
    pad.name = "pusher"
    pad.scale = (0.022, 0.11, 0.06) if along_x else (0.11, 0.022, 0.06)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    bev = pad.modifiers.new("bevel", "BEVEL")
    bev.width = 0.004
    bev.segments = 3
    pad.data.materials.append(mat("pusher", COLORS["orange"], rough=0.35))
    bpy.ops.mesh.primitive_cylinder_add(radius=0.013, depth=0.6, location=(x0, y0, z0 + 0.33))
    arm = bpy.context.active_object
    arm.name = "arm"
    arm.data.materials.append(mat("arm", (0.10, 0.10, 0.11, 1), rough=0.3, metallic=0.85))
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.022, location=(x0, y0, z0 + 0.045))
    joint = bpy.context.active_object
    joint.name = "joint"
    joint.data.materials.append(bpy.data.materials["arm"])
    return pad, arm, joint


def place(ob, pose):
    ob.location = pose[:3]
    ob.rotation_mode = "QUATERNION"
    ob.rotation_quaternion = pose[3:7]


def main():
    sc = reset()
    build_world()
    parts = {}
    for o in LAYOUT["objects"]:
        for p in build_object(o):
            parts[p.name] = p
    mode = JOB["mode"]
    if mode == "frame":
        hx, hy = JOB.get("pusher_pose") or LAYOUT.get("pusher_home", [-0.50, -0.31])
        build_pusher(hx, hy, along_x=JOB.get("along_x", True))
        sc.render.resolution_x, sc.render.resolution_y = JOB.get("frame_res", [1248, 704])
        sc.render.resolution_percentage = 100
        sc.render.filepath = os.path.join(OUT, "first_frame.png")
        bpy.ops.render.render(write_still=True)
        print("MT_DONE first_frame")
        return

    poses = json.load(open(JOB["poses"]))
    p0 = poses[0]["pusher"]
    pad, arm, joint = build_pusher(p0[0], p0[1], p0[2], JOB.get("along_x", True))
    clip_fps = int(JOB.get("clip_fps", 12))
    step = max(1, FPS // clip_fps)
    frames_dir = os.path.join(OUT, "frames")
    os.makedirs(frames_dir, exist_ok=True)
    sc.render.resolution_x, sc.render.resolution_y = JOB.get("clip_res", [832, 470])
    sc.render.resolution_percentage = 100
    sc.render.image_settings.file_format = "JPEG"
    sc.render.image_settings.quality = 88
    idx = 0
    for f in range(0, len(poses), step):
        fr = poses[f]
        for name, ob in parts.items():
            if name in fr:
                place(ob, fr[name])
        px, py, pz = fr["pusher"][:3]
        pad.location = (px, py, pz)
        arm.location = (px, py, pz + 0.33)
        joint.location = (px, py, pz + 0.045)
        sc.render.filepath = os.path.join(frames_dir, f"{idx:04d}.jpg")
        bpy.ops.render.render(write_still=True)
        idx += 1
    print("MT_DONE clip", idx)


main()
