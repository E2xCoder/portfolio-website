import { useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import {
  BackSide,
  BoxGeometry,
  CanvasTexture,
  DataTexture,
  FloatType,
  Group,
  IcosahedronGeometry,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  MathUtils,
  PlaneGeometry,
  RedFormat,
  ShaderMaterial,
  TubeGeometry,
  Vector3,
  type BufferGeometry,
} from 'three';
import { live } from '@/lib/live';
import { SIZES, step, weight } from '@/lib/mind';
import type { Board } from './board';
import { COPY, down, FLOOR, MIND, up } from './path';
import { glowing, LIVE, MOVING } from './film';
import * as glsl from './shaders';
import { add, ease, glass, now, pane, uniforms } from './surface';

type Props = { board: Board; calm: boolean };

/** Draws `shape` once for every row. */
function repeat(shape: BufferGeometry, rows: Record<string, { data: Float32Array; size: number }>) {
  const g = new InstancedBufferGeometry();
  g.setIndex(shape.index);
  for (const [key, value] of Object.entries(shape.attributes)) g.setAttribute(key, value);
  for (const [key, { data, size }] of Object.entries(rows)) {
    g.setAttribute(key, new InstancedBufferAttribute(data, size));
    g.instanceCount = data.length / size;
  }
  return g;
}

/* ------------------------------------------------------------------ the tunnels and the hall of servers */

export function Tunnels() {
  const tubes = useMemo(() => {
    const tube = (way: typeof up, place = new Vector3()) => ({
      group: Object.assign(new Group()).translateX(place.x).translateY(place.y).translateZ(place.z),
      geometry: new TubeGeometry(way, 90, 3, 48),
      material: new ShaderMaterial({ uniforms: { ...uniforms, uLength: { value: way.getLength() } }, vertexShader: glsl.tubeVertex, fragmentShader: glsl.tubeFragment, side: BackSide }),
    });
    return [tube(down), tube(up), tube(up, COPY)];
  }, []);
  useFrame(() => {
    // The first two run through the same place, so only one of them is there at a time.
    const n = -now.eye.z;
    tubes[0].group.visible = !now.later && n < 90;
    tubes[1].group.visible = now.later && n < 90;
    tubes[2].group.visible = !now.later && n > 90;
  });
  return tubes.map(({ group, geometry, material }, i) => (
    <primitive key={i} object={group}>
      <mesh geometry={geometry} material={material} frustumCulled={false} />
    </primitive>
  ));
}

const HALL = { from: 83.2, racks: 15, step: 2.06, side: 3.1 };
const HALL_END = HALL.from + HALL.racks * HALL.step + 1.4;

export function Hall({ board }: Props) {
  const { group, shapes, solid, mirror, lamps, lights, ground, floor } = useMemo(() => {
    const racks: Record<string, number[]> = { rackA: [], rackB: [] };
    for (let i = 0; i < HALL.racks; i++)
      for (const side of [-1, 1]) {
        const n = HALL.from + 1.4 + i * HALL.step;
        racks[(i + (side > 0 ? 1 : 0)) % 2 ? 'rackA' : 'rackB'].push(side * HALL.side, FLOOR, -n, (-side * Math.PI) / 2, 1, (i * 2 + side) / 40 + 0.1);
      }
    const bays = Array.from({ length: 8 }, (_, i) => [0, FLOOR, -(HALL.from + 1.8 + i * 4), 0, 1, i / 9]).flat();
    const doors = [HALL.from, HALL_END].flatMap((n) => [0, FLOOR, -n, 0, 1, 0.5]);
    const parts: [string, number[]][] = [...Object.entries(racks), ['bay', bays], ['door', doors]];
    const paint = (uFlip: number) =>
      new ShaderMaterial({ uniforms: { ...uniforms, uFlip: { value: uFlip } }, defines: { HALL: 1 }, vertexShader: glsl.partVertex, fragmentShader: glsl.partFragment, ...(uFlip && { side: BackSide }) });
    const shapes = parts.map(([part, rows]) => board.many(part, new Float32Array(rows)));
    const [solid, mirror] = [paint(0), paint(1)];
    return {
      group: new Group(),
      shapes,
      solid,
      mirror,
      lamps: shapes.map((g, i) => board.lamps(parts[i][0], g)),
      lights: [glowing(solid), glowing(mirror)],
      ground: new PlaneGeometry(9.2, HALL_END - 72).rotateX(-Math.PI / 2).translate(0, FLOOR, -(HALL_END + 72) / 2),
      floor: new ShaderMaterial({ uniforms, defines: { HALL: 1 }, vertexShader: glsl.boardVertex, fragmentShader: glsl.floorFragment, ...glass }),
    };
  }, [board]);
  useFrame(() => {
    group.visible = !now.later && now.eye.y < 1 && now.eye.z < -56 && -now.eye.z < HALL_END + 1;
  });
  return (
    <primitive object={group}>
      {shapes.map((g, i) => <mesh key={i} geometry={g} material={solid} frustumCulled={false} />)}
      {shapes.map((g, i) => <mesh key={i} geometry={g} material={mirror} frustumCulled={false} renderOrder={1} />)}
      <mesh geometry={ground} material={floor} renderOrder={2} frustumCulled={false} />
      {lights.map((m, k) => lamps.map((g, i) => <mesh key={`${k}${i}`} layers={LIVE} geometry={g} material={m} frustumCulled={false} />))}
    </primitive>
  );
}

/* ------------------------------------------------------------------ the neural network */

const START = [0, 64, 96, 112];
const COUNT = 122;

/** Every layer faces the place where the visitor stands. */
const TURN = MIND.layers.map(([x, n]) => -Math.atan2(x, n - 119));

/** Place of every input, neuron and digit. */
const places = (() => {
  const ring = (count: number, r: number, from = 0) => Array.from({ length: count }, (_, i) => [Math.sin((i / count) * 2 * Math.PI + from) * r, Math.cos((i / count) * 2 * Math.PI + from) * r]);
  const flat = [Array.from({ length: 64 }, (_, i) => [((i % 8) - 3.5) * 0.47, (3.5 - Math.floor(i / 8)) * 0.47]), [...ring(12, 1.6), ...ring(20, 2.7)], ring(16, 2.2), ring(10, 2.75)];
  return flat.flatMap((layer, i) => {
    const [east, north] = MIND.layers[i];
    return layer.map(([x, y]) => [east + x * Math.cos(TURN[i]), MIND.height + y, -north - x * Math.sin(TURN[i])]);
  });
})();

function numerals() {
  const size = 160;
  const canvas = Object.assign(document.createElement('canvas'), { width: size * 10, height: size });
  const texture = new CanvasTexture(canvas);
  texture.anisotropy = 4;
  const draw = () => {
    const ink = canvas.getContext('2d')!;
    ink.fillStyle = '#000';
    ink.fillRect(0, 0, canvas.width, size);
    ink.fillStyle = '#fff';
    ink.textAlign = 'center';
    ink.textBaseline = 'middle';
    ink.font = `600 ${size * 0.66}px ${getComputedStyle(document.body).fontFamily}`;
    for (let i = 0; i < 10; i++) ink.fillText(String(i), size * (i + 0.5), size * 0.54);
    texture.needsUpdate = true;
  };
  draw();
  document.fonts.ready.then(draw);
  return texture;
}

export function Mind({ calm }: Props) {
  const { group, values, shown, act, meshes } = useMemo(() => {
    const digits = numerals();
    const values = new Float32Array(COUNT);
    const act = new DataTexture(values, COUNT, 1, RedFormat, FloatType);
    act.needsUpdate = true;
    const own = (layer: number) => ({ ...uniforms, uAct: { value: act }, uMap: { value: digits }, uTurn: { value: TURN[layer] } });
    const rows = (layers: number[]) => ({ data: new Float32Array(layers.flatMap((l) => Array.from({ length: SIZES[l] }, (_, i) => [...places[START[l] + i], START[l] + i]).flat())), size: 4 });

    // Every link starts with the value of its source, so only strong links between active neurons light up.
    const a: number[] = [];
    const b: number[] = [];
    SIZES.slice(0, 3).forEach((size, l) => {
      const all = Array.from({ length: size * SIZES[l + 1] }, (_, i) => weight(l, Math.floor(i / SIZES[l + 1]), i % SIZES[l + 1]));
      const top = [...all].map(Math.abs).sort((x, y) => y - x)[Math.floor(all.length * 0.04)];
      all.forEach((w, i) => {
        const [from, to] = [START[l] + Math.floor(i / SIZES[l + 1]), START[l + 1] + (i % SIZES[l + 1])];
        a.push(...places[from], from);
        b.push(...places[to], MathUtils.clamp(w / top, -1, 1));
      });
    });
    const quad = new PlaneGeometry(2, 2);
    // Links and digits are nothing but light.
    const meshes: { geometry: BufferGeometry; material: ShaderMaterial; layers?: number; look?: object }[] = [
        { geometry: new PlaneGeometry(60, 60).translate(MIND.mouth[0], MIND.height, -MIND.mouth[1]), material: new ShaderMaterial({ uniforms, vertexShader: glsl.pictureVertex, fragmentShader: glsl.mouthFragment }) },
        { geometry: repeat(new BoxGeometry(0.4, 0.4, 0.1), { at: rows([0]) }), material: new ShaderMaterial({ uniforms: own(0), vertexShader: glsl.tileVertex, fragmentShader: glsl.tileFragment }) },
        { geometry: repeat(new IcosahedronGeometry(1, 3), { at: rows([1, 2]) }), material: new ShaderMaterial({ uniforms: own(1), vertexShader: glsl.nodeVertex, fragmentShader: glsl.nodeFragment }) },
        { geometry: repeat(quad, { a: { data: new Float32Array(a), size: 4 }, b: { data: new Float32Array(b), size: 4 } }), material: new ShaderMaterial({ uniforms: own(1), vertexShader: glsl.linkVertex, fragmentShader: glsl.linkFragment, ...add }), layers: MOVING },
        { geometry: repeat(quad, { at: rows([3]) }), material: new ShaderMaterial({ uniforms: own(3), vertexShader: glsl.digitVertex, fragmentShader: glsl.digitFragment, ...glass }), layers: MOVING, look: pane },
    ];
    return { group: new Group(), values, act, shown: SIZES.map((n) => new Float32Array(n)), meshes: [...meshes, ...meshes.map(({ geometry, material, look }) => ({ geometry, material: glowing(material, look), layers: LIVE }))] };
  }, []);

  useFrame((_, dt) => {
    group.visible = !now.later && now.eye.y < -6;
    if (!group.visible) return;
    // Every layer is calculated from what the layer before it shows, so the light runs through the network.
    const k = calm ? 1 : ease(9, Math.min(dt, 0.05));
    shown.forEach((layer, l) => {
      const goal = l ? step(l - 1, shown[l - 1]) : live.input;
      layer.forEach((v, i) => {
        layer[i] = v + (goal[i] - v) * k;
        if (now.quiet && Math.abs(goal[i] - layer[i]) > 0.02) now.stir = true;
        values[START[l] + i] = l === 1 || l === 2 ? 1 - Math.exp(-layer[i] / 3) : layer[i];
      });
    });
    act.needsUpdate = true;
  });

  return (
    <primitive object={group}>
      {meshes.map(({ geometry, material, layers }, i) => <mesh key={i} geometry={geometry} material={material} layers={layers} frustumCulled={false} renderOrder={i} />)}
    </primitive>
  );
}
