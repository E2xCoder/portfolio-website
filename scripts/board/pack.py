"""Packs parts, plan and light into public/board. Run: python scripts/board/pack.py <work folder>"""
import gzip
import json
import math
import os
import sys

import numpy as np
from PIL import Image

SRC, OUT = sys.argv[1], "public/board"
os.makedirs(OUT, exist_ok=True)
L, P = json.load(open(SRC + "/layout.json")), np.load(SRC + "/parts.npz")
X0, X1, N0, N1 = L["world"]
CHUNK = 24
MID = 72  # north offset, keeps 16-bit coordinates small
blob, head = bytearray(), {"world": L["world"], "chunk": CHUNK, "parts": {}, "groups": [], "lines": [], "vias": [], "plan": {k: L[k] for k in ("letters", "ribs", "hat", "cards", "dome", "holes", "show", "skill", "edge")}}


def whole(rows):
    a = np.round(np.array(rows))
    assert np.abs(a).max() < 32768, "a number does not fit into 16 bits"
    return a.astype(np.int16)


def store(a):
    while len(blob) % 4:
        blob.append(0)
    at = len(blob)
    blob.extend(a.tobytes())
    return [at, int(a.size)]


chunk = lambda n: int((n - N0) // CHUNK)
rng = np.random.default_rng(3)

for name in dict.fromkeys(k.split(".")[0] for k in P.files):
    pos, nrm = P[name + ".pos"], P[name + ".nrm"]
    # Blender (x, y, z) becomes three.js (x, z, -y).
    turn = lambda a: np.stack([a[:, 0], a[:, 2], -a[:, 1]], 1)
    v = np.concatenate([np.round(turn(pos) * 2000), P[name + ".mat"][:, None]], 1).astype(np.int16)
    n = np.concatenate([turn(nrm), P[name + ".ao"][:, None]], 1)
    head["parts"][name] = {"pos": store(v), "nrm": store(np.round(n * 127).astype(np.int8)), "idx": store(P[name + ".idx"].astype(np.uint16).ravel()), "size": round(float(np.linalg.norm(pos, axis=1).max()), 2)}

groups = {}
for part, x, n, t, s, lift in L["parts"]:
    if part.startswith("letter") or part == "hat":
        continue  # these move, so the page places them
    groups.setdefault((part, chunk(n)), []).append([x, lift, -n, t, s, rng.random()])
for (part, c), rows in sorted(groups.items()):
    head["groups"].append([part, c, *store(np.array(rows, np.float32))])

chunks = {}
for kind, gold, width, pts, track, run in sorted(L["lines"], key=lambda l: -l[0]):  # the avenue first: only that part glows
    p = np.array(pts)
    d = np.diff(p, axis=0)
    size = np.linalg.norm(d, axis=1)
    ang = np.arctan2(d[:, 0], d[:, 1])
    bend = (np.diff(ang) + math.pi) % math.tau - math.pi
    miter = np.concatenate([[0], np.tan(np.clip(bend, -2, 2) / 2), [0]])
    total, s = size.sum(), run
    seed = round((track * 5 + 3) / 64 * 32767) if kind else rng.integers(32767)
    for i in range(len(d)):
        chunks.setdefault(chunk((p[i, 1] + p[i + 1, 1]) / 2), []).append(
            [p[i, 0] * 200, (p[i, 1] - MID) * 200, p[i + 1, 0] * 200, (p[i + 1, 1] - MID) * 200, miter[i] * 16000, miter[i + 1] * 16000, width * 10000, s * 100, total * 100, seed, kind, gold]
        )
        s += size[i]
for c, rows in sorted(chunks.items()):
    head["lines"].append([c, *store(whole(rows)), sum(r[10] for r in rows)])

chunks = {}
for x, n, r, kind in L["vias"]:
    chunks.setdefault(chunk(n), []).append([x * 200, (n - MID) * 200, r * 10000, kind])
for c, rows in sorted(chunks.items()):
    head["vias"].append([c, *store(whole(rows))])

text = json.dumps(head, separators=(",", ":")).encode()
text += b" " * (-len(text) % 4)
raw = len(text).to_bytes(4, "little") + text + bytes(blob)
packed = gzip.compress(raw, 9, mtime=0)
open(OUT + "/board.bin", "wb").write(packed)

light = [np.load(f"{SRC}/light-{k}.npy")[::-1] for k in ("north", "above", "west")]
light = np.stack([np.clip(a / np.percentile(a, 99), 0, 1) for a in light], -1)
im = Image.fromarray(np.round(light**0.5 * 255).astype(np.uint8))
im.save(OUT + "/light.webp", quality=82, method=6)
print("board.bin %.0f KB (raw %.0f KB), light.webp %.0f KB, groups %d" % (len(packed) / 1024, len(raw) / 1024, os.path.getsize(OUT + "/light.webp") / 1024, len(head["groups"])))
