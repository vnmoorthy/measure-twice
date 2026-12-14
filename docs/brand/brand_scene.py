"""Cinematic brand render for Measure Twice: a robot arm surrounded by its imagined futures.

Blender --background --factory-startup --python brand_scene.py -- <out_dir> [still|loop] [width] [height] [frames]
Orange holograms = PAN 2's imagined futures; cyan = the physics referee's reality.
"""
import math
import os
import sys

import bpy
from mathutils import Vector

argv = sys.argv[sys.argv.index("--") + 1:]
OUT = argv[0]
MODE = argv[1] if len(argv) > 1 else "still"
W = int(argv[2]) if len(argv) > 2 else 1920
H = int(argv[3]) if len(argv) > 3 else 1080
FRAMES = int(argv[4]) if len(argv) > 4 else 96
os.makedirs(OUT, exist_ok=True)

ORANGE = (1.0, 0.35, 0.12, 1)
CYAN = (0.36, 0.88, 1.0, 1)

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
try:
    sc.render.engine = "BLENDER_EEVEE"
except TypeError:
    sc.render.engine = "BLENDER_EEVEE_NEXT"
try:
    sc.eevee.taa_render_samples = 48
    sc.eevee.use_raytracing = True
except Exception:
    pass
sc.render.resolution_x, sc.render.resolution_y = W, H
sc.render.fps = 24
sc.frame_start, sc.frame_end = 1, FRAMES
try:
    sc.view_settings.view_transform = "Standard"
    sc.view_settings.look = "None"
    sc.view_settings.exposure = -0.35
except Exception:
    pass


def mat(name, color=(0.05, 0.05, 0.06, 1), rough=0.4, metal=0.0, emit=None, strength=0.0, alpha=1.0, transmission=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = color
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    if emit:
        for k in ("Emission Color", "Emission"):
            if k in b.inputs:
                b.inputs[k].default_value = emit
        if "Emission Strength" in b.inputs:
            b.inputs["Emission Strength"].default_value = strength
    if transmission:
        for k in ("Transmission Weight", "Transmission"):
            if k in b.inputs:
                b.inputs[k].default_value = transmission
    if alpha < 1.0:
        b.inputs["Alpha"].default_value = alpha
        try:
            m.surface_render_method = "BLENDED"
        except Exception:
            pass
    return m


def add(obj, m):
    obj.data.materials.append(m)
    return obj


# ------------------------------------------------------------ world
world = bpy.data.worlds.new("w")
sc.world = world
world.use_nodes = True
world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.004, 0.006, 0.012, 1)
world.node_tree.nodes["Background"].inputs["Strength"].default_value = 1.0

# glossy reflective floor
bpy.ops.mesh.primitive_plane_add(size=40, location=(0, 0, -0.75))
add(bpy.context.active_object, mat("floor", (0.008, 0.009, 0.012, 1), rough=0.12, metal=0.6))
# holographic floor grid (wireframe of a subdivided plane)
bpy.ops.mesh.primitive_grid_add(x_subdivisions=60, y_subdivisions=60, size=24, location=(0, 0, -0.749))
grid = bpy.context.active_object
wf = grid.modifiers.new("wf", "WIREFRAME")
wf.thickness = 0.006
add(grid, mat("grid", (0, 0, 0, 1), emit=CYAN, strength=0.22))

# graphite table slab with glowing edges
bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, -0.02))
slab = bpy.context.active_object
slab.scale = (1.2, 0.8, 0.04)
bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
bev = slab.modifiers.new("b", "BEVEL")
bev.width, bev.segments = 0.006, 3
add(slab, mat("slab", (0.012, 0.014, 0.018, 1), rough=0.22, metal=0.5))
for (x, y, sx, sy) in [(0, 0.401, 1.2, 0.004), (0, -0.401, 1.2, 0.004), (0.601, 0, 0.004, 0.8), (-0.601, 0, 0.004, 0.8)]:
    bpy.ops.mesh.primitive_cube_add(size=1, location=(x, y, 0.0005))
    e = bpy.context.active_object
    e.scale = (sx, sy, 0.004)
    add(e, mat(f"edge{x}{y}", emit=CYAN, strength=2.5))
# measurement ticks along the near edge (the "measure" motif)
for i in range(-24, 25):
    bpy.ops.mesh.primitive_cube_add(size=1, location=(i * 0.024, -0.392, 0.0008))
    t = bpy.context.active_object
    t.scale = (0.0025, 0.014 if i % 5 else 0.026, 0.001)
    add(t, mat(f"tick{i}", emit=CYAN, strength=1.6))
# leg column into the void
bpy.ops.mesh.primitive_cylinder_add(radius=0.08, depth=0.72, location=(0, 0, -0.39))
add(bpy.context.active_object, mat("leg", (0.02, 0.02, 0.025, 1), rough=0.3, metal=0.8))

# ------------------------------------------------------------ objects (the real scene)
def cup(loc, m, wire=False, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=0.042, depth=0.11, location=loc, rotation=rot)
    o = bpy.context.active_object
    for v in o.data.vertices:
        if v.co.z < 0:
            v.co.x *= 0.78
            v.co.y *= 0.78
    if wire:
        w = o.modifiers.new("w", "WIREFRAME")
        w.thickness = 0.0025
    return add(o, m)


real_cup = cup((0.12, 0.0, 0.055), mat("cup", (0.75, 0.04, 0.03, 1), rough=0.22))
bpy.ops.mesh.primitive_uv_sphere_add(radius=0.035, location=(0.05, -0.22, 0.035))
bpy.ops.object.shade_smooth()
add(bpy.context.active_object, mat("ball", (0.05, 0.3, 0.9, 1), rough=0.2))
bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=0.032, depth=0.24, location=(0.40, 0.05, 0.12))
b = bpy.context.active_object
for v in b.data.vertices:
    if v.co.z > 0.03:
        v.co.x *= 0.45
        v.co.y *= 0.45
add(b, mat("bottle", (0.05, 0.5, 0.25, 1), rough=0.1, transmission=0.4))
pal = [(0.95, 0.72, 0.05, 1), (0.05, 0.25, 0.85, 1), (0.8, 0.05, 0.04, 1), (0.06, 0.55, 0.2, 1), (0.4, 0.1, 0.65, 1)]
for i in range(5):
    bpy.ops.mesh.primitive_cube_add(size=0.045, location=(-0.12, 0.2, 0.0225 + i * 0.0452))
    add(bpy.context.active_object, mat(f"blk{i}", pal[i], rough=0.5))

# ------------------------------------------------------------ imagined futures (orange holograms) + reality (cyan)
ghost = mat("ghost", (0, 0, 0, 1), emit=ORANGE, strength=1.6, alpha=0.6)
ghost_soft = mat("ghost_soft", (1, 0.3, 0.08, 1), emit=ORANGE, strength=0.35, alpha=0.10)
real = mat("reality", (0, 0, 0, 1), emit=CYAN, strength=2.2, alpha=0.75)
futures = [
    ((0.36, -0.10, 0.042), (math.radians(90), 0, math.radians(20))),   # slid right, tipped
    ((0.10, 0.27, 0.055), (0, 0, 0)),                                  # pushed to the back
    ((0.47, 0.22, 0.042), (math.radians(80), 0, math.radians(-35))),  # into the bottle
    ((-0.12, -0.12, 0.055), (0, 0, 0)),                                # pulled left
]
for i, (loc, rot) in enumerate(futures):
    cup(loc, ghost, wire=True, rot=rot)
    cup(loc, ghost_soft, rot=rot)
    # glowing trajectory arc from the real cup to each future
    curve = bpy.data.curves.new(f"arc{i}", "CURVE")
    curve.dimensions = "3D"
    curve.bevel_depth = 0.0028
    sp = curve.splines.new("BEZIER")
    sp.bezier_points.add(1)
    a, c = Vector((0.12, 0.0, 0.11)), Vector(loc) + Vector((0, 0, 0.06))
    mid = (a + c) / 2 + Vector((0, 0, 0.16 + 0.04 * i))
    sp.bezier_points[0].co, sp.bezier_points[1].co = a, c
    sp.bezier_points[0].handle_right = a.lerp(mid, 0.8)
    sp.bezier_points[0].handle_left = a
    sp.bezier_points[1].handle_left = c.lerp(mid, 0.8)
    sp.bezier_points[1].handle_right = c
    ob = bpy.data.objects.new(f"arc{i}", curve)
    sc.collection.objects.link(ob)
    ob.data.materials.append(mat(f"arcm{i}", emit=ORANGE, strength=3.5))
    # endpoint marker ring
    bpy.ops.mesh.primitive_torus_add(major_radius=0.065, minor_radius=0.0018, location=(loc[0], loc[1], 0.002))
    add(bpy.context.active_object, mat(f"ring{i}", emit=ORANGE, strength=3))
# the referee's reality: one cyan outcome, measured
cup((0.30, 0.0, 0.055), real, wire=True)
bpy.ops.mesh.primitive_torus_add(major_radius=0.07, minor_radius=0.0025, location=(0.30, 0.0, 0.002))
add(bpy.context.active_object, mat("rring", emit=CYAN, strength=3.5))
# caliper bracket between real cup and reality (the 'measure' line)
for x in (0.12, 0.30):
    bpy.ops.mesh.primitive_cube_add(size=1, location=(x, -0.075, 0.03))
    t = bpy.context.active_object
    t.scale = (0.002, 0.002, 0.05)
    add(t, mat(f"cal{x}", emit=CYAN, strength=6))
bpy.ops.mesh.primitive_cube_add(size=1, location=(0.21, -0.075, 0.05))
t = bpy.context.active_object
t.scale = (0.18, 0.002, 0.002)
add(t, mat("calbar", emit=CYAN, strength=6))

# ------------------------------------------------------------ robot arm (segmented, industrial)
dark = mat("armdark", (0.02, 0.022, 0.026, 1), rough=0.25, metal=0.9)
accent = mat("armaccent", emit=ORANGE, strength=3)
base = Vector((-0.78, -0.25, -0.02))
bpy.ops.mesh.primitive_cylinder_add(radius=0.11, depth=0.08, location=base)
add(bpy.context.active_object, dark)
bpy.ops.mesh.primitive_torus_add(major_radius=0.112, minor_radius=0.006, location=base + Vector((0, 0, 0.042)))
add(bpy.context.active_object, accent)
pts = [base + Vector((0, 0, 0.05)), Vector((-0.62, -0.18, 0.55)), Vector((-0.08, -0.03, 0.42)), Vector((0.035, 0.0, 0.07))]
for i in range(3):
    a, c = pts[i], pts[i + 1]
    d = c - a
    bpy.ops.mesh.primitive_cylinder_add(radius=0.035 - i * 0.008, depth=d.length, location=(a + c) / 2)
    seg = bpy.context.active_object
    seg.rotation_mode = "QUATERNION"
    seg.rotation_quaternion = d.to_track_quat("Z", "Y")
    add(seg, dark)
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.05 - i * 0.01, location=c)
    bpy.ops.object.shade_smooth()
    add(bpy.context.active_object, dark)
    bpy.ops.mesh.primitive_torus_add(major_radius=0.05 - i * 0.01, minor_radius=0.004, location=c)
    add(bpy.context.active_object, accent)
bpy.ops.mesh.primitive_cube_add(size=1, location=(0.06, 0.0, 0.032))
pad = bpy.context.active_object
pad.scale = (0.022, 0.11, 0.06)
bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
add(pad, mat("pad", ORANGE, rough=0.3, emit=ORANGE, strength=0.8))

# ------------------------------------------------------------ lights
def area(loc, rot, energy, color, size):
    bpy.ops.object.light_add(type="AREA", location=loc, rotation=rot)
    l = bpy.context.active_object
    l.data.energy, l.data.color, l.data.size = energy, color, size
    return l


area((-1.2, -1.0, 1.4), (math.radians(50), 0, math.radians(-45)), 260, (1.0, 0.62, 0.42), 1.2)    # warm key
area((0.9, 1.4, 0.9), (math.radians(-60), 0, math.radians(150)), 380, (0.45, 0.85, 1.0), 1.5)     # cyan rim
area((0.0, -0.2, 2.2), (0, 0, 0), 60, (0.7, 0.8, 1.0), 2.5)                                       # soft top

# ------------------------------------------------------------ camera
bpy.ops.object.camera_add()
cam = bpy.context.active_object
sc.camera = cam
cam.data.lens = 38
cam.data.dof.use_dof = True
cam.data.dof.aperture_fstop = 2.2
target = Vector((-0.12, 0.05, 0.10))
cam.data.dof.focus_distance = 2.2
cam.data.dof.aperture_fstop = 3.2


def place_cam(t):
    ang = math.radians(-30 + 16 * t)
    r = 2.25
    cam.location = Vector((target.x + 0.55 + r * math.sin(ang), target.y - r * math.cos(ang), 0.78 - 0.08 * t))
    cam.rotation_euler = (target - cam.location).to_track_quat("-Z", "Y").to_euler()


if MODE == "still":
    place_cam(0.35)
    sc.render.filepath = os.path.join(OUT, "brand_raw.png")
    bpy.ops.render.render(write_still=True)
else:
    os.makedirs(os.path.join(OUT, "loop"), exist_ok=True)
    for f in range(FRAMES):
        t = 0.5 - 0.5 * math.cos(2 * math.pi * f / FRAMES)  # ease back and forth -> seamless loop
        place_cam(t)
        sc.frame_set(f + 1)
        sc.render.filepath = os.path.join(OUT, "loop", f"{f:04d}.png")
        bpy.ops.render.render(write_still=True)
print("MT_BRAND_DONE")
