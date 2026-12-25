"""Plans the board: where parts stand and how traces run. Run: python scripts/board/layout.py <work folder>

Plan coordinates are x (right) and n (north). The camera flies north.
"""
import json
import math
import os
import sys

import numpy as np
from numba import njit

OUT = sys.argv[1]
rng = np.random.default_rng(7)
X0, X1, N0, N1 = -27.0, 27.0, -28.0, 206.0
G = 0.1  # occupancy cell
occ = np.zeros((int((N1 - N0) / G), int((X1 - X0) / G)), np.uint8)

parts = []  # part, x, n, turn, scale, lift
lines = []  # kind (0 quiet, 1 avenue), gold, width, points, lane, distance of the first point past the check point
vias = []  # x, n, radius, kind (0 ring, 1 dot, 2 pad, 3 ring under the black coat)


def block(x, n, w, d, margin=0.3):
    a, b = int((n - d / 2 - margin - N0) / G), int((n + d / 2 + margin - N0) / G)
    c, e = int((x - w / 2 - margin - X0) / G), int((x + w / 2 + margin - X0) / G)
    occ[max(a, 0) : b, max(c, 0) : e] = 1


SIZE = {"soic": (3.1, 2.6), "qfp": (4, 4), "bga": (3, 2.3), "cube": (1.7, 1.7), "soc": (11, 11), "canS": (1.3, 1.3), "canM": (2, 2), "canL": (2.7, 2.7), "sink": (5, 4), "coil": (2.3, 2.4), "crystal": (2.7, 1.2), "pin": (0.58, 0.58), "dimm": (13.2, 0.8), "cap": (0.53, 0.32), "res": (0.52, 0.29), "led": (0.43, 0.25), "gate": (1, 1.5), "display": (8.4, 0.8), "socket": (5.3, 1), "screw": (3.1, 3.1), "rib": (12.6, 1), "steps": (3.8, 3.8), "card": (4.4, 0.8), "bar": (12, 0.2), "well": (8.6, 8.6)}


def put(part, x, n, turn=0.0, scale=1.0, lift=0.0, margin=0.3, solid=True):
    parts.append([part, round(x, 3), round(n, 3), round(turn, 4), scale, lift])
    if solid:
        w, d = SIZE[part]
        c, s = abs(math.cos(turn)), abs(math.sin(turn))
        block(x, n, (w * c + d * s) * scale, (w * s + d * c) * scale, margin)


def small(x, n, cols, rows, part="cap", dx=0.75, dn=0.5, turn=0.0):
    """A tidy field of tiny parts."""
    for r in range(rows):
        for c in range(cols):
            put(part, x + (c - (cols - 1) / 2) * dx, n + (r - (rows - 1) / 2) * dn, turn, margin=0.12)


def pins(x, n, cols, rows):
    for r in range(rows):
        for c in range(cols):
            put("pin", x + (c - (cols - 1) / 2) * 0.58, n + (r - (rows - 1) / 2) * 0.58, margin=0.1)


q = math.pi / 2

# ---------------------------------------------------------------- the name: two rows of upright letters
NAME = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "name.json")))
letters = [["letter" + ch, round(x * NAME["high"], 3), 0.1 + row * (NAME["high"] + 0.4), 1] for row, word in enumerate(NAME["words"][::-1]) for ch, x in word]
parts += [[part, x, 0, 0, scale, lift] for part, x, lift, scale in letters]

# ---------------------------------------------------------------- the street up to the name, and the first towers behind it
put("coil", -8.4, -8.2, 0, 1.9); put("canM", 8.7, -7.4, 0, 1.25); put("canL", 11.9, -5.2, 0, 1.2); put("canL", -12.0, -4.6, 0, 1.3)
put("sink", -14.6, -11.0, q, 1.2); put("sink", 14.8, -11.6, q); put("qfp", 9.4, -13.2, 0, 1.3); put("qfp", -9.6, -14.0, 0, 1.2)
put("crystal", -5.4, -11.2, q, 1.2); put("crystal", 5.5, -12.4, q); put("coil", 6.3, -16.6); put("canS", -6.0, -17.6, 0, 1.2)
pins(-10.8, -18.6, 9, 2); pins(11.0, -17.6, 9, 2); put("dimm", 16.4, -20.4); put("dimm", -16.6, -21.6)
small(-5.0, -5.0, 2, 6); small(5.0, -5.4, 2, 6); small(-4.6, -20.4, 2, 5, "res"); small(4.7, -21.0, 2, 5, "res")
put("canL", -11.2, 4.8, 0, 1.9); put("canL", 11.6, 5.2, 0, 1.7); put("canM", -7.2, 8.2, 0, 1.5); put("canM", 7.0, 8.8, 0, 1.6)
put("sink", -17.6, 5.4, q, 1.7); put("sink", 18.4, 6.4, q, 1.8); put("coil", -5.4, 5.0, 0, 1.2); put("coil", 5.5, 5.2, 0, 1.2)
put("canL", -23.4, 1.0, 0, 1.6); put("canL", 23.6, 0.4, 0, 1.8); put("canM", 21.6, -5.0, 0, 1.6); put("canM", -21.4, -5.4, 0, 1.5)
put("canL", -11.6, 11.0, 0, 1.4); put("canL", 11.8, 11.4, 0, 1.6)
for x, n in ((-4.4, 2.6), (4.4, 2.6), (-4.4, 10.6), (4.4, 10.6), (-3.6, -14.0), (3.6, -14.0)):
    put("led", x, n, q)

# ---------------------------------------------------------------- the hall of arches, with the graduation cap over its three steps
RIBS = [12.6, 2.15, 11]
for i in range(RIBS[2]):
    for s in (-1, 1):
        block(s * 4.7, RIBS[0] + i * RIBS[1], 1.8, 0.7, 0.1)
    put("rib", 0, RIBS[0] + i * RIBS[1], solid=False)
HAT = [2.35, 24.4, 2.4]  # x, n, height
put("steps", *HAT[:2], solid=False)
parts.append(["hat", HAT[0], HAT[1], 0, 1, HAT[2]])
for i in range(6):
    n = 14.6 + i * 3.4
    for s in (-1, 1):
        tall = (i + s) % 2 == 0
        put("canM", s * 8.9, n, 0, 1.35, margin=0.1); put("canL" if tall else "canM", s * 13.6, n + 0.6, 0, 1.25 if tall else 1.4, margin=0.1); put("coil", s * 18.6, n, 0, 1.2, margin=0.1)

# ---------------------------------------------------------------- the shield: a dome of light over the way down
GATE = 50.0
DOME = [0.0, 63.0, 13.0]
put("sink", -10.4, 40.6, q, 1.3); put("sink", 11.4, 40.0, q, 1.4); put("canL", -14.8, 44.0, 0, 1.5); put("canL", 15.6, 44.6, 0, 1.7)
put("canM", -10.6, 45.4, 0, 1.2); put("canM", 11.2, 45.8, 0, 1.3); put("coil", -18.4, 40.0, 0, 1.5); put("coil", 19.0, 40.6, 0, 1.4)
put("qfp", -13.2, 49.4); put("qfp", 13.4, 49.4); small(-16.6, 50, 3, 6); small(16.8, 50, 3, 6); put("canL", -20.6, 50, 0, 1.4); put("canL", 20.8, 50.4, 0, 1.5)

# ---------------------------------------------------------------- behind it: the hole the camera dives into, and the skyline
HOLES = [[0.0, 63.0], [0.0, 80.0]]
for x, n in HOLES:
    put("well", x, n, solid=False)
    r = int(4.45 / G)
    i, j = int((n - N0) / G), int((x - X0) / G)
    yy, xx = np.ogrid[-r : r + 1, -r : r + 1]
    occ[i - r : i + r + 1, j - r : j + r + 1] |= (yy**2 + xx**2 <= r * r).astype(np.uint8)
for x, n, part, k, t in (
    (-7.9, 58.6, "canM", 1.7, 0), (8.1, 58.2, "canL", 1.4, 0), (-18.6, 56.4, "sink", 1.9, q), (18.8, 57.6, "sink", 2.0, q), (-8.4, 64.4, "canL", 1.5, 0), (8.6, 64.2, "canM", 1.9, 0),
    (-17.4, 65.6, "canL", 2.0, 0), (18.2, 66.4, "canL", 2.6, 0), (-22.4, 60.4, "canL", 2.2, 0), (23.0, 62.0, "canL", 1.8, 0), (-21.6, 68.4, "sink", 1.8, q),
    (0.0, 69.4, "dimm", 1.0, 0), (0.0, 71.2, "dimm", 1.0, 0), (-14.4, 77.2, "canL", 2.7, 0), (15.6, 77.4, "canL", 2.1, 0), (22.6, 70.4, "canM", 2.4, 0), (-22.6, 76.0, "canM", 2.0, 0),
):
    put(part, x, n, t, k, margin=0.2)
put("canM", -8.6, 84.0); put("canM", 8.8, 84.4); put("bga", -12.6, 80.6); put("qfp", 13.4, 81.0); put("sink", -14.6, 88.6, q); put("sink", 14.8, 88.0, q); put("coil", -9.6, 90.8); put("coil", 9.4, 91.2)
small(-7.4, 86.6, 1, 8); small(7.4, 86.6, 1, 8)

# ---------------------------------------------------------------- three displays
SHOW = [(5.2, 102.0, -0.32), (-5.2, 117.0, 0.32), (5.2, 132.0, -0.32)]
for x, n, turn in SHOW:
    s = 1 if x > 0 else -1
    put("socket", x, n + 0.55, turn, 1.15, margin=0.5)
    parts.append(["display", x, n, turn, 1, 0.55])
    put("qfp", x + s * 8.2, n + 2.6); put("canM", x + s * 7.0, n - 2.4); put("canM", x + s * 9.4, n - 2.4); put("canS", x + s * 11.4, n - 2.0)
    put("bga", x - s * 12.2, n + 3.4); put("soic", x - s * 15.4, n - 1.0, q); put("coil", x - s * 12.0, n - 3.4); small(x, n + 3.1, 9, 2)
    put("sink", x + s * 13.4, n + 3.0, q); put("led", x - s * 5.4, n - 1.2, q)

# ---------------------------------------------------------------- skills stand here; the page places those chips itself
SKILL = 152.0
small(-13.4, SKILL - 4, 3, 5); small(13.4, SKILL + 3, 3, 5); put("canM", 15.6, SKILL - 5); put("canM", -15.8, SKILL + 5); put("qfp", 16.4, SKILL + 9); put("qfp", -16.4, SKILL - 9)

# ---------------------------------------------------------------- a street between memory modules, with the four certificates
CARDS = [[2.7, 170.0 + i * 4.3, -0.8] for i in range(4)]
for x, n, turn in CARDS:
    put("card", x, n, turn, solid=False)
for i in range(6):  # more bars lie across the street, on top of the modules
    put("bar", 0, 164.15 + i * 4.3, lift=4.04, solid=False)
for s in (-1, 1):
    for i in range(2):
        for j in range(3):
            put("dimm", s * (5.6 + j * 1.6), 170.6 + i * 13.4, q, margin=0.1)
            put("bar", s * (5.6 + j * 1.6), 170.6 + i * 13.4, q, lift=3.9, solid=False)
    for i, (part, k) in enumerate((("canL", 1.7), ("sink", 1.5), ("canL", 1.4), ("canM", 2.0), ("sink", 1.6), ("canL", 1.8))):
        put(part, s * (14.2 + i % 2 * 5.4), 165.0 + i * 4.6 + s, q if part == "sink" else 0, k)
    put("canM", s * 7.4, 194.6, 0, 1.2); put("coil", s * 11.0, 195.6, 0, 1.3); put("canS", s * 9.4, 193.0); put("qfp", s * 15.0, 195.0); small(s * 19.0, 195.0, 3, 6)

# ---------------------------------------------------------------- the edge of the board
EDGE = 203.0
for i in range(44):
    if i in (13, 14):
        continue
    vias.append([(i - 21.5) * 0.62, EDGE - 1.5, 0.21, 2])
block(0, EDGE - 1.4, 28, 3.6, 0)
block(0, (EDGE + 0.2 + N1) / 2, X1 - X0, N1 - EDGE - 0.2, 0)

# ================================================================ traces


def lane(points, width=0.12, gold=1, kind=1, start=True, end=True, track=0, run=0.0):
    pts = [[round(float(a), 3), round(float(b), 3)] for a, b in points]
    pts = [p for i, p in enumerate(pts) if i == 0 or math.dist(p, pts[i - 1]) > 0.02]
    lines.append([kind, gold, width, pts, track, run])
    ring = 0 if gold else 3
    if start:
        vias.append([*pts[0], width * 0.95, ring])
    if end:
        vias.append([*pts[-1], width * 0.95, ring])
    stamp(np.array(pts), 0.2)
    return run + sum(math.dist(a, b) for a, b in zip(pts, pts[1:]))


def stamp(pts, r):
    for a, b in zip(pts, pts[1:]):
        for t in np.linspace(0, 1, int(math.dist(a, b) / 0.05) + 2):
            x, n = a + (b - a) * t
            i, j = int((n - N0) / G), int((x - X0) / G)
            k = int(r / G + 0.5)
            occ[max(i - k, 0) : i + k + 1, max(j - k, 0) : j + k + 1] = 1


def shift(x0, n0, x1, n1, turn):
    """North, one 45 degree move to the side, north again."""
    return [(x0, n0), (x0, turn), (x1, turn + abs(x1 - x0)), (x1, n1)]


rim = lambda x: math.sqrt(4.3**2 - x * x)
for i in range(12):
    k = i - 5.5
    out = 5.5 - abs(k)
    # Light runs on from piece to piece: every piece starts at the distance where the last one ended. At the dome it is 0.
    path = shift(k * 0.42, N0 + 0.6, k * 1.25, GATE - 1.0, 35.2 + out * 0.62)
    before = DOME[1] - math.sqrt(DOME[2] ** 2 - (k * 1.25) ** 2) - (GATE - 1.0)
    lane(path, end=False, start=False, track=i, run=-before - sum(math.dist(a, b) for a, b in zip(path, path[1:])))
    done = lane([(k * 1.25, GATE - 1.0), (k * 1.25, GATE + 1.0)], start=False, end=False, track=i, run=-before)
    x = k * 0.72
    done = lane(shift(k * 1.25, GATE + 1.0, x, HOLES[0][1] - rim(x), GATE + 2.0 + abs(k) * 0.1), start=False, end=False, track=i, run=done)
    # Up again through the second hole, past the displays, to the edge.
    a, b, c, d = k * 0.4, k * 0.4 - 4.6, k * 0.4 + 4.6, k * 0.4 - 4.6
    m = k * 0.166
    n = SHOW[0][1] - 8
    done = lane(shift(x, HOLES[1][1] + rim(x), a, n, HOLES[1][1] + rim(x) + 0.1), start=False, end=False, track=i, run=done + 60)
    done = lane([(a, n), (a, n + 1.6 - m), (b, n + 6.2 - m), (b, n + 12.4 + m), (c, n + 21.6 + m), (c, n + 27.4 - m), (d, n + 36.6 - m), (d, n + 42.6 + m), (a, n + 47.2 + m), (a, SKILL - 9.5)], start=False, end=False, track=i, run=done)
    lane([(a, SKILL - 9.5), (a, SKILL + 7 + out * 0.34), (k * 0.8, SKILL + 7 + out * 0.34 + abs(k * 0.4)), (k * 0.8, 191 + out * 0.34), (k * 1.24, 191 + out * 0.34 + abs(k * 0.44)), (k * 1.24, EDGE - 2.7)], start=False, end=False, track=i, run=done)


@njit
def free(occ, x, n, x0, n0, g):
    i, j = int((n - n0) / g), int((x - x0) / g)
    return 0 <= i < occ.shape[0] and 0 <= j < occ.shape[1] and occ[i, j] == 0


@njit
def walk(occ, x, n, head, half, reach, turn_rate, seed, x0, n0, g):
    """Grow a bundle until it runs into something. Returns its centre line."""
    np.random.seed(seed)
    out = [(x, n)]
    run = 0.0
    total = 0.0
    step = 0.1
    while total < reach:
        dx, dn = math.sin(head * math.pi / 4), math.cos(head * math.pi / 4)
        ok = True
        k = -half
        while k <= half + 1e-6 and ok:
            ok = free(occ, x + dx * step * 2 + dn * k, n + dn * step * 2 - dx * k, x0, n0, g)
            k += 0.1
        if ok and not (run > 1.4 + half and np.random.random() < turn_rate * step):
            x += dx * step
            n += dn * step
            run += step
            total += step
            continue
        if run < half * 0.9 + 0.3:
            break
        out.append((x, n))
        first = 1 if np.random.random() < 0.5 else -1
        turned = False
        for s in (first, -first):
            h = (head + s) % 8
            ex, en = math.sin(h * math.pi / 4), math.cos(h * math.pi / 4)
            clear = True
            t = 0.0
            while t < half + 1.0 and clear:
                k = -half
                while k <= half + 1e-6 and clear:
                    clear = free(occ, x + ex * t + en * k, n + en * t - ex * k, x0, n0, g)
                    k += 0.1
                t += 0.1
            if clear:
                head, run, turned = h, 0.0, True
                break
        if not turned:
            return out
    out.append((x, n))
    return out


def offset(path, d):
    """A parallel line at distance d, with mitred corners."""
    p = np.array(path)
    t = np.diff(p, axis=0)
    t /= np.linalg.norm(t, axis=1)[:, None]
    nrm = np.stack([t[:, 1], -t[:, 0]], 1)
    out = [p[0] + nrm[0] * d]
    for i in range(1, len(p) - 1):
        m = nrm[i - 1] + nrm[i]
        out.append(p[i] + m * d / max(0.3, (m @ nrm[i])))
    out.append(p[-1] + nrm[-1] * d)
    return np.array(out)


def clear(pts):
    for a, b in zip(pts, pts[1:]):
        m = int(math.dist(a, b) / 0.09) + 2
        for t in np.linspace(0, 1, m):
            x, n = a + (b - a) * t
            if not free(occ, x, n, X0, N0, G):
                return False
    return True


def grow(count, tries, sizes, gap, width, reach, turn):
    made = 0
    for _ in range(tries):
        x, n = rng.uniform(X0 + 1, X1 - 1), rng.uniform(N0 + 1, N1 - 4)
        if not free(occ, x, n, X0, N0, G):
            continue
        m = int(rng.choice(sizes))
        head = int(rng.choice([0, 4, 2, 6, 1, 3, 5, 7], p=[0.3, 0.2, 0.13, 0.13, 0.06, 0.06, 0.06, 0.06]))
        path = walk(occ, x, n, head, (m - 1) / 2 * gap + 0.12, rng.uniform(*reach), turn, int(rng.integers(1 << 30)), X0, N0, G)
        path = [p for i, p in enumerate(path) if i == 0 or math.dist(p, path[i - 1]) > 0.3]
        if len(path) < 2 or sum(math.dist(a, b) for a, b in zip(path, path[1:])) < 1.2 + m * 0.12:
            continue
        group = [offset(path, (i - (m - 1) / 2) * gap) for i in range(m)]
        # Staggered ends, as on a real board.
        for i, g in enumerate(group):
            for e, f in ((0, 1), (-1, -2)):
                v = g[f] - g[e]
                size = np.linalg.norm(v)
                g[e] += v / size * min(size * 0.6, (i % 3) * 0.24)
        if not all(clear(g) for g in group):
            continue
        # Quiet in front of the name, richer in the city.
        here = path[0][1]
        gold = int(rng.random() < (0.25 if here < 2 else 0.62))
        for g in group:
            lane(g, width, gold, 0)
        made += 1
        if made == count:
            break
    return made


print("bundles", grow(300, 35000, [8, 10, 12, 16], 0.24, 0.1, (10, 34), 0.12))
print("bundles", grow(1050, 70000, [4, 5, 6, 8], 0.24, 0.1, (5, 20), 0.16))
print("pairs", grow(2570, 105000, [2, 3], 0.24, 0.09, (2.5, 12), 0.2))
print("singles", grow(4200, 140000, [1], 0.24, 0.09, (1.6, 7), 0.25))

# Leftover room gets dots, as on a real board.
for n in np.arange(N0 + 0.5, N1 - 4, 0.42):
    for x in np.arange(X0 + 0.5, X1 - 0.5, 0.42):
        i, j = int((n - N0) / G), int((x - X0) / G)
        if not occ[i - 1 : i + 3, j - 1 : j + 3].any():
            vias.append([round(float(x), 2), round(float(n), 2), 0.07, 1])

json.dump({"parts": parts, "lines": lines, "vias": vias, "world": [X0, X1, N0, N1], "letters": letters, "ribs": RIBS, "hat": HAT, "cards": CARDS, "dome": DOME, "holes": HOLES, "show": SHOW, "skill": SKILL, "edge": EDGE}, open(OUT + "/layout.json", "w"))
seg = sum(len(l[3]) - 1 for l in lines)
print("parts", len(parts), "lines", len(lines), "segments", seg, "vias", len(vias), "filled %.0f%%" % (occ.mean() * 100))
