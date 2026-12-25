import data from './mind.json';

/** A small neural network that reads digits: 64 pixels, two hidden layers, 10 answers. Trained by scripts/mind/train.py. */
const layers = data.layers.map(({ w, k, b }) => ({
  w: Float32Array.from(Int8Array.from(atob(w), (c) => c.charCodeAt(0)), (v) => v * k),
  b,
}));

export type Stroke = number[][];

/** One way to write every digit, in a box of 1 x 1. */
export const samples: Stroke[][] = data.strokes;

export const SIZES = [64, 32, 16, 10];

/** Weight between a value and one of the next layer. */
export const weight = (layer: number, from: number, to: number) => layers[layer].w[from * SIZES[layer + 1] + to];

/** The values of layer `i + 1`, calculated from those of layer `i`. The last layer gives probabilities. */
export function step(i: number, values: ArrayLike<number>, out = new Float32Array(SIZES[i + 1])) {
  const { w, b } = layers[i];
  const n = out.length;
  out.set(b);
  for (let from = 0; from < values.length; from++) for (let to = 0; to < n; to++) out[to] += values[from] * w[from * n + to];
  if (i < layers.length - 1) {
    for (let k = 0; k < n; k++) out[k] = Math.max(out[k], 0);
    return out;
  }
  const top = Math.max(...out);
  let sum = 0;
  for (let k = 0; k < n; k++) sum += out[k] = Math.exp(out[k] - top);
  for (let k = 0; k < n; k++) out[k] /= sum;
  return out;
}

/** The digit in a picture and how sure the network is. */
export function read(input: Float32Array) {
  const answer = step(2, step(1, step(0, input)));
  const digit = answer.indexOf(Math.max(...answer));
  return { digit, sure: answer[digit] };
}

const SIZE = 32;
const WIDTH = 4;

/** Fits a drawing into a square of 32 x 32 pixels and averages blocks of 4 x 4, like the pictures the network learned from. */
export function shrink(strokes: Stroke[], ink: CanvasRenderingContext2D) {
  const points = strokes.flat();
  const [xs, ys] = [points.map((p) => p[0]), points.map((p) => p[1])];
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const scale = (SIZE - WIDTH) / Math.max(x1 - x0, y1 - y0, 1e-3);
  const place = ([x, y]: number[]) => [SIZE / 2 + (x - (x0 + x1) / 2) * scale, SIZE / 2 + (y - (y0 + y1) / 2) * scale] as const;
  ink.fillStyle = '#000';
  ink.fillRect(0, 0, SIZE, SIZE);
  ink.strokeStyle = '#fff';
  ink.lineWidth = WIDTH;
  ink.lineCap = ink.lineJoin = 'round';
  for (const stroke of strokes) {
    ink.beginPath();
    ink.moveTo(...place(stroke[0]));
    for (const p of stroke) ink.lineTo(...place(p));
    ink.stroke();
  }
  const { data: pixels } = ink.getImageData(0, 0, SIZE, SIZE);
  const out = new Float32Array(64);
  for (let i = 0; i < SIZE * SIZE; i++) out[Math.floor(i / SIZE / 4) * 8 + Math.floor((i % SIZE) / 4)] += pixels[i * 4] / 255 / 16;
  return out;
}
