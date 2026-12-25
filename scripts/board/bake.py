"""Computes the light on the board with Cycles. Run: blender -b --factory-startup -P scripts/board/bake.py -- <work folder>

Three separate lights go into one picture (r: low light from the north, g: soft light from above, b: low light from the west),
so the page can mix them live.
"""
import json
import math
import sys

import bpy
import numpy as np

OUT = sys.argv[sys.argv.index("--") + 1]
L = json.load(open(OUT + "/layout.json"))
P = np.load(OUT + "/parts.npz")
X0, X1, N0, N1 = L["world"]
SCALE = 16

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
prefs = bpy.context.preferences.addons["cycles"].preferences
prefs.compute_device_type = "OPTIX"
prefs.get_devices()
for d in prefs.devices:
    d.use = d.type == "OPTIX"
scene.render.engine = "CYCLES"
c = scene.cycles
c.device, c.samples, c.use_denoising, c.denoiser, c.max_bounces = "GPU", 384, True, "OPENIMAGEDENOISE", 3
scene.view_settings.view_transform = "Raw"
scene.render.resolution_x, scene.render.resolution_y = int((X1 - X0) * SCALE), int((N1 - N0) * SCALE)
scene.render.image_settings.file_format = "OPEN_EXR"


def matte(name, value):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    n = m.node_tree.nodes
    n.clear()
    d, o = n.new("ShaderNodeBsdfDiffuse"), n.new("ShaderNodeOutputMaterial")
    d.inputs[0].default_value = (value, value, value, 1)
    m.node_tree.links.new(d.outputs[0], o.inputs[0])
    return m


dark, ground = matte("dark", 0.12), matte("ground", 0.3)
meshes = {}
for name in {k.split(".")[0] for k in P.files}:
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(P[name + ".pos"].tolist(), [], P[name + ".idx"].tolist())
    mesh.materials.append(dark)
    meshes[name] = mesh
for part, x, n, turn, s, lift in L["parts"]:
    o = bpy.data.objects.new(part, meshes[part])
    o.location, o.rotation_euler, o.scale = (x, n, lift), (0, 0, turn), (s, s, s)
    o.visible_camera = False
    scene.collection.objects.link(o)

mesh = bpy.data.meshes.new("board")
mesh.from_pydata([(X0, N0, 0), (X1, N0, 0), (X1, N1, 0), (X0, N1, 0)], [], [(0, 1, 2, 3)])
mesh.materials.append(ground)
scene.collection.objects.link(bpy.data.objects.new("board", mesh))

cam = bpy.data.cameras.new("top")
cam.type, cam.ortho_scale = "ORTHO", N1 - N0
o = bpy.data.objects.new("top", cam)
o.location = ((X0 + X1) / 2, (N0 + N1) / 2, 60)
scene.collection.objects.link(o)
scene.camera = o

world = bpy.data.worlds.new("sky")
world.use_nodes = True
scene.world = world
sky = world.node_tree.nodes["Background"].inputs
sky[0].default_value = (1, 1, 1, 1)
sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
scene.collection.objects.link(sun)

for name, up, turn, spread, strength, amb in (("north", 24, 0, 16, 3, 0), ("above", 0, 0, 1, 0, 1), ("west", 20, 90, 12, 3, 0)):
    sun.data.energy, sun.data.angle = strength, math.radians(spread)
    # A sun shines along its own -z. Tilt it so that it stands `up` degrees above the horizon.
    sun.rotation_euler = (math.radians(-(90 - up)), 0, math.radians(turn))
    sky[1].default_value = amb
    scene.render.filepath = f"{OUT}/light-{name}.exr"
    bpy.ops.render.render(write_still=True)
    im = bpy.data.images.load(scene.render.filepath)
    a = np.array(im.pixels[:], np.float32).reshape(im.size[1], im.size[0], -1)[..., 0]
    print("LIGHT", name, a.shape, "max %.3f median %.3f min %.3f" % (np.percentile(a, 99.5), np.median(a), a.min()))
    np.save(f"{OUT}/light-{name}.npy", a)
