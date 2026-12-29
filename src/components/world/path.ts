import { CatmullRomCurve3, Curve, MathUtils, Vector3 } from 'three';

/** Floor of the rooms below the board. */
export const FLOOR = -16.1;
/** The neural network: its height, the middle of every layer (east, north), and the mouth of the tunnel behind it. */
export const MIND = { height: -12.3, layers: [[-2.34, 130], [-0.27, 134.5], [2.4, 138.5], [6.3, 142.5]], mouth: [8.5, 153] } as const;

const { lerp, smoothstep, smootherstep, clamp, degToRad, radToDeg } = MathUtils;

/** x, height, distance north. */
type Place = [x: number, height: number, north: number];
const spot = ([x, y, n]: Place) => new Vector3(x, y, -n);

/** The tunnels: down from the first hole into the server hall, and up again through the second one. */
class Bend extends Curve<Vector3> {
  static R = 14;
  static STRAIGHT = 6;
  constructor(
    private north: number,
    private up: boolean,
  ) {
    super();
  }
  override getPoint(t: number, to = new Vector3()) {
    const arc = (Bend.R * Math.PI) / 2;
    const s = (this.up ? 1 - t : t) * (arc + Bend.STRAIGHT);
    const a = Math.min(s, arc) / Bend.R;
    const away = Bend.R * (1 - Math.cos(a)) + Math.max(0, s - arc);
    return to.set(0, -Bend.R * Math.sin(a), -(this.up ? this.north - away : this.north + away));
  }
}
export const down = new Bend(63, false);
export const up = new Bend(80, true);
/** Behind the network stands a copy of the second tunnel. In it the camera goes over to the real one, and nobody can see that. */
export const COPY = new Vector3(MIND.mouth[0], MIND.height + Bend.R, up.getPoint(0).z * -1 - MIND.mouth[1]);
const through = (bend: Bend, from = 0) => [0, 0.2, 0.4, 0.6, 0.8, 1].map((t): Place => {
  const p = bend.getPoint(from + t * (1 - from));
  return [p.x, p.y, -p.z];
});

type Shot = {
  /** What the camera looks at. */
  at: Place;
  /** Where the visitor stands. Without it, the camera looks at the subject from afar with a long lens: see `turn` and `rise`. */
  eye?: Place;
  /** The visitor steps back until the subject fits. Otherwise the lens opens. */
  back?: boolean;
  /** Degrees around the subject (0 = from the south) and above it. */
  turn?: number;
  rise?: number;
  /** How many units fit across the picture at the subject. On upright screens also how many fit above the text. */
  wide?: number;
  high?: number;
  /** Opening of the lens in degrees, from top to bottom. */
  open?: number;
  /** Where the subject sits in the picture, from the left and from the top. On upright screens: in the room between header and text. */
  place: [number, number];
  /** Strength of the background blur. */
  lens: number;
  /** Units the camera moves on (east, north) while its section is read. */
  travel: [number, number];
  /** On that way it rests at this many places. */
  stops?: number;
  /** Darkening behind text: left, right, bottom, top. */
  shade: [number, number, number, number];
  /** Height, from the bottom, where the darkening there starts and where it is complete. */
  foot?: [number, number];
  /** Moves the lamp behind the subject, for steeper views that would miss its reflection. */
  lamp?: number;
  /** Darkens and blurs the whole picture, where text covers all of it. */
  dim?: number;
  /** Haze over the city, the glow at its end, and the light that falls on what faces the visitor. */
  air?: [haze: number, glow: number, key: number];
  /** Points on the flight to this section, halfway where the distance is missing. After the place `cut` the camera goes on in the other tunnel. */
  via?: (Place | [x: number, height: number])[];
  cut?: number;
  /** Degrees by which the lens opens on that flight, and how much the camera looks where it flies. */
  rush?: number;
  follow?: number;
  /** The number of the point where that flight comes out of the tunnel: like a lift, upright, with the whole city coming into view at once. */
  lift?: number;
  /** Changes for upright screens. */
  tall?: Partial<Omit<Shot, 'tall'>>;
};

const SOFT: Shot['air'] = [0.007, 0.22, 0];

export const SHOTS: Record<string, Shot> = {
  home: {
    eye: [0, 1.35, -17], at: [0, 3.1, 0], open: 42, place: [0.5, 0.45], lens: 0.05, travel: [0, 1.5], shade: [0, 0, 0.9, 0], foot: [0.42, 0.1], air: [0.007, 1, 1],
    tall: { eye: [0, 1.9, -23], at: [0, 3.2, 0], open: 64, wide: 18, high: 8, place: [0.5, 0.58], shade: [0, 0, 0.95, 0], air: [0.001, 0.6, 0.85], back: true },
  },
  education: {
    eye: [-0.9, 1.85, 17.2], at: [2.35, 1.95, 24.4], open: 46, place: [0.67, 0.5], lens: 0.1, travel: [0, 1.6], shade: [0.96, 0, 0, 0], air: [0.006, 0.7, 0.5],
    via: [[0, 1.8, -5], [0, 1.9, 0], [0.5, 1.7, 5], [-0.6, 1.8, 10]], rush: 22,
    tall: { eye: [0.6, 2, 17], at: [2.35, 1.8, 24.4], wide: 4.6, high: 4.2, place: [0.5, 0.52], shade: [0, 0, 0.95, 0] },
  },
  security: {
    eye: [-3.4, 1.7, 36], at: [-4.4, 3, 50], open: 48, place: [0.5, 0.52], lens: 0.06, travel: [0, 1.5], shade: [0.95, 0, 0, 0], air: [0.007, 0.3, 0.4],
    via: [[-1.5, 2, 28.4], [-2.3, 1.6, 32]], rush: 16,
    tall: { eye: [0, 1.8, 33.5], at: [0, 4.6, 50], wide: 11, high: 7.4, place: [0.5, 0.52], shade: [0, 0, 0.95, 0], via: [[-0.7, 1.9, 27.5], [0.2, 1.7, 30.4]] },
  },
  cloud: {
    eye: [0.7, FLOOR + 2, 86.5], at: [0.2, FLOOR + 2.1, 104], open: 50, place: [0.36, 0.5], lens: 0.12, travel: [0, 3], shade: [0, 0.95, 0, 0],
    via: [[-1.6, 2.2, 42.5], [-0.3, 3.6, 48], [0, 6, 52.6], [0, 7, 56.6], [0, 6.1, 59.8], [0, 3.8, 62.1], ...through(down)], rush: 34,
    tall: { eye: [0.2, FLOOR + 2.1, 85], at: [0, FLOOR + 2.1, 104], wide: 10, high: 7, place: [0.5, 0.56], shade: [0, 0, 0.95, 0] },
  },
  ai: {
    eye: [0, MIND.height + 0.9, 119], at: [0, MIND.height, 136], open: 46, place: [0.68, 0.5], lens: 0.12, travel: [0, 0.8], shade: [0.95, 0, 0, 0],
    via: [[0.3, FLOOR + 1.6, 98], [-0.4, FLOOR + 1.7, 108], [0, FLOOR + 2.4, 114.6]], rush: 28,
    tall: { wide: 15.4, high: 7.4, place: [0.5, 0.52], shade: [0, 0, 0.95, 0] },
  },
  show1: {
    at: [5.2, 2.7, 102], turn: -16, rise: 8, wide: 15.5, place: [0.69, 0.5], lens: 0.4, travel: [0, 0.8], shade: [0.93, 0, 0, 0], air: SOFT,
    // Through the drawing and all layers of the network, then up through the second tunnel.
    via: [
      ...MIND.layers.map(([x, n]): Place => [x, MIND.height, n]), [MIND.mouth[0], MIND.height, MIND.mouth[1] - 3], [MIND.mouth[0], MIND.height, MIND.mouth[1] + 2.8],
      ...through(up, 0.1), [-0.2, 4, 80.8],
    ],
    cut: 5, rush: 34, lift: 11,
    tall: { wide: 9.4, high: 6.6, turn: -5, rise: 11, place: [0.5, 0.52], shade: [0, 0, 0.92, 0] },
  },
  show2: {
    at: [-5.2, 2.7, 117], turn: 16, rise: 8, wide: 15.5, place: [0.31, 0.5], lens: 0.4, travel: [0, 0.8], shade: [0, 0.93, 0, 0], air: SOFT,
    via: [[-1.6, 1.8]], rush: 26, follow: 0.6,
    tall: { wide: 9.4, high: 6.6, turn: 5, rise: 11, place: [0.5, 0.52], shade: [0, 0, 0.92, 0], via: [[-1, 4.2]] },
  },
  show3: {
    at: [5.2, 2.7, 132], turn: -16, rise: 8, wide: 15.5, place: [0.69, 0.5], lens: 0.4, travel: [0, 0.8], shade: [0.93, 0, 0, 0], air: SOFT,
    via: [[-0.8, 1.8]], rush: 26, follow: 0.6,
    tall: { wide: 9.4, high: 6.6, turn: -5, rise: 11, place: [0.5, 0.52], shade: [0, 0, 0.92, 0], via: [[-0.6, 4.2]] },
  },
  more: { at: [0, 0, 146], turn: 8, rise: 34, wide: 26, place: [0.5, 0.56], lens: 0.2, travel: [0, 2], shade: [0.92, 0, 0, 0], dim: 0.6, follow: 0, tall: { wide: 14, high: 5, place: [0.5, 0.5], lens: 0.3, shade: [0, 0, 0.97, 0], dim: 0 } },
  skills: {
    at: [0, 0, 152], turn: -9, rise: 54, wide: 27, place: [0.5, 0.56], lens: 0.3, travel: [0, 1.5], shade: [0.35, 0, 0, 0.9], follow: 0,
    tall: { wide: 9.8, rise: 60, turn: -5, place: [0.48, 0.58], travel: [0, 8], shade: [0, 0, 0, 1] },
  },
  certificates: {
    eye: [-1.7, 1.75, 171.5], at: [0.9, 1.9, 177.9], open: 46, place: [0.5, 0.5], lens: 0.1, travel: [0, 12.9], stops: 4, shade: [0.8, 0, 0, 0], air: [0.008, 0.18, 0],
    // Down from the bird's eye view, low over the skills and into the street.
    via: [[-1.5, 9, 145], [-0.4, 3, 154], [0, 1.7, 160]], rush: 26,
    tall: { eye: [-1.3, 1.9, 171.8], at: [2.45, 2, 176.3], wide: 3.5, high: 3, place: [0.5, 0.5], shade: [0, 0, 0.95, 0] },
  },
  contact: {
    eye: [-3, 5.4, 190], at: [0, 0, 202], open: 42, place: [0.5, 0.86], lens: 0.2, travel: [0, 1], shade: [0, 0, 0.95, 0], foot: [0.2, 0.06], air: [0.007, 0, 0],
    via: [[-1.6, 1.9, 184]], rush: 14, follow: 0.5,
    tall: { open: 58, place: [0.5, 0.9], foot: [0.24, 0.09] },
  },
};

type Pose = { shot: Shot; eye: Vector3; to: Vector3; far: number; open: number };

/** Upright screens show less across, so they get a wider lens and their own framing. */
export const upright = (aspect: number) => aspect < 0.9;

/** The camera of one section. `read` runs from -1 to 1 while the visitor scrolls through it. `room` is the part of the picture's height above the text. */
function pose(shot: Shot, read: number, aspect: number, room: number): Pose {
  const tall = upright(aspect);
  // Tangent of half the lens, or half the picture's height for a distance of 1, that makes the subject fit.
  const fit = Math.max((shot.wide ?? 0) / aspect, tall ? (shot.high ?? 0) / room : (shot.wide ?? 0) / 1.9) / 2;
  if (shot.stops) {
    const x = ((read + 1) / 2) * (shot.stops - 1);
    const i = Math.floor(x);
    read = ((i + smootherstep(x - i, 0.2, 0.8)) / (shot.stops - 1)) * 2 - 1;
  }
  const [e, f] = shot.travel;
  const at = spot(shot.at).add(new Vector3((e * read) / 2, 0, (-f * read) / 2));
  if (shot.eye) {
    const eye = spot(shot.eye).add(new Vector3((e * read) / 2, 0, (-f * read) / 2));
    const to = at.clone().sub(eye);
    // Screens narrower than 16:9 see as much from left to right, and more above and below.
    const half = shot.open && Math.tan(degToRad(shot.open / 2)) * (tall ? 1 : Math.max(1, 1.75 / aspect));
    const far = shot.back ? fit / half! : to.length();
    return { shot, eye: at.addScaledVector(to.normalize(), -far), to, far, open: Math.min(2 * radToDeg(Math.atan(half ?? fit / far)), 100) };
  }
  const open = tall ? 36 : 24;
  const far = fit / Math.tan(degToRad(open / 2));
  const [a, b] = [degToRad(shot.turn!), degToRad(shot.rise!)];
  const back = new Vector3(Math.sin(a) * Math.cos(b), Math.sin(b), Math.cos(a) * Math.cos(b));
  return { shot, eye: at.addScaledVector(back, far), to: back.negate(), far, open };
}

export type View = Omit<Pose, 'shot'> & {
  /** Lean into the curve, in radians. */
  roll: number;
  /** 0 while a section is read, 1 in the middle of a flight. */
  flight: number;
  /** The sections before and after the camera and how far it is between them. */
  from: string;
  next: string;
  t: number;
  /** 1 where the visitor stands in the world, 0 where the camera watches from afar. */
  inside: number;
  /** Past the network: the second tunnel and everything after it. */
  later: boolean;
  place: [number, number];
  lens: number;
  shade: [number, number, number, number];
  foot: [number, number];
  head: [number, number];
  air: [number, number, number];
  dim: number;
  lamp: number;
};

/** The header covers this part of an upright picture. */
const HEAD = 0.085;

/** Plans the whole way once. The result gives the camera at any point: `p` is a section's number plus the part of the way to the next one. `tops` says where the text of each section starts, from the top. */
export function route(names: string[], aspect: number, tops: number[]) {
  const tall = upright(aspect);
  const rooms = tops.map((top) => clamp(top - HEAD, 0.12, 0.5));
  const shots = names.map((name, i): Shot => {
    const { tall: own, ...shot } = SHOTS[name];
    if (!tall || !own) return shot;
    if (!own.high) return { ...shot, ...own };
    return { ...shot, open: undefined, ...own, place: [own.place![0], HEAD + rooms[i] * own.place![1]], foot: [1.11 - tops[i], 0.96 - tops[i]] };
  });
  const legs = shots.slice(1).map((shot, i) => {
    const [a, b] = [pose(shots[i], 1, aspect, rooms[i]).eye, pose(shot, -1, aspect, rooms[i + 1]).eye];
    const stops = [a, ...(shot.via ?? []).map(([x, y, n = -(a.z + b.z) / 2]) => spot([x, y, n])), b];
    const cut = shot.cut === undefined ? stops.length : shot.cut + 2;
    const parts = [stops.slice(0, cut), stops.slice(cut)].filter((s) => s.length > 1).map((s) => new CatmullRomCurve3(s, false, 'centripetal'));
    const sizes = parts.map((c) => c.getLength());
    // Where the camera turns to its new subject, and where its lens starts to close.
    let [turning, close] = [[0.68, 1], 0.6];
    if (shot.lift) {
      const steps = parts[1].getLengths(400);
      const out = (sizes[0] + steps[Math.round((400 * (shot.lift + 1 - cut)) / (stops.length - cut - 1))]) / (sizes[0] + sizes[1]);
      [turning, close] = [[out - 0.18, out + 0.04], out - 0.03];
    }
    return { parts, sizes, turning, close };
  });
  const network = names.indexOf('ai');
  const ahead = new Vector3();
  const behind = new Vector3();
  const tangent = new Vector3();

  return (p: number, read: number[]): View => {
    const i = Math.min(Math.floor(p), shots.length - 1);
    const part = p - i;
    const a = pose(shots[i], read[i], aspect, rooms[i]);
    const b = part ? pose(shots[i + 1], read[i + 1], aspect, rooms[i + 1]) : a;
    const t = smootherstep(part, 0, 1);
    const mix = (pick: (s: Shot) => number | undefined) => lerp(pick(a.shot) ?? 0, pick(b.shot) ?? 0, t);
    const view: View = {
      eye: a.eye, to: a.to, far: a.far, open: a.open, roll: 0, flight: 0, from: names[i], next: names[part ? i + 1 : i], t, later: i > network,
      inside: mix((s) => Number(!!s.eye)),
      place: [mix((s) => s.place[0]), mix((s) => s.place[1])],
      lens: mix((s) => s.lens),
      shade: [0, 1, 2, 3].map((k) => mix((s) => s.shade[k])) as View['shade'],
      foot: [0, 1].map((k) => mix((s) => (s.foot ?? [0.55, 0.05])[k])) as View['foot'],
      head: tall ? [0.76, 0.865] : [0.74, 0.92],
      air: [0, 1, 2].map((k) => mix((s) => s.air?.[k])) as View['air'],
      dim: mix((s) => s.dim),
      lamp: mix((s) => s.lamp),
    };
    if (!part) return view;

    // In flight: along the curve, looking where it goes, leaning into it, with a lens that opens up.
    const { parts, sizes, turning, close } = legs[i];
    const all = sizes[0] + (sizes[1] ?? 0);
    const way = t * all;
    const on = (s: number): [CatmullRomCurve3, number] => (s > sizes[0] && parts[1] ? [parts[1], Math.min((s - sizes[0]) / sizes[1], 1)] : [parts[0], clamp(s / sizes[0], 0, 1)]);
    const flight = smoothstep(t, 0, 0.4) * (1 - smoothstep(t, close, 1));
    const { follow = 1 } = b.shot;
    const [curve, u] = on(way);
    curve.getPointAt(u, view.eye);
    // It looks at the next units of the way, not only at the next step, so it turns early and softly.
    ahead.setScalar(0);
    behind.setScalar(0);
    for (let s = 0; s <= 7; s++) {
      const [next, n] = on(way + s);
      ahead.add(next.getTangentAt(n, tangent));
      const [past, m] = on(way - s);
      behind.add(past.getTangentAt(m, tangent));
    }
    ahead.normalize();
    behind.normalize();
    view.roll = clamp((behind.z * ahead.x - behind.x * ahead.z) * -0.8, -0.45, 0.45) * flight * follow;
    ahead.y = Math.min(ahead.y * (follow < 1 ? 0.4 : 1), 0.7);
    view.to.lerp(b.to, smoothstep(t, 0.2, 1)).normalize();
    view.to.lerp(ahead.normalize(), follow * smoothstep(t, 0, 0.3) * (1 - smoothstep(t, turning[0], turning[1]))).normalize();
    view.open = Math.min(lerp(a.open, b.open, t) + (b.shot.rush ?? 16) * flight, 104);
    view.far = lerp(Math.exp(lerp(Math.log(a.far), Math.log(b.far), t)), 9, flight);
    view.flight = flight;
    // What moves has to be sharp. Only where the camera rests the lens draws the eye to its subject.
    view.lens = lerp(view.lens, 0.03, flight);
    // No text on the way, so the picture is lit from edge to edge.
    view.shade = view.shade.map((v) => v * (1 - flight)) as View['shade'];
    view.later ||= curve === parts[1];
    view.inside = Math.max(view.inside, flight);
    return view;
  };
}
