/**
 * The camera's whole way as a film. Without a graphics chip the processor cannot draw sharp pictures as fast as the page scrolls,
 * but it can play them: the film follows the page, and where the page stops the live picture takes over.
 * These are the numbers of the film. `projector.ts` shows it.
 *
 * scripts/flights/record.mjs makes the film. Run it again after every change to something that the camera sees, and to the numbers here.
 */

/** The world waits for that script, which asks for one picture after the other. */
export const RECORD = !!process.env.NEXT_PUBLIC_RECORD;

export const WIDTH = 1984;
export const HEIGHT = 1002;
/** Other windows show a part of its pictures. */
export const SHAPE = WIDTH / HEIGHT;
export const CODEC: VideoDecoderConfig = { codec: 'av01.0.09M.08', codedWidth: WIDTH, codedHeight: HEIGHT, hardwareAcceleration: 'prefer-software' };
/** The film is cut into files of 16 pictures. The first picture of a file needs no other one, and of the rest every second, fourth or eighth is enough where the page scrolls fast. */
export const FILE = 16;

/** How many pictures show the opening, a flight, and the way of the camera while a section is read. Each of them fills whole files. */
const OPENING = 208;
export const FLIGHT = 224;
const STAY: Record<string, number> = { home: 64, education: 128, security: 128, cloud: 160, ai: 96, show1: 96, show2: 96, show3: 96, more: 64, skills: 96, certificates: 288, contact: 0 };
export const names = Object.keys(STAY);
/** The first picture of every section. The last one shows the end of the way. */
export const first = names.map((_, k) => names.slice(0, k).reduce((sum, name) => sum + STAY[name] + FLIGHT, OPENING));
export const FILES = Math.ceil((first.at(-1)! + 1) / FILE);

/** Seconds of the opening, and of the world's clock per picture. */
export const OPENED = OPENING / 60;
export const clock = (picture: number) => picture / 60;

/** More pictures where the camera is fast. */
const pace = (x: number, from = 0, to = 1) => {
  const t = Math.min(Math.max((x - from) / (to - from), 0), 1);
  return x * 0.6 + t * t * t * (t * (t * 6 - 15) + 10) * 0.4;
};
/** The camera passes the certificates in three moves. */
const stay = (name: string, x: number) => {
  if (name !== 'certificates') return x;
  const move = Math.min(Math.floor(x * 3), 2);
  return (move + pace(x * 3 - move, 0.2, 0.8)) / 3;
};
const inverse = (f: (x: number) => number, y: number) => {
  let [low, high] = [0, 1];
  for (let i = 0; i < 24; i++) {
    const mid = (low + high) / 2;
    if (f(mid) < y) low = mid;
    else high = mid;
  }
  return high;
};

/** The number of the picture at a place on the way. For `p` and `read` see `route`. */
export function pictureAt(p: number, read: number[]) {
  const k = Math.floor(p);
  const name = names[k];
  return Math.round(first[k] + (p > k ? STAY[name] + FLIGHT * pace(p - k) : STAY[name] * stay(name, (read[k] + 1) / 2)));
}

/** The place that a picture shows, and the age of the world in it. */
export function placeOf(picture: number) {
  const k = Math.max(first.findLastIndex((n) => n <= picture), 0);
  const name = names[k];
  const n = picture - first[k];
  const part = n > STAY[name] ? inverse(pace, (n - STAY[name]) / FLIGHT) : 0;
  const here = part ? 1 : STAY[name] ? inverse((x) => stay(name, x), Math.max(n, 0) / STAY[name]) * 2 - 1 : -1;
  return { p: Math.min(k + part, names.length - 1), read: names.map((_, i) => (i < k ? 1 : i > k ? -1 : here)), age: Math.min(clock(picture), OPENED) };
}
