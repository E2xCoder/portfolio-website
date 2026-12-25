"""Takes the name out of a font. Run: python scripts/board/name.py <font file> <width> <weight>

Writes name.json, which parts.py and layout.py build with: the outline of every letter around its own middle, and where
the letters of both words stand. One unit is the height of a capital, and `high` is that height on the board. Reading woff2 needs the brotli package.
"""
import json
import math
import os
import sys

from fontTools.pens.recordingPen import DecomposingRecordingPen
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

WORDS = ("Emre", "Eren")
HIGH = 3.3  # height of a capital on the board
TRACK = 0.02  # extra room between letters
FINE = 0.0012  # how far a straight piece may be away from the real curve

font = TTFont(sys.argv[1])
if "fvar" in font:
    want = {"wdth": float(sys.argv[2]), "wght": float(sys.argv[3])}
    font = instancer.instantiateVariableFont(font, {a.axisTag: want.get(a.axisTag, a.defaultValue) for a in font["fvar"].axes})
glyphs, cmap = font.getGlyphSet(), font.getBestCmap()


def contours(ch):
    pen = DecomposingRecordingPen(glyphs)
    glyphs[cmap[ord(ch)]].draw(pen)
    out = []
    for op, args in pen.value:
        if op == "moveTo":
            out.append([args[0]])
        elif op == "lineTo":
            out[-1].append(args[0])
        elif op in ("qCurveTo", "curveTo"):
            loop = out[-1]
            if op == "qCurveTo":  # points between two control points are implied
                off, end = args[:-1], args[-1]
                on = [((a[0] + b[0]) / 2, (a[1] + b[1]) / 2) for a, b in zip(off, off[1:])] + [end]
                pieces = [(c, e) for c, e in zip(off, on)]
            else:
                pieces = [args]
            for piece in pieces:
                p = [loop[-1], *piece]
                bend = max(math.dist(p[i], [(p[i - 1][k] + p[i + 1][k]) / 2 for k in (0, 1)]) for i in range(1, len(p) - 1))
                n = max(2, math.ceil(math.sqrt(bend / (cap * FINE) / 2)))
                for s in range(1, n + 1):
                    q = p
                    while len(q) > 1:
                        q = [tuple(a[k] + (b[k] - a[k]) * s / n for k in (0, 1)) for a, b in zip(q, q[1:])]
                    loop.append(q[0])
    return out


def union(loops):
    """Font outlines cross themselves. This keeps only the edge between ink and paper: outlines run left around, holes right around."""
    segs = []
    for loop in loops:
        pts = [p for i, p in enumerate(loop) if math.dist(p, loop[i - 1]) > 1e-3]
        segs += [(a, b) for a, b in zip(pts, pts[1:] + pts[:1])]
    cuts = [{0.0, 1.0} for _ in segs]
    for i, (a, b) in enumerate(segs):
        for j in range(i + 1, len(segs)):
            c, d = segs[j]
            r, s, w = (b[0] - a[0], b[1] - a[1]), (d[0] - c[0], d[1] - c[1]), (c[0] - a[0], c[1] - a[1])
            det = r[0] * s[1] - r[1] * s[0]
            if abs(det) < 1e-9:
                continue
            t, u = (w[0] * s[1] - w[1] * s[0]) / det, (w[0] * r[1] - w[1] * r[0]) / det
            if -1e-9 <= t <= 1 + 1e-9 and -1e-9 <= u <= 1 + 1e-9:
                cuts[i].add(min(max(t, 0.0), 1.0))
                cuts[j].add(min(max(u, 0.0), 1.0))

    def wind(x, y):
        n = 0
        for (ax, ay), (bx, by) in segs:
            if (ay <= y) != (by <= y) and ax + (y - ay) / (by - ay) * (bx - ax) > x:
                n += 1 if by > ay else -1
        return n

    after = {}
    key = lambda p: (round(p[0], 2), round(p[1], 2))
    for (a, b), at in zip(segs, cuts):
        at = sorted(at)
        pts = [(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t) for t in at]
        for p, q in zip(pts, pts[1:]):
            size = math.dist(p, q)
            if size < 0.02:
                continue
            mx, my, nx, ny = (p[0] + q[0]) / 2, (p[1] + q[1]) / 2, -(q[1] - p[1]) / size * 0.05, (q[0] - p[0]) / size * 0.05
            left, right = wind(mx + nx, my + ny) != 0, wind(mx - nx, my - ny) != 0
            if left != right:
                p, q = (p, q) if left else (q, p)
                after.setdefault(key(p), []).append(q)
    out = []
    while after:
        start = here = next(iter(after))
        loop = []
        while True:
            nexts = after.get(here)
            if not nexts:
                sys.exit(f"open outline at {here}")
            q = nexts.pop()
            if not nexts:
                del after[here]
            loop.append(q)
            here = key(q)
            if here == start:
                break
        # Points on a straight line are not needed.
        keep = [p for i, p in enumerate(loop) if abs((p[0] - loop[i - 1][0]) * (loop[(i + 1) % len(loop)][1] - p[1]) - (p[1] - loop[i - 1][1]) * (loop[(i + 1) % len(loop)][0] - p[0])) > 0.5]
        out.append(keep)
    area = lambda l: sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(l, l[1:] + l[:1])) / 2
    return sorted(out, key=area, reverse=True)


cap = 1.0
cap = max(y for loop in contours("E") for _, y in loop)
letters, words = {}, []
for word in WORDS:
    x, row = 0.0, []
    for ch in word:
        if ch not in letters:
            loops = union(contours(ch))
            left, right = min(p[0] for p in loops[0]), max(p[0] for p in loops[0])
            middle = (left + right) / 2
            letters[ch] = {"middle": middle / cap, "wide": round((right - left) / cap, 4), "loops": [[[round((p[0] - middle) / cap, 4), round(p[1] / cap, 4)] for p in loop] for loop in loops]}
        row.append([ch, x + letters[ch]["middle"]])
        x += font["hmtx"][cmap[ord(ch)]][0] / cap + TRACK
    words.append(row)
# Both words start at the same line, and the wider one stands in the middle.
edges = [(row[0][1] - letters[row[0][0]]["wide"] / 2, row[-1][1] + letters[row[-1][0]]["wide"] / 2) for row in words]
wide = max(right - left for left, right in edges)
words = [[[ch, round(x - left - wide / 2, 4)] for ch, x in row] for row, (left, _) in zip(words, edges)]
for l in letters.values():
    del l["middle"]
out = os.path.join(os.path.dirname(os.path.abspath(__file__)), "name.json")
json.dump({"high": HIGH, "letters": letters, "words": words}, open(out, "w"), separators=(",", ":"))
print({ch: [len(p) for p in l["loops"]] for ch, l in letters.items()}, "width", round(wide, 2), words, os.path.getsize(out), "bytes")
