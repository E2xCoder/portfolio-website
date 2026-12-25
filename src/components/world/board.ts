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
    return g;
  }

  const parts = head.groups.map(([part, chunk, at, size]) => {
    const g = many(part, new Float32Array(raw, start + at, size));
    g.boundingSphere = around(chunk);
    return g;
  });

  const strip = new BufferAttribute(new Float32Array([0, 1].flatMap((e) => [-2, -1, 1, 2].flatMap((k) => [e, k, 0]))), 3);
  const lines: InstancedBufferGeometry[] = [];
  const glows: InstancedBufferGeometry[] = [];
  for (const [chunk, at, size, avenue] of head.lines) {
    const data = new InstancedInterleavedBuffer(short([at, size]), 12);
    const ribbon = (count: number) => {
      const g = new InstancedBufferGeometry();
      g.setIndex([0, 1, 4, 1, 5, 4, 1, 2, 5, 2, 6, 5, 2, 3, 6, 3, 7, 6]);
      g.setAttribute('position', strip);
      for (const [i, key] of ['a', 'b', 'c'].entries()) g.setAttribute(key, new InterleavedBufferAttribute(data, 4, i * 4));
      g.instanceCount = count;
      g.boundingSphere = around(chunk);
      return g;
    };
    lines.push(ribbon(size / 12));
    if (avenue) glows.push(ribbon(avenue));
  }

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

  return { parts, lines, glows, vias, ground, square, many, squares, plan: head.plan };
}

export type Board = Awaited<ReturnType<typeof loadBoard>>;
