import {
  BufferAttribute,
  BufferGeometry,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  InstancedInterleavedBuffer,
  InterleavedBuffer,
  InterleavedBufferAttribute,
  Sphere,
  Vector3,
} from 'three';

const quad = new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3);
const corners = new BufferAttribute(new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), 2);

type Ref = [at: number, size: number];
type Head = {
  world: [number, number, number, number];
  chunk: number;
  parts: Record<string, { pos: Ref; nrm: Ref; idx: Ref; size: number }>;
  groups: [part: string, chunk: number, at: number, size: number][];
  lines: [chunk: number, at: number, size: number, avenue: number][];
  vias: [chunk: number, at: number, size: number][];
  plan: {
    /** Part, x, height, scale. */
    letters: [string, number, number, number][];
    /** The graduation cap: x, distance north, height. */
    hat: [number, number, number];
    /** Certificates and project displays: x, distance north, turn. */
    cards: [number, number, number][];
    show: [number, number, number][];
    /** Middle (x, distance north) and radius of the shield. */
    dome: [number, number, number];
    skill: number;
    edge: number;
  };
};

/** Reads the packed board made by scripts/board/pack.py. */
export async function loadBoard() {
  const res = await fetch('/board/board.bin');
  if (!res.ok || !res.body) throw new Error(`Board file: ${res.status}`);
  const raw = await new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const length = new DataView(raw).getUint32(0, true);
  const head: Head = JSON.parse(new TextDecoder().decode(new Uint8Array(raw, 4, length)));
  const start = 4 + length;
  const short = ([at, size]: Ref) => new Int16Array(raw, start + at, size);

  const around = (chunk: number) =>
    new Sphere(new Vector3(0, 1, -(head.world[2] + (chunk + 0.5) * head.chunk)), Math.hypot(27, head.chunk / 2) + 4);

  const shapes = Object.fromEntries(
    Object.entries(head.parts).map(([name, part]) => {
      const pos = new InterleavedBuffer(short(part.pos), 4);
      const nrm = new InterleavedBuffer(new Int8Array(raw, start + part.nrm[0], part.nrm[1]), 4);
      return [
        name,
        {
          index: new BufferAttribute(new Uint16Array(raw, start + part.idx[0], part.idx[1]), 1),
          position: new InterleavedBufferAttribute(pos, 3, 0),
          partMat: new InterleavedBufferAttribute(pos, 1, 3),
          normal: new InterleavedBufferAttribute(nrm, 3, 0, true),
          partAo: new InterleavedBufferAttribute(nrm, 1, 3, true),
        },
      ];
    }),
  );

  /** One geometry that draws `part` at every row of x, lift, z, turn, scale, seed. */
  function many(part: string, rows: Float32Array) {
    const { index, ...shape } = shapes[part];
    const g = new InstancedBufferGeometry();
    g.setIndex(index);
    for (const [key, value] of Object.entries(shape)) g.setAttribute(key, value);
    const data = new InstancedInterleavedBuffer(rows, 6);
    g.setAttribute('at', new InterleavedBufferAttribute(data, 4, 0));
    g.setAttribute('more', new InterleavedBufferAttribute(data, 2, 4));
    g.instanceCount = rows.length / 6;
    all.push([part, g]);
    return g;
  }

  const picks: Record<string, BufferAttribute> = {};
  /** The corners of only some triangles of a part: those that give light, or all but the small ones. */
  function pick(part: string, only: 'light' | 'large') {
    return (picks[part + only] ??= (() => {
      const { index, position, partMat, normal } = shapes[part];
      const keep: number[] = [];
      for (let i = 0; i < index.count; i += 3) {
        const [a, b, c] = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
        const material = partMat.getX(a);
        // Small lamps count only from the front and from above.
        const light = material === 10 || (material === 6 && (normal.getZ(a) > 0.5 || normal.getY(a) > 0.9));
        const far = (p: number, q: number) => Math.hypot(position.getX(p) - position.getX(q), position.getY(p) - position.getY(q), position.getZ(p) - position.getZ(q)) / 2000;
        if (light || (only === 'large' && Math.max(far(a, b), far(b, c), far(c, a)) > 0.2)) keep.push(a, b, c);
      }
      return new BufferAttribute(new Uint16Array(keep), 1);
    })());
  }

  const all: [part: string, g: InstancedBufferGeometry][] = [];
  /** While a processor without a graphics chip draws a flight, small parts are left out. */
  let whole = true;
  function detail(on: boolean) {
    if (on !== whole) for (const [part, g] of all) g.setIndex(on ? shapes[part].index : pick(part, 'large'));
    whole = on;
  }

  /** The same geometry, but only what gives light. */
  function lamps(part: string, g: InstancedBufferGeometry) {
    const light = new InstancedBufferGeometry();
    light.setIndex(pick(part, 'light'));
    for (const [key, value] of Object.entries(g.attributes)) light.setAttribute(key, value);
    light.instanceCount = g.instanceCount;
    light.boundingSphere = g.boundingSphere;
    return light;
  }

  const places = head.groups.map(([part, , at, size]) => ({ part, rows: new Float32Array(raw, start + at, size) }));
  /** How much room a part takes on the board. */
  const shape = (part: string) => {
    const { position } = shapes[part];
    const size = [0, 1, 2].map((axis) => {
      let [low, high] = [0, 0];
      for (let i = 0; i < position.count; i++) [low, high] = [Math.min(low, position.getComponent(i, axis)), Math.max(high, position.getComponent(i, axis))];
      return (high - low) / 2000;
    });
    return { width: size[0], height: size[1], depth: size[2] };
  };
  const parts = head.groups.map(([part, chunk], i) => {
    const g = many(part, places[i].rows);
    g.boundingSphere = around(chunk);
    return g;
  });
  const lights = parts.map((g, i) => lamps(places[i].part, g)).filter((g) => g.index!.count);

  const strip = new BufferAttribute(new Float32Array([0, 1].flatMap((e) => [-2, -1, 1, 2].flatMap((k) => [e, k, 0]))), 3);
  /** Every straight piece of a trace: both ends (x, north), half its width, its length, and how far its start is from the start of the trace. `last` = the trace ends there. */
  const runs: { x: number; n: number; dx: number; dn: number; wide: number; size: number; s: number; seed: number; avenue: boolean; last: boolean }[] = [];
  const lines = head.lines.map(([chunk, at, size]) => {
    const rows = short([at, size]);
    for (let i = 0; i < size; i += 12) {
      const [x, n] = [rows[i] / 200, rows[i + 1] / 200 + 72];
      const [dx, dn] = [rows[i + 2] / 200 - x, rows[i + 3] / 200 + 72 - n];
      runs.push({ x, n, dx, dn, wide: rows[i + 6] / 20000, size: Math.hypot(dx, dn), s: rows[i + 7] / 100, seed: rows[i + 9] / 32767, avenue: rows[i + 10] > 0, last: i + 12 >= size || rows[i + 21] !== rows[i + 9] });
    }
    const data = new InstancedInterleavedBuffer(rows, 12);
    const g = new InstancedBufferGeometry();
    g.setIndex([0, 1, 4, 1, 5, 4, 1, 2, 5, 2, 6, 5, 2, 3, 6, 3, 7, 6]);
    g.setAttribute('position', strip);
    for (const [i, key] of ['a', 'b', 'c'].entries()) g.setAttribute(key, new InterleavedBufferAttribute(data, 4, i * 4));
    g.instanceCount = size / 12;
    g.boundingSphere = around(chunk);
    return g;
  });

  /** A square from -1 to 1, repeated for every row of `key`. */
  function squares(key: string, rows: InstancedBufferAttribute) {
    const g = new InstancedBufferGeometry();
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute('position', quad);
    g.setAttribute('uv', corners);
    g.setAttribute(key, rows);
    g.instanceCount = rows.count;
    return g;
  }

  const vias = head.vias.map(([chunk, at, size]) => {
    const g = squares('a', new InstancedBufferAttribute(short([at, size]), 4));
    g.boundingSphere = around(chunk);
    return g;
  });

  const [x0, x1, n0] = head.world;
  const n1 = head.plan.edge + 0.35;
  const ground = new BufferGeometry();
  ground.setAttribute('position', new BufferAttribute(new Float32Array([x0, 0, -n0, x1, 0, -n0, x1, 0, -n1, x0, 0, -n1]), 3));
  ground.setIndex([0, 1, 2, 0, 2, 3]);

  const square = new BufferGeometry();
  square.setIndex([0, 1, 2, 0, 2, 3]);
  square.setAttribute('position', quad);
  square.setAttribute('uv', corners);

  return { parts, lights, places, shape, lines, runs, vias, ground, square, many, lamps, detail, squares, plan: head.plan };
}

export type Board = Awaited<ReturnType<typeof loadBoard>>;
