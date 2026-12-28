import { CODEC, FILE, FILES, FLIGHT, HEIGHT, WIDTH } from './reel';

/** What the page asks for: a picture, the point of it that stays where it is when the window cuts something off, how bright it is, and the size of the canvas. */
export type Wish = { picture: number; place: [number, number]; fade: number; width: number; height: number };

type Part = { picture: number; shows: boolean; data: Uint8Array };
type File = { parts?: Part[]; pictures: Map<number, VideoFrame>; busy?: boolean };

let canvas: OffscreenCanvas;
let ink: OffscreenCanvasRenderingContext2D;
let folder = '';
const files = new Map<number, File>();
let loading = 0;
let faults = 0;

let wish: Wish = { picture: 0, place: [0.5, 0.5], fade: 0, width: 1, height: 1 };
let asked = 0;
/** Pictures per second, and which way. */
let speed = 0;
let way = 1;
let drawn = -Infinity;
let look = '';

let decoder: VideoDecoder | undefined;
let jobs = 0;
/** Milliseconds that one picture takes to decode if none is left out, and when the last file was ready. */
let cost = 3;
let ready = 0;

const pictureOf = (n: number) => files.get(Math.floor(n / FILE))?.pictures.get(n % FILE);

/** Of the pictures that are ready, the closest one that does not lead backwards. */
function nearest() {
  for (let d = 0; d < FILE; d++)
    for (const n of [wish.picture - d * way, wish.picture + d * way]) {
      const back = (n - drawn) * way < 0 && Math.abs(wish.picture - drawn) < FILE;
      if (!back && pictureOf(n)) return n;
    }
}

/** Of so many pictures one is decoded, so that the processor keeps up. Pictures that others are left out between take longer: twice as long if it is one of four. */
const step = () => 2 ** Math.min(Math.max(Math.ceil(2 * Math.log2((speed * cost) / 750)), 0), 4);
const ahead = () => Math.min(step(), 4);

function load() {
  const here = Math.floor(wish.picture / FILE);
  for (let d = 0; d < 28; d++)
    for (const n of d < 4 ? [here + d * way, here - d * way] : [here + d * way]) {
      if (loading > 5 || faults > 9) return;
      if (n < 0 || n >= FILES || files.has(n)) continue;
      const file: File = { pictures: new Map() };
      files.set(n, file);
      loading++;
      fetch(`${folder}${n}.bin`)
        .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(r.status)))
        .then((data) => {
          // How many parts there are, then a number for each: its bytes, its picture, and whether that shows now or only helps others.
          const view = new DataView(data);
          const count = view.getUint32(0, true);
          let at = 4 + count * 4;
          file.parts = Array.from({ length: count }, (_, i) => {
            const head = view.getUint32(4 + i * 4, true);
            at += head >>> 5;
            return { picture: (head >> 1) & 15, shows: !!(head & 1), data: new Uint8Array(data, at - (head >>> 5), head >>> 5) };
          });
        })
        .catch(() => setTimeout(() => files.delete(n), 2000))
        .finally(() => {
          loading--;
          load();
          decode();
        });
    }
}

/** The most urgent file first. The next one is already on its way in while the pictures of this one come out. */
async function decode() {
  if (jobs > 1 || faults > 9) return;
  const skip = step();
  const here = Math.floor(wish.picture / FILE);
  const next = [...Array.from({ length: ahead() + 1 }, (_, i) => here + i * way), here - way].find((n) => {
    const file = files.get(n);
    if (!file?.parts || file.busy) return false;
    for (let i = 0; i < FILE; i += skip) if (!file.pictures.has(i)) return true;
  });
  if (next === undefined) return;
  const file = files.get(next)!;
  file.busy = true;
  jobs++;
  const start = performance.now();
  if (decoder?.state !== 'configured') {
    decoder = new VideoDecoder({
      output: (picture) => {
        const { pictures } = files.get(Math.floor(picture.timestamp / FILE))!;
        pictures.get(picture.timestamp % FILE)?.close();
        pictures.set(picture.timestamp % FILE, picture);
      },
      error: () => {}, // the flush below fails too
    });
    decoder.configure(CODEC);
  }
  try {
    let parts: Uint8Array[] = [];
    for (const { picture, shows, data } of file.parts!) {
      if (picture % skip) continue;
      parts.push(data);
      if (!shows) continue;
      const all = new Uint8Array(parts.reduce((sum, p) => sum + p.length, 0));
      parts.reduce((at, p) => (all.set(p, at), at + p.length), 0);
      decoder.decode(new EncodedVideoChunk({ type: picture ? 'delta' : 'key', timestamp: next * FILE + picture, data: all }));
      parts = [];
    }
    const done = decoder.flush();
    decode();
    await done;
    const now = performance.now();
    cost += (((now - Math.max(start, ready)) * Math.sqrt(skip)) / FILE - cost) * 0.2;
    ready = now;
  } catch (error) {
    // Browsers take the decoder back from a tab that has been in the background. Then the next file gets a new one.
    if ((error as DOMException).name !== 'QuotaExceededError') faults++;
  }
  file.busy = false;
  jobs--;
  decode();
  if (drawn !== wish.picture) draw();
}

/** Draws the wanted picture, or the closest one that is ready. */
function draw() {
  const n = nearest() ?? drawn;
  const picture = pictureOf(n);
  const { place: [x, y], fade, width: w, height: h } = wish;
  const next = [n, fade, w, h].join();
  if (picture && next !== look) {
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    const scale = Math.max(w / WIDTH, h / HEIGHT);
    const [across, high] = [w / scale, h / scale];
    if (fade < 1) ink.fillRect(0, 0, w, h);
    ink.globalAlpha = fade;
    ink.drawImage(picture, (WIDTH - across) * x, (HEIGHT - high) * y, across, high, 0, 0, w, h);
    ink.globalAlpha = 1;
    drawn = n;
    look = next;
  }
  postMessage([wish.picture, drawn]);
}

onmessage = ({ data }: MessageEvent<Wish & { canvas?: OffscreenCanvas; url: string }>) => {
  if (data.canvas) {
    canvas = data.canvas;
    ink = canvas.getContext('2d', { alpha: false })!;
    folder = data.url;
    return;
  }
  const now = performance.now();
  const dt = Math.max(now - asked, 1) / 1000;
  const moved = data.picture - wish.picture;
  asked = now;
  wish = data;
  if (moved) way = Math.sign(moved);
  if (Math.abs(moved) > FLIGHT) speed = 0; // a link has jumped there
  else speed += (Math.abs(moved) / dt - speed) * Math.min(dt * 20, 1);
  const here = Math.floor(wish.picture / FILE);
  for (const [n, { pictures }] of files)
    if ((n - here) * way > ahead() || (here - n) * way > 1) {
      pictures.forEach((p) => p.close());
      pictures.clear();
    }
  load();
  decode();
  draw();
};
