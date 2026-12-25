"""Models every part of the board. Run: blender -b --factory-startup -P scripts/board/parts.py -- <work folder>

Blender is z-up (x right, y north). The packer turns that into three.js y-up.
"""
import json
import math
import os
import sys
from collections import defaultdict

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

OUT = sys.argv[sys.argv.index("--") + 1]

# Material ids, shared with src/components/world/shaders.ts
EPOXY, GOLD, STEEL, CERAMIC, GLOSS, INK, LIGHT, _, ALU, SCREEN, STRIP = range(11)

parts = {}


class Part:
    def __init__(self):
        self.verts, self.faces, self.mats = [], [], []

    def add(self, bm, mat, at=(0, 0, 0), rot=0.0, top=None):
        """Merge a bmesh. `top` is the material of faces that look up."""
        m = Matrix.Translation(at) @ Matrix.Rotation(rot, 4, "Z")
        base = len(self.verts)
        bm.verts.index_update()
        bm.normal_update()
        self.verts += [m @ v.co for v in bm.verts]
        for f in bm.faces:
            self.faces.append([base + v.index for v in f.verts])
            self.mats.append(top if top is not None and f.normal.z > 0.9 else mat)
        bm.free()
        return self


def bevel(bm, size, segments=1, edges=None):
    if size:
        bmesh.ops.bevel(bm, geom=list(edges or bm.edges), offset=size, segments=segments, profile=0.5, affect="EDGES", clamp_overlap=True)
    return bm


def box(w, d, h, b=0.03, z=0.0, segments=1, taper=0.0):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    for v in bm.verts:
        k = 1 - taper if v.co.z > 0 else 1
        v.co = Vector((v.co.x * w * k, v.co.y * d * k, (v.co.z + 0.5) * h + z))
    return bevel(bm, b, segments)


def prism(points, h, b=0.03, z=0.0, holes=(), segments=1, inset=0.0):
    """Extrude a flat outline (counter-clockwise), with holes."""
    curve = bpy.data.curves.new("o", "CURVE")
    curve.dimensions, curve.fill_mode = "2D", "BOTH"
    curve.extrude, curve.bevel_depth, curve.bevel_resolution, curve.offset = h / 2 - b, b, segments - 1, -b - inset
    for loop in (points, *holes):
        s = curve.splines.new("POLY")
        s.points.add(len(loop) - 1)
        for p, q in zip(s.points, loop):
            p.co = (q[0], q[1], 0, 1)
        s.use_cyclic_u = True
    obj = bpy.data.objects.new("o", curve)
    bpy.context.collection.objects.link(obj)
    mesh = bpy.data.meshes.new_from_object(obj.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bpy.data.objects.remove(obj)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
    bmesh.ops.translate(bm, verts=bm.verts, vec=(0, 0, z + h / 2))
    return bm


def stand(bm):
    """Raises a flat outline: what looked up now faces south, towards the visitor."""
    bmesh.ops.transform(bm, matrix=Matrix.Rotation(math.pi / 2, 4, "X"), verts=bm.verts)
    return bm


def lathe(profile, n=40):
    """Spin an (r, z) profile around the z axis."""
    bm = bmesh.new()
    rings = []
    for r, z in profile:
        if r == 0:
            rings.append([bm.verts.new((0, 0, z))])
        else:
            rings.append([bm.verts.new((r * math.cos(a), r * math.sin(a), z)) for a in np.linspace(0, math.tau, n, False)])
    for a, b in zip(rings, rings[1:]):
        for i in range(n):
            j = (i + 1) % n
            quad = [a[i % len(a)], a[j % len(a)], b[j % len(b)], b[i % len(b)]]
            quad = list(dict.fromkeys(quad))
            if len(quad) > 2:
                bm.faces.new(quad)
    bm.normal_update()
    return bm


def strip(path, width, thick):
    """A bent metal strip: `path` is a list of (y, z), extruded along x."""
    bm = bmesh.new()
    path = [Vector((0, *p)) for p in path]
    rows = []
    for i, p in enumerate(path):
        a = (p - path[i - 1]).normalized() if i else (path[1] - p).normalized()
        b = (path[i + 1] - p).normalized() if i + 1 < len(path) else a
        t = (a + b).normalized()
        n = Vector((0, -t.z, t.y)) * (thick / 2 / max(0.5, t.dot(a)))
        rows.append([bm.verts.new(p + n * s + Vector((x * width / 2, 0, 0))) for s, x in ((1, -1), (1, 1), (-1, 1), (-1, -1))])
    for a, b in zip(rows, rows[1:]):
        for i in range(4):
            bm.faces.new((a[i], a[(i + 1) % 4], b[(i + 1) % 4], b[i]))
    bm.faces.new(rows[0][::-1])
    bm.faces.new(rows[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


def package(w, d, h, lift=0.07, b=0.035):
    """A moulded chip body: both halves lean in from the seam."""
    bm = bmesh.new()
    k = 0.09 * h
    rows = [(w / 2 - k, d / 2 - k, 0), (w / 2, d / 2, h * 0.45), (w / 2, d / 2, h * 0.52), (w / 2 - k * 1.3, d / 2 - k * 1.3, h)]
    loops = [[bm.verts.new((x * a, y * c, z + lift)) for a, c in ((-1, -1), (1, -1), (1, 1), (-1, 1))] for x, y, z in rows]
    for p, q in zip(loops, loops[1:]):
        for i in range(4):
            bm.faces.new((p[i], p[(i + 1) % 4], q[(i + 1) % 4], q[i]))
    bm.faces.new(loops[0][::-1])
    bm.faces.new(loops[-1])
    bm.normal_update()
    return bevel(bm, b, 1, [e for e in bm.edges if e.calc_face_angle(0) > 0.6])


def legs(part, n, pitch, reach, side_len, h, width):
    """Gull-wing legs along one side that faces -y, then rotated by the caller."""
    for i in range(n):
        x = (i - (n - 1) / 2) * pitch
        bm = strip([(0.04, h), (-reach * 0.35, h), (-reach * 0.6, 0.035), (-reach, 0.035)], width, 0.055)
        yield bm, (x, -side_len / 2, 0)


def leaded(w, d, h, nx, ny, pitch, reach=0.42, width=0.13):
    p = Part().add(package(w, d, h), EPOXY)
    for n, span, turn in ((nx, d, 0), (ny, w, math.pi / 2)):
        for flip in (0, math.pi) if n else ():
            for bm, at in legs(p, n, pitch, reach, span, 0.07 + h * 0.48, width):
                r = Matrix.Rotation(turn + flip, 4, "Z")
                p.add(bm, GOLD, r @ Vector(at), turn + flip)
    return p


# ---------------------------------------------------------------- the name
NAME = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "name.json")))
for ch, glyph in NAME["letters"].items():
    # Upright: x = 0 in its middle, the foot at 0. Gold in front and behind, a line of light between gold and body.
    outer, *holes = [[(x * NAME["high"], y * NAME["high"]) for x, y in loop] for loop in glyph["loops"]]
    p = Part().add(stand(prism(outer, 1.0, 0.036, -0.5, holes, 1, 0.06)), GLOSS)
    for side in (-1, 1):
        p.add(stand(prism(outer, 0.06, 0.0, 0.53 * side - 0.03, holes, 1, 0.12)), STRIP)
        p.add(stand(prism(outer, 0.12, 0.036, 0.62 * side - 0.06, holes, 2)), GOLD)
    parts["letter" + ch] = p


# ---------------------------------------------------------------- portals: the visitor flies through these
def portal(half, high, wide, tall, cut, deep, mat):
    inner = lambda e: [(half - e, 0), (half - e, high - cut - e * 0.41), (half - cut - e * 0.41, high - e)]
    mirror = lambda pts: [(-x, y) for x, y in pts[::-1]]
    a, b, c = inner(0), inner(0.05), [(wide, 0), (wide, tall - cut), (wide - cut, tall)]
    band = lambda o, i: o + mirror(o) + [(-x, y) for x, y in i] + i[::-1]
    p = Part().add(stand(prism(band(c, a), deep, 0.05, -deep / 2)), mat)
    return p.add(stand(prism(band(a, b), 0.12, 0.0, -0.06)), STRIP)


parts["rib"] = portal(3.9, 4.9, 5.3, 6.5, 1.0, 0.36, ALU)
for s in (-1, 1):  # fins outside, as on a heat sink
    for i in range(4):
        parts["rib"].add(box(0.9, 0.1, 5.2 - i * 0.5, 0.02, 0.05), ALU, (s * (5.7 + i * 0.05), (i - 1.5) * 0.3, 0))
parts["door"] = portal(2.55, 4.55, 7.0, 6.0, 0.8, 0.6, EPOXY)

# The rim of the hole through which the camera dives.
parts["well"] = Part().add(lathe([(3.02, -0.9), (3.02, 0.02), (3.1, 0.1), (3.5, 0.13), (3.52, 0.09), (3.6, 0.09), (3.62, 0.13), (4.15, 0.11), (4.3, 0.0)], 96), GOLD)

# ---------------------------------------------------------------- a certificate: a card in its slot
# The picture faces -y and its middle is 2.08 above the floor.
p = Part().add(box(3.3, 0.14, 2.66, 0.03, 0.75), GLOSS).add(box(3.0, 0.12, 0.5, 0.0, 0.3), GLOSS).add(box(3.0, 0.17, 0.03, 0.0, 0.72), STRIP)
for i in range(23):
    if i not in (15, 16):  # the notch, so that nobody plugs it in the wrong way round
        p.add(box(0.085, 0.014, 0.3, 0.0, 0.38), GOLD, ((i - 11) * 0.127, -0.066, 0))
p.add(box(3.5, 0.62, 0.4, 0.05, 0.0), EPOXY).add(box(3.62, 0.36, 0.16, 0.03, 0.0), GOLD)
for s in (-1, 1):
    p.add(box(0.26, 0.5, 1.05, 0.05, 0.0), EPOXY, (s * 1.72, 0, 0))
parts["card"] = p

# A bar of light on top of a memory module.
parts["bar"] = Part().add(box(11.9, 0.2, 0.05, 0.0, 0.0), STEEL).add(box(11.7, 0.13, 0.09, 0.03, 0.05), STRIP)


# ---------------------------------------------------------------- the graduation cap. Its top is a small circuit board.
def cord(points, r):
    """A round cord along points in space."""
    curve = bpy.data.curves.new("o", "CURVE")
    curve.dimensions, curve.bevel_depth, curve.bevel_resolution, curve.use_fill_caps = "3D", r, 1 if r > 0.01 else 0, True
    s = curve.splines.new("POLY")
    s.points.add(len(points) - 1)
    for p, q in zip(s.points, points):
        p.co = (*q, 1)
    obj = bpy.data.objects.new("o", curve)
    bpy.context.collection.objects.link(obj)
    bm = bmesh.new()
    bm.from_mesh(bpy.data.meshes.new_from_object(obj.evaluated_get(bpy.context.evaluated_depsgraph_get())))
    bpy.data.objects.remove(obj)
    return bm


def ribbon(points, width, z):
    """A flat trace that looks up."""
    bm = bmesh.new()
    pts, rows = [Vector((*p, 0)) for p in points], []
    for i, p in enumerate(pts):
        a = (p - pts[i - 1]).normalized() if i else (pts[1] - p).normalized()
        b = (pts[i + 1] - p).normalized() if i + 1 < len(pts) else a
        t = (a + b).normalized()
        n = Vector((-t.y, t.x, 0)) * (width / 2 / max(0.5, t.dot(a)))
        rows.append([bm.verts.new(p + n + Vector((0, 0, z))), bm.verts.new(p - n + Vector((0, 0, z)))])
    for a, b in zip(rows, rows[1:]):
        bm.faces.new((a[0], a[1], b[1], b[0]))
    return bm


square = lambda e: [(-e, -e), (e, -e), (e, e), (-e, e)]
E = 1.5  # half a side
tilt = Matrix.Rotation(math.radians(8), 4, "Y") @ Matrix.Rotation(math.radians(27), 4, "X") @ Matrix.Rotation(math.radians(38), 4, "Z")
hat = Part()
hat.add(prism(square(E), 0.15, 0.03, -0.075, [square(E - 0.1)[::-1]], 2), GOLD).add(box(2 * E - 0.18, 2 * E - 0.18, 0.09, 0.0, -0.045), GLOSS)
for turn in range(4):  # from the chip in the middle seven traces run to every side
    for i in range(-3, 4):
        x, to = i * 0.09, i * 0.37
        bend = 0.5 + (3 - abs(i)) * 0.09
        path = [(x, 0.42), (x, bend), (to, bend + abs(to - x)), (to, E - 0.16)]
        hat.add(ribbon(path, 0.03, 0.049), STRIP, (0, 0, 0), turn * math.pi / 2)
        hat.add(box(0.036, 0.14, 0.05, 0.0, 0.045), GOLD, Matrix.Rotation(turn * math.pi / 2, 4, "Z") @ Vector((x, 0.33, 0)), turn * math.pi / 2)
hat.add(box(0.66, 0.66, 0.13, 0.025, 0.06), EPOXY).add(lathe([(0.15, 0.19), (0.14, 0.23), (0.09, 0.26), (0, 0.27)], 20), GOLD)
hat.add(lathe([(1.04, -0.05), (1.06, -0.12), (1.0, -0.8), (0.94, -0.8), (0.94, -0.1)], 56), GLOSS)
hat.add(lathe([(1.004, -0.66), (1.026, -0.66), (1.018, -0.76), (0.996, -0.76)], 56), GOLD).add(lathe([(0.996, -0.8), (0.994, -0.835), (0.946, -0.835), (0.946, -0.8)], 56), STRIP)
hat.verts = [tilt @ v for v in hat.verts]
# The tassel: a cord of light from the button to the edge, and from there it hangs straight down.
on = [tilt @ Vector(v) for v in ((0.1, -0.04, 0.24), (0.42, -0.2, 0.2), (0.62, -0.32, 0.09), (E - 0.12, -0.78, 0.1), (E + 0.01, -0.84, 0.1), (E + 0.05, -0.86, 0.05))]
end = on[-1]
hat.add(cord([tuple(v) for v in on] + [(end.x, end.y, end.z - d) for d in (0.1, 0.4, 0.7)], 0.02), STRIP)
z = end.z - 0.7
hat.add(lathe([(0.03, 0.03), (0.085, 0.0), (0.105, -0.07), (0.085, -0.14), (0.07, -0.16), (0.1, -0.19), (0.1, -0.25), (0.06, -0.27)], 18), GOLD, (end.x, end.y, z))
for i in range(22):  # threads
    a, r = i * 2.4, 0.075 * math.sqrt((i + 0.5) / 22)
    foot = 0.62 + 0.1 * math.sin(i * 5.1)
    hat.add(cord([(end.x + r * math.cos(a) * k, end.y + r * math.sin(a) * k, z - h) for k, h in ((1, 0.25), (1.7, 0.4), (2.0, 0.25 + foot))], 0.007), STRIP)
parts["hat"] = hat

# Three steps, one for every year of the studies so far, with light between them.
p = Part()
for i in range(3):
    r = 1.85 - i * 0.36
    ring = [(r * math.cos(a), r * math.sin(a)) for a in np.linspace(math.pi / 8, math.tau + math.pi / 8, 8, False)]
    p.add(prism(ring, 0.05, 0.0, i * 0.24, segments=1, inset=0.07), STRIP).add(prism(ring, 0.19, 0.025, i * 0.24 + 0.05), GLOSS)
    line = lambda d: [(x * (1 - d / r), y * (1 - d / r)) for x, y in ring]
    p.add(prism(line(0.09), 0.03, 0.0, i * 0.24 + 0.22, [line(0.13)[::-1]]), GOLD)
parts["steps"] = p


# ---------------------------------------------------------------- the server hall
def front(w, d, h, b=0.0, z=0.0):
    """A box without its back and, if it is small, without its underside."""
    bm = box(w, d, h, b, z)
    bm.normal_update()
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.normal.y > 0.5 or (h < 0.05 and f.normal.z < -0.5)], context="FACES")
    return bm


def rack(seed):
    """Two units wide, front at y = -0.5, facing -y."""
    pick = np.random.default_rng(seed)
    p = Part()
    for s in (-1, 1):
        p.add(box(0.12, 1.1, 4.6, 0.02), GLOSS, (s * 0.94, 0.05, 0))
    p.add(box(2.0, 1.1, 0.2, 0.02, 4.4), GLOSS).add(box(2.0, 1.1, 0.24, 0.02), GLOSS).add(box(1.8, 0.1, 4.2, 0.0, 0.2), EPOXY, (0, 0.05, 0))
    z, u = 0.27, 0.18
    while z < 4.3:
        room = round((4.41 - z) / u)
        kind = pick.choice(["bays", "server", "switch", "fans", "blank"], p=[0.34, 0.3, 0.16, 0.12, 0.08])
        size = {"bays": 2, "server": 1, "switch": 1, "fans": 3, "blank": 1}[kind]
        if size > room:
            kind, size = "server", 1
        h = size * u - 0.02
        at = lambda x, up: (x, -0.36, z + up)
        p.add(front(1.72, 0.3, h, 0.012), EPOXY if kind != "server" else GLOSS, (0, -0.2, z))
        for s in (-1, 1):
            p.add(front(0.05, 0.05, h * 0.7, 0.0), STEEL, (s * 0.83, -0.375, z + h * 0.15))
        if kind == "bays":
            for r in range(3):
                for c in range(4):
                    x, up = (c - 1.5) * 0.395, 0.02 + r * 0.108
                    p.add(front(0.375, 0.05, 0.094, 0.01), GLOSS, at(x, up))
                    p.add(front(0.19, 0.03, 0.014, 0.0), STEEL, (x - 0.05, -0.392, z + up + 0.04))
                    p.add(front(0.03, 0.02, 0.018, 0.0), LIGHT, (x + 0.145, -0.386, z + up + 0.04))
        elif kind == "switch":
            for r in range(2):
                for c in range(14):
                    x, up = (c - 6.5) * 0.105 + 0.08, 0.018 + r * 0.068
                    p.add(front(0.075, 0.02, 0.034, 0.0), STEEL, (x, -0.352, z + up))
                    p.add(front(0.02, 0.012, 0.012, 0.0), LIGHT, (x, -0.354, z + up + 0.042))
        elif kind == "fans":
            for c in range(3):
                ring = lathe([(0.225, 0.0), (0.24, 0.03), (0.2, 0.03), (0.19, 0.0)], 20)
                p.add(stand(ring), GOLD, ((c - 1) * 0.54, -0.35, z + h / 2))
                p.add(stand(lathe([(0.07, 0.0), (0.06, 0.03), (0, 0.03)], 12)), STEEL, ((c - 1) * 0.54, -0.35, z + h / 2))
        else:
            for c in range(9 if kind == "server" else 0):
                p.add(front(0.09, 0.012, h * 0.5, 0.0), EPOXY, ((c - 4) * 0.115 - 0.12, -0.352, z + h * 0.25))
            for c in range(3 if kind == "server" else 1):
                p.add(front(0.03, 0.016, 0.03, 0.0), LIGHT, (0.55 + c * 0.075, -0.352, z + h / 2 - 0.015))
        z += size * u
    p.add(front(0.03, 0.03, 4.1, 0.0, 0.25), STRIP, (1.0, -0.5, 0))
    return p


parts["rackA"], parts["rackB"] = rack(4), rack(11)

# Four units of ceiling: beam, two lamps, a cable tray, pipes.
p = Part().add(box(9.2, 4.0, 0.2, 0.0, 5.75), EPOXY).add(box(9.2, 0.34, 0.5, 0.04, 5.3), GLOSS)
for s in (-1, 1):
    p.add(box(0.4, 3.5, 0.12, 0.02, 5.22), EPOXY, (s * 1.25, 0, 0)).add(box(0.14, 3.3, 0.03, 0.0, 5.2), STRIP, (s * 1.25, 0, 0))
    p.add(box(0.04, 4.0, 0.14, 0.0, 4.86), STEEL, (s * 0.46, 0, 0))
    for x, r in ((2.0, 0.16), (2.4, 0.11)):
        bm = bmesh.new()
        bmesh.ops.create_cone(bm, cap_ends=False, segments=14, radius1=r, radius2=r, depth=4.0, matrix=Matrix.Rotation(math.pi / 2, 4, "X"))
        p.add(bm, GOLD if r < 0.12 else STEEL, (s * x, 0, 5.05))
for i in range(10):
    p.add(box(0.9, 0.05, 0.03, 0.0, 4.88), STEEL, (0, (i - 4.5) * 0.4, 0))
for i in range(6):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=False, segments=8, radius1=0.05, radius2=0.05, depth=4.0, matrix=Matrix.Rotation(math.pi / 2, 4, "X"))
    p.add(bm, GOLD if i in (1, 4) else EPOXY, ((i - 2.5) * 0.13, 0, 4.96))
parts["bay"] = p

# ---------------------------------------------------------------- chips
parts["soic"] = leaded(3.1, 1.7, 0.46, 8, 0, 0.36)
parts["qfp"] = leaded(3.2, 3.2, 0.44, 12, 12, 0.235, 0.4, 0.1)
parts["bga"] = Part().add(box(3.0, 2.3, 0.1, 0.0, 0.05), GLOSS).add(box(2.96, 2.26, 0.3, 0.035, 0.15), EPOXY)

# ---------------------------------------------------------------- towers
def can(r, h):
    c = r * 0.45
    q = r * 1.06
    base = [(-q, -q), (q - c, -q), (q, -q + c), (q, q - c), (q - c, q), (-q, q)]
    p = Part().add(prism(base, 0.24, 0.03, 0.02), EPOXY)
    p.add(lathe([(r * 0.94, 0.26), (r, 0.36), (r, 0.5), (r * 0.955, 0.56), (r * 0.955, 0.6), (r, 0.66), (r, h - 0.1), (r * 0.97, h - 0.03), (r * 0.9, h), (0, h)], 44), ALU)
    # The printed sector, a hair above the lid.
    bm = bmesh.new()
    ring = [bm.verts.new((r * 0.86 * math.cos(a), r * 0.86 * math.sin(a), h + 0.004)) for a in np.linspace(-0.95, 0.95, 14)]
    bm.faces.new(ring)
    p.add(bm, EPOXY)
    return p


parts["canS"], parts["canM"], parts["canL"] = can(0.62, 1.5), can(0.95, 2.5), can(1.25, 3.7)

p = Part().add(box(5.0, 4.0, 0.34, 0.04, 0.1), ALU)
for x in np.linspace(-2.36, 2.36, 12):
    p.add(box(0.13, 3.9, 2.3, 0.03, 0.4), ALU, (x, 0, 0))
parts["sink"] = p

c = 0.42
oct_ = lambda s, c: [(-s + c, -s), (s - c, -s), (s, -s + c), (s, s - c), (s - c, s), (-s + c, s), (-s, s - c), (-s, -s + c)]
parts["coil"] = Part().add(prism(oct_(1.15, 0.34), 1.25, 0.07, 0.05, segments=2), CERAMIC).add(box(1.0, 2.42, 0.4, 0.02, 0.02), GOLD)

def stadium(w, r, n=12):
    return [((w / 2 - r) + r * math.cos(a), r * math.sin(a)) for a in np.linspace(-math.pi / 2, math.pi / 2, n)] + [(-(w / 2 - r) + r * math.cos(a), r * math.sin(a)) for a in np.linspace(math.pi / 2, 3 * math.pi / 2, n)]

parts["crystal"] = Part().add(prism(stadium(2.7, 0.6), 0.09, 0.02, 0.05), STEEL).add(prism(stadium(2.45, 0.49), 0.85, 0.12, 0.1, segments=3), STEEL)

pin = Part().add(prism(oct_(0.29, 0.09), 0.58, 0.015, 0.03), EPOXY)
bm = bmesh.new()
s = 0.075
loops = [[bm.verts.new((x * k, y * k, z)) for x, y in ((-s, -s), (s, -s), (s, s), (-s, s))] for k, z in ((1, 0.5), (1, 2.35), (0.45, 2.5))]
for a, b in zip(loops, loops[1:]):
    for i in range(4):
        bm.faces.new((a[i], a[(i + 1) % 4], b[(i + 1) % 4], b[i]))
bm.faces.new(loops[-1])
parts["pin"] = pin.add(bm, GOLD)

# A memory module in its slot.
p = Part().add(box(12.4, 0.72, 0.8, 0.05, 0.02), EPOXY)
for x in (-6.35, 6.35):
    p.add(box(0.5, 0.6, 1.7, 0.06, 0.02), EPOXY, (x, 0, 0))
p.add(box(11.9, 0.13, 3.3, 0.015, 0.6), GLOSS)
for side in (-1, 1):
    for i in range(8):
        x = (i - 3.5) * 1.42 + (0.24 if i > 3 else -0.24)
        p.add(box(1.16, 0.13, 1.5, 0.02, 1.65), EPOXY, (x, side * 0.13, 0))
    for i in range(46):
        x = (i - 22.5) * 0.25
        p.add(box(0.13, 0.012, 0.42, 0, 0.86), GOLD, (x, side * 0.07, 0))
parts["dimm"] = p

# ---------------------------------------------------------------- small parts
p = Part().add(box(0.3, 0.3, 0.27, 0.02, 0.02), CERAMIC)
for s in (-1, 1):
    p.add(box(0.13, 0.32, 0.29, 0.03, 0.01), STEEL, (s * 0.2, 0, 0))
parts["cap"] = p
p = Part().add(box(0.34, 0.28, 0.13, 0.0, 0.02), CERAMIC, top=EPOXY)
for s in (-1, 1):
    p.add(box(0.1, 0.29, 0.14, 0.015, 0.015), STEEL, (s * 0.21, 0, 0))
parts["res"] = p
p = Part().add(box(0.36, 0.24, 0.1, 0.01, 0.02), CERAMIC)
p.add(box(0.2, 0.2, 0.09, 0.03, 0.11), LIGHT)
for s in (-1, 1):
    p.add(box(0.09, 0.25, 0.11, 0.0, 0.015), GOLD, (s * 0.17, 0, 0))
parts["led"] = p


# ---------------------------------------------------------------- a display on its feet. The picture faces -y.
SW, SH = 8.0, 4.5
p = Part()
glass = box(SW + 0.36, 0.2, SH + 0.36, 0.05, 0.0)
p.add(glass, GLOSS)
bm = bmesh.new()
y = -0.103
bm.faces.new([bm.verts.new(v) for v in ((-SW / 2, y, 0.18), (SW / 2, y, 0.18), (SW / 2, y, SH + 0.18), (-SW / 2, y, SH + 0.18))])
p.add(bm, SCREEN)
p.add(box(SW - 1.2, 0.12, SH - 0.8, 0.02, 0.5), EPOXY, (0, 0.16, 0))
parts["display"] = p
p = Part().add(box(5.0, 1.0, 0.7, 0.05, 0.0), EPOXY).add(box(5.3, 0.5, 0.35, 0.03, 0.0), GOLD, (0, 0.0, 0))
parts["socket"] = p

# ---------------------------------------------------------------- screw in a gold ring
p = Part().add(lathe([(1.55, 0.0), (1.5, 0.03), (0.6, 0.03)], 48), GOLD)
p.add(lathe([(1.02, 0.03), (1.05, 0.08), (1.05, 0.2), (0.98, 0.3), (0.8, 0.38), (0.5, 0.42), (0.42, 0.42), (0.36, 0.24), (0, 0.22)], 48), STEEL)
parts["screw"] = p


# ---------------------------------------------------------------- normals, occlusion, export
def rays(n):
    i = np.arange(n) + 0.5
    r, a = np.sqrt(i / n), i * math.pi * (3 - math.sqrt(5))
    return np.stack([r * np.cos(a), r * np.sin(a), np.sqrt(1 - i / n)], 1)


RAYS = rays(56)


def finish(name, part):
    v = np.array([tuple(p) for p in part.verts], np.float64)
    fn, area, around = [], [], defaultdict(list)
    for i, f in enumerate(part.faces):
        pts = v[f]
        n = np.cross(pts, np.roll(pts, -1, 0)).sum(0)
        size = np.linalg.norm(n) or 1e-9
        fn.append(n / size)
        area.append(size / 2)
        for k in f:
            around[tuple(np.round(v[k], 4))].append(i)
    fn, area = np.array(fn), np.array(area)
    plane = defaultdict(float)
    where = [(*np.round(n, 2), round(float(n @ v[f[0]]), 2)) for n, f in zip(fn, part.faces)]
    for key, a in zip(where, area):
        plane[key] += a
    weight = np.array([plane[key] for key in where])
    out, index, seen = [], [], {}
    for i, f in enumerate(part.faces):
        if area[i] < 1e-8:
            continue
        ids = []
        for k in f:
            near = [j for j in around[tuple(np.round(v[k], 4))] if fn[j] @ fn[i] > 0.62]
            once = {where[j]: j for j in near}.values()
            n = sum(fn[j] * weight[j] for j in once)
            n /= np.linalg.norm(n) or 1
            key = (*np.round(v[k], 4), *np.round(n, 2), part.mats[i])
            if key not in seen:
                seen[key] = len(out)
                out.append((*v[k], *n, part.mats[i], *fn[i], *v[f].mean(0)))
            ids.append(seen[key])
        if len(f) > 4:
            from mathutils.geometry import tessellate_polygon
            for t in tessellate_polygon([[Vector(v[k]) for k in f]]):
                tri = [ids[q] for q in t]
                a, b, c = (np.array(out[q][:3]) for q in tri)
                index.append(tri if np.cross(b - a, c - a) @ fn[i] > 0 else tri[::-1])
        else:
            index += [[ids[0], ids[q], ids[q + 1]] for q in range(1, len(f) - 1)]
    out = np.array(out)
    tree = BVHTree.FromPolygons([Vector(p) for p in v], part.faces)
    ao = []
    reach = 6.0
    for row in out:
        n = Vector(row[7:10])
        t = n.orthogonal().normalized()
        b = n.cross(t)
        o = Vector(row[:3]) + n * 0.006
        # A small step towards the middle of its face, so that a neighbour right at the edge does not block the rays.
        c = Vector(row[10:13]) - o
        o += c.normalized() * min(0.01, c.length / 2)
        hit = 0.0
        for x, y, z in RAYS:
            d = t * x + b * y + n * z
            h = tree.ray_cast(o, d, reach)
            if h[0] is not None:
                hit += 1
            elif d.z < 0:
                hit += 0.75
        ao.append(1 - hit / len(RAYS))
    parts_out[name + ".pos"] = out[:, :3].astype(np.float32)
    parts_out[name + ".nrm"] = out[:, 3:6].astype(np.float32)
    parts_out[name + ".mat"] = out[:, 6].astype(np.uint8)
    parts_out[name + ".ao"] = np.array(ao, np.float32)
    parts_out[name + ".idx"] = np.array(index, np.uint32)
    print(f"PART {name:9} verts {len(out):6} tris {len(index):6} ao {min(ao):.2f}-{max(ao):.2f} size {np.ptp(v, 0).round(2)}")


parts_out = {}
for name, part in parts.items():
    finish(name, part)
np.savez(OUT + "/parts.npz", **parts_out)
print("TOTAL tris", sum(len(a) for k, a in parts_out.items() if k.endswith(".idx")))
