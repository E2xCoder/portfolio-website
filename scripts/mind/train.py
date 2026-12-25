"""Trains the small network that reads digits on the page. Run: python scripts/mind/train.py

Learns from scikit-learn's handwritten digits (8x8 pixels, included in the package) and from drawn strokes,
because visitors draw with a mouse or a finger. Writes src/lib/mind.json.
"""
import base64
import json
import math

import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import affine_transform
from sklearn.datasets import load_digits
from sklearn.model_selection import train_test_split
from sklearn.neural_network import MLPClassifier

rng = np.random.default_rng(5)
SIZE = 32  # the page draws at this size, then averages 4x4 blocks


def arc(cx, cy, rx, ry, a, b, n=16):
    """Degrees, clockwise from the right, because y points down."""
    return [(cx + rx * math.cos(math.radians(t)), cy + ry * math.sin(math.radians(t))) for t in np.linspace(a, b, n)]


# Strokes in a box of 1 x 1. The first style of every digit is the one the page draws by itself.
STYLES = {
    0: [[arc(0.5, 0.5, 0.33, 0.5, -90, -450, 28)], [arc(0.5, 0.5, 0.26, 0.5, -60, -430, 28)]],
    1: [[[(0.3, 0.24), (0.56, 0), (0.56, 1)]], [[(0.5, 0), (0.5, 1)]], [[(0.3, 0.2), (0.52, 0), (0.52, 1)], [(0.28, 1), (0.76, 1)]], [[(0.6, 0), (0.42, 1)]], [[(0.16, 0.42), (0.6, 0), (0.6, 1)]]],
    2: [[arc(0.5, 0.28, 0.32, 0.28, -170, 35, 14) + [(0.2, 1), (0.84, 1)]], [arc(0.48, 0.26, 0.3, 0.26, -190, 50, 14) + [(0.16, 0.98), (0.4, 0.9), (0.86, 1)]]],
    3: [[arc(0.46, 0.25, 0.3, 0.25, -160, 90, 14) + arc(0.46, 0.74, 0.35, 0.26, -90, 150, 14)], [[(0.18, 0), (0.78, 0), (0.44, 0.4)] + arc(0.44, 0.7, 0.36, 0.3, -90, 150, 14)]],
    4: [[[(0.6, 0), (0.12, 0.68), (0.9, 0.68)], [(0.66, 0.36), (0.66, 1)]], [[(0.66, 1), (0.66, 0), (0.1, 0.66), (0.92, 0.66)]], [[(0.2, 0), (0.16, 0.5), (0.8, 0.5)], [(0.76, 0), (0.76, 1)]], [[(0.28, 0), (0.14, 0.56), (0.84, 0.56)], [(0.64, 0.24), (0.58, 1)]]],
    5: [[[(0.8, 0), (0.26, 0), (0.22, 0.42)] + arc(0.46, 0.68, 0.36, 0.32, -130, 145, 16)], [[(0.24, 0), (0.22, 0.44)] + arc(0.46, 0.7, 0.34, 0.3, -130, 140, 16), [(0.24, 0), (0.82, 0)]]],
    6: [[[(0.7, 0), (0.36, 0.3)] + arc(0.5, 0.69, 0.32, 0.31, -160, -520, 26)], [arc(0.72, 0.5, 0.54, 0.5, -100, -190, 10) + arc(0.5, 0.72, 0.32, 0.28, -180, -530, 24)]],
    7: [[[(0.14, 0), (0.86, 0), (0.4, 1)]], [[(0.14, 0), (0.86, 0), (0.4, 1)], [(0.34, 0.5), (0.8, 0.5)]], [[(0.14, 0.14), (0.16, 0), (0.86, 0), (0.56, 0.45), (0.46, 1)]]],
    8: [[arc(0.5, 0.25, 0.27, 0.25, 60, -240, 20)[::-1] + arc(0.5, 0.74, 0.34, 0.26, -120, 240, 24)], [arc(0.5, 0.24, 0.26, 0.24, -90, 270, 20), arc(0.5, 0.74, 0.32, 0.26, -90, 270, 20)]],
    9: [[arc(0.5, 0.3, 0.3, 0.3, 0, -360, 24) + [(0.8, 0.3), (0.76, 1)]], [arc(0.48, 0.3, 0.3, 0.3, -20, -380, 24) + [(0.78, 0.3)] + arc(0.42, 0.62, 0.37, 0.38, -20, 100, 10)], [arc(0.5, 0.28, 0.28, 0.28, 0, -360, 24) + [(0.78, 0.28), (0.5, 1)]]],
}


def shrink(img):
    return img.reshape(8, 4, 8, 4).mean((1, 3))


def draw(strokes, width):
    """The same steps as in src/lib/mind.ts: fit the drawing into the square, draw it, average blocks."""
    pts = np.concatenate([np.array(s) for s in strokes])
    lo, hi = pts.min(0), pts.max(0)
    scale = (SIZE - width) / max(*(hi - lo), 1e-3)
    move = SIZE / 2 - (lo + hi) / 2 * scale
    k = 4
    im = Image.new("L", (SIZE * k, SIZE * k))
    d = ImageDraw.Draw(im)
    r = width * k / 2
    for s in strokes:
        p = [tuple((np.array(q) * scale + move) * k) for q in s]
        d.line(p, fill=255, width=round(2 * r), joint="curve")
        for x, y in (p[0], p[-1]):
            d.ellipse((x - r, y - r, x + r, y + r), fill=255)
    return shrink(np.asarray(im.resize((SIZE, SIZE), Image.BOX), np.float32) / 255)


def hand(strokes):
    """A shaky, slanted, stretched version."""
    a = np.array([[rng.uniform(0.55, 1.2), rng.uniform(-0.28, 0.2)], [rng.uniform(-0.16, 0.16), 1]])
    phase, power = rng.uniform(0, 6.28, 4), rng.uniform(0, 0.05, 4)
    out = []
    for s in strokes:
        p = np.array(s)
        p = p + np.stack([power[0] * np.sin(p[:, 1] * 5 + phase[0]) + power[1] * np.sin(p[:, 0] * 7 + phase[1]), power[2] * np.sin(p[:, 0] * 5 + phase[2]) + power[3] * np.sin(p[:, 1] * 8 + phase[3])], 1)
        out.append(p @ a.T + rng.normal(0, 0.02, 2))
    return out


def vary(img):
    """A scanned digit, turned, slanted and fitted into the square again."""
    big = np.kron(img, np.ones((4, 4)))
    t = rng.uniform(-0.2, 0.2)
    m = np.array([[math.cos(t), -math.sin(t)], [math.sin(t), math.cos(t)]]) @ np.array([[1, 0], [rng.uniform(-0.25, 0.25), rng.uniform(0.85, 1.35)]]) * 1.25
    big = affine_transform(big, m, offset=15.5 - m @ [15.5, 15.5], order=1)
    ys, xs = np.where(big > 0.3)
    im = Image.fromarray(np.uint8(np.clip(big, 0, 1) * 255)).crop((xs.min(), ys.min(), xs.max() + 1, ys.max() + 1))
    k = SIZE / max(im.size)
    im = im.resize((max(1, round(im.width * k)), max(1, round(im.height * k))), Image.BILINEAR)
    out = Image.new("L", (SIZE, SIZE))
    out.paste(im, ((SIZE - im.width) // 2, (SIZE - im.height) // 2))
    return shrink(np.asarray(out, np.float32) / 255)


scans = load_digits()
images, labels = scans.images / 16, scans.target
a, b, la, lb = train_test_split(images, labels, test_size=0.2, random_state=1, stratify=labels)


def drawn(n):
    x, y = [], []
    for digit, styles in STYLES.items():
        for i in range(n):
            x.append(draw(hand(styles[i % len(styles)]), rng.uniform(2.6, 5.5)))
            y.append(digit)
    return np.array(x), np.array(y)


dx, dy = drawn(2400)
tx, ty = drawn(150)
vx, vy = np.array([vary(i) for _ in range(9) for i in a]), np.tile(la, 9)
x, y = np.concatenate([a, vx, dx]).reshape(-1, 64), np.concatenate([la, vy, dy])
net = MLPClassifier((32, 16), alpha=2e-3, learning_rate_init=2e-3, batch_size=128, max_iter=40, random_state=3, early_stopping=False)
net.fit(x, y)
print("scans", round(net.score(b.reshape(-1, 64), lb), 3), "drawn", round(net.score(tx.reshape(-1, 64), ty), 3), "samples", len(x), "weights", sum(w.size for w in net.coefs_))

layers = []
for w, bias in zip(net.coefs_, net.intercepts_):
    k = np.abs(w).max() / 127
    layers.append({"w": base64.b64encode(np.round(w / k).astype(np.int8).tobytes()).decode(), "k": round(float(k), 6), "b": [round(float(v), 3) for v in bias]})
strokes = [[[[round(px, 2), round(py, 2)] for px, py in s] for s in STYLES[d][0]] for d in range(10)]
json.dump({"layers": layers, "strokes": strokes}, open("src/lib/mind.json", "w"), separators=(",", ":"))

# The stored numbers must still work.
h = tx.reshape(-1, 64)
for i, l in enumerate(layers):
    w = np.frombuffer(base64.b64decode(l["w"]), np.int8).reshape(h.shape[1], -1) * l["k"]
    h = h @ w + l["b"]
    h = np.maximum(h, 0) if i < 2 else h
assert (h.argmax(1) == ty).mean() > 0.93
