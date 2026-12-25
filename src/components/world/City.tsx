import { useEffect, useMemo } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import {
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  DoubleSide,
  Group,
  IcosahedronGeometry,
  InstancedBufferAttribute,
  LinearMipmapLinearFilter,
  MathUtils,
  Matrix4,
  Mesh,
  OrthographicCamera,
  Scene,
  ShaderMaterial,
  TextureLoader,
  Vector3,
  Vector4,
  WebGLRenderTarget,
  type InstancedInterleavedBuffer,
  type InterleavedBufferAttribute,
} from 'three';
import { certificates, projects, skills } from '@/lib/content';
import { ATTACK, clock, live } from '@/lib/live';
import type { Board } from './board';
import { cover, glowing, LIVE } from './film';
import { upright, type View } from './path';
import * as glsl from './shaders';
import { add, ease, now, over, panels, surface, uniforms } from './surface';

type Props = { board: Board; calm: boolean };

const { clamp, smoothstep, lerp } = MathUtils;
const touch = (g: BufferGeometry) => {
  ((g.getAttribute('at') as InterleavedBufferAttribute).data as InstancedInterleavedBuffer).needsUpdate = true;
};

/* ------------------------------------------------------------------ the board */

export function City({ board }: Props) {
  const m = useMemo(() => {
    const part = new ShaderMaterial({ uniforms, vertexShader: glsl.partVertex, fragmentShader: glsl.partFragment });
    return {
      part,
      light: glowing(part),
      trace: new ShaderMaterial({ uniforms, vertexShader: glsl.traceVertex, fragmentShader: glsl.traceFragment }),
      board: new ShaderMaterial({ uniforms, vertexShader: glsl.boardVertex, fragmentShader: glsl.boardFragment }),
      sky: new ShaderMaterial({ uniforms, vertexShader: glsl.skyVertex, fragmentShader: glsl.skyFragment, depthWrite: false }),
      via: new ShaderMaterial({ uniforms, vertexShader: glsl.viaVertex, fragmentShader: glsl.viaFragment, ...over }),
    };
  }, []);
  return (
    <>
      {board.parts.map((g, i) => <mesh key={i} geometry={g} material={m.part} />)}
      {board.lights.map((g, i) => <mesh key={i} layers={LIVE} geometry={g} material={m.light} />)}
      {board.lines.map((g, i) => <mesh key={i} geometry={g} material={m.trace} renderOrder={1} />)}
      <mesh geometry={board.ground} material={m.board} renderOrder={2} frustumCulled={false} />
      <mesh geometry={cover} material={m.sky} renderOrder={3} frustumCulled={false} />
      {board.vias.map((g, i) => <mesh key={i} geometry={g} material={m.via} renderOrder={3} />)}
    </>
  );
}

/* ------------------------------------------------------------------ the name */

/** How far from the middle the turned letters stand, left and right of the visitor. */
const GATE = 2.2;

/** Eight letters that turn into place at the start and turn aside when the visitor flies between them. */
export function Letters({ board, calm }: Props) {
  const gl = useThree((s) => s.gl);
  const { items, shapes, material, light, panel, group } = useMemo(() => {
    const kinds = [...new Set(board.plan.letters.map(([part]) => part))];
    const rows = new Map(kinds.map((kind) => [kind, new Float32Array(board.plan.letters.filter(([part]) => part === kind).length * 6)]));
    const used = new Map(kinds.map((kind) => [kind, 0]));
    const items = board.plan.letters.map(([part, x, lift, scale], i, all) => {
      const at = used.get(part)!;
      used.set(part, at + 6);
      const row = rows.get(part)!;
      row.set([x, lift, 0, 0, scale, 2], at);
      const [word, column] = [i - (i % 4), i % 4];
      // The way leads between the second and the third letter of a word. Both halves move apart until it is wide enough.
      const aside = column < 2 ? -GATE - all[word + 1][1] : GATE - all[word + 2][1];
      return { row, at, x, aside, column, order: Math.abs(column - 1.5) * 0.7 + (word ? 0.5 : 0) };
    });
    const shapes = kinds.map((kind) => board.many(kind, rows.get(kind)!));

    // One flat picture of the name for its mirror image on the board.
    const target = new WebGLRenderTarget(512, 256, { generateMipmaps: true, minFilter: LinearMipmapLinearFilter });
    const flat = new ShaderMaterial({ vertexShader: glsl.partVertex, fragmentShader: 'void main() { gl_FragColor = vec4(1., .82, .55, 1.); }' });
    const stage = new Scene();
    for (const g of shapes) stage.add(Object.assign(new Mesh(g, flat), { frustumCulled: false }));
    const before = gl.getRenderTarget();
    gl.setRenderTarget(target);
    gl.clear();
    gl.render(stage, new OrthographicCamera(-7.3, 7.3, 7.3, 0, -5, 5));
    gl.setRenderTarget(before);

    const back = new Matrix4().makeTranslation(0, 3.65, 0.68).multiply(new Matrix4().makeScale(7.3, 3.65, 1)).invert();
    const material = new ShaderMaterial({ uniforms, defines: { NAME: 1 }, vertexShader: glsl.partVertex, fragmentShader: glsl.partFragment });
    return { items, shapes, panel: { back, map: target.texture, on: 0 }, group: new Group(), material, light: glowing(material) };
  }, [board, gl]);

  useEffect(() => {
    panels.push(panel);
    return () => void panels.splice(panels.indexOf(panel), 1);
  }, [panel]);

  useFrame(() => {
    const { view } = now;
    group.visible = !now.later && now.eye.y > -1 && now.eye.z > -4;
    if (!view || !group.visible) return;
    const go = view.from !== 'home' ? 1 : view.t;
    for (const { row, at, x, aside, column, order } of items) {
      const side = column < 2 ? 1 : -1;
      const come = calm ? 1 : 1 - (1 - clamp((now.age - 0.25 - order * 0.32) / 1.7, 0, 1)) ** 4;
      const away = smoothstep(go, 0.01 + order * 0.012, 0.2 + order * 0.03);
      row[at] = x + away * aside;
      row[at + 3] = side * ((1 - come) * 2.2 + away * 1.5) + (1 - away) * come * (now.mouse.x * 0.1 + Math.sin(now.age * 0.4 + column) * 0.012);
      row[at + 5] = 2.3 + 6 * (1 - come) + away * 3;
    }
    shapes.forEach(touch);
    panel.on = 0.5 * now.open * (1 - go);
  });

  return (
    <primitive object={group}>
      {shapes.map((g, i) => <mesh key={i} geometry={g} material={material} frustumCulled={false} />)}
      {shapes.map((g, i) => <mesh key={i} layers={LIVE} geometry={g} material={light} frustumCulled={false} />)}
    </primitive>
  );
}

/* ------------------------------------------------------------------ the graduation cap */

/** It hangs in the air over its steps and turns a little, also after the visitor's hand. */
export function Hat({ board, calm }: Props) {
  const { row, shape, material, lamps, light } = useMemo(() => {
    const [x, n, height] = board.plan.hat;
    const row = new Float32Array([x, height, -n, 0, 1, 2]);
    const shape = board.many('hat', row);
    const material = new ShaderMaterial({ uniforms, vertexShader: glsl.partVertex, fragmentShader: glsl.partFragment });
    return { row, shape, material, lamps: board.lamps('hat', shape), light: glowing(material) };
  }, [board]);

  useFrame(() => {
    if (now.view?.from !== 'education' && now.view?.next !== 'education') return;
    const [, , height] = board.plan.hat;
    row[1] = height + (calm ? 0 : Math.sin(now.age * 0.9) * 0.05);
    row[3] = (calm ? 0 : Math.sin(now.age * 0.45) * 0.22) + now.mouse.x * 0.25;
    row[5] = 2.6 + (calm ? 0 : Math.sin(now.age * 1.7) * 0.4);
    touch(shape);
  });
  return (
    <>
      <mesh geometry={shape} material={material} frustumCulled={false} />
      <mesh layers={LIVE} geometry={lamps} material={light} frustumCulled={false} />
    </>
  );
}

/* ------------------------------------------------------------------ pictures: certificates on the cards, projects on the displays */

const HEIGHT = 2.08;

export function Pictures({ board, calm }: Props) {
  const invalidate = useThree((s) => s.invalidate);
  const pictures = useMemo(() => {
    const picture = (place: Matrix4, file: string, gain: number, light: (view: View, n: number) => [on: boolean, mirrored: number]) => {
      const map = new TextureLoader().load(file, () => {
        now.stir = true;
        invalidate();
      });
      map.anisotropy = 8;
      const show = { value: 0 };
      const material = new ShaderMaterial({ uniforms: { ...uniforms, uMap: { value: map }, uShow: show, uGain: { value: gain } }, vertexShader: glsl.pictureVertex, fragmentShader: glsl.pictureFragment });
      return { place, show, material, light, panel: { back: place.clone().invert(), map, on: 0 }, power: gain / 2 };
    };
    const stand = (x: number, n: number, turn: number) => new Matrix4().makeRotationY(turn).setPosition(x, 0, -n);
    return [
      ...board.plan.cards.map(([x, n, turn], i) => {
        const { image, size } = certificates[i];
        const wide = Math.min(3.06, (2.42 * size[0]) / size[1]);
        const place = stand(x, n, turn).multiply(new Matrix4().makeTranslation(0, HEIGHT, 0.076)).multiply(new Matrix4().makeScale(wide / 2, (wide * size[1]) / size[0] / 2, 1));
        return picture(place, image, 0.62, (_, at) => [at > n - 15 && at < n + 1, smoothstep(at, n - 15, n - 11) * (1 - smoothstep(at, n - 3, n + 1))]);
      }),
      ...board.plan.show.map(([x, n, turn], i) => {
        const place = stand(x, n, turn).multiply(new Matrix4().makeTranslation(0, 2.98, 0.118)).multiply(new Matrix4().makeScale(4, 2.25, 1));
        const shot = `show${i + 1}`;
        return picture(place, projects[i].image, 2, ({ from, next, t }) => (from === shot ? [t < 0.85, 1 - smoothstep(t, 0.25, 0.5)] : next === shot ? [t > 0.25, smoothstep(t, 0.5, 0.75)] : [false, 0]));
      }),
    ];
  }, [board, invalidate]);

  useEffect(() => {
    panels.push(...pictures.map((p) => p.panel));
    return () => pictures.forEach((p) => panels.splice(panels.indexOf(p.panel), 1));
  }, [pictures]);

  useFrame((_, dt) => {
    // A picture is on while the camera comes towards it, and the board mirrors the closest one.
    for (const p of pictures) {
      const [on, mirrored] = now.view && now.eye.y > -1 ? p.light(now.view, -now.eye.z) : [false, 0];
      p.show.value = calm ? Number(on) : clamp(p.show.value + (on ? dt / 0.9 : -dt / 0.35), 0, 1);
      if (p.show.value !== Number(on)) now.stir = true;
      p.panel.on = on ? smoothstep(p.show.value, 0.1, 0.8) * p.power * mirrored : 0;
    }
  });

  return pictures.map((p, i) => <mesh key={i} geometry={board.square} material={p.material} matrix={p.place} matrixAutoUpdate={false} />);
}

/* ------------------------------------------------------------------ the shield */

const DOME = [0, 63, 13] as const;

/** Where the logins of the simulated attack hit it. In degrees: east of south, above the board. */
export const HITS = [[8, 17], [-4, 13], [24, 13], [12, 28], [32, 8], [15, 15]].map(([a, b]) => {
  const [turn, rise] = [MathUtils.degToRad(a), MathUtils.degToRad(b)];
  return new Vector3(Math.sin(turn) * Math.cos(rise), Math.sin(rise), Math.cos(turn) * Math.cos(rise)).multiplyScalar(DOME[2]).add(new Vector3(DOME[0], 0, -DOME[1]));
});

export function Shield({ calm }: Props) {
  const { geometry, material, light, hits, dead, guard } = useMemo(() => {
    const geometry = new IcosahedronGeometry(DOME[2], 11);
    const { array, count } = geometry.attributes.position;
    const hash = (i: number) => {
      const v = Math.sin(Math.round(array[i * 3] * 50) * 12.9898 + Math.round(array[i * 3 + 1] * 50) * 78.233 + Math.round(array[i * 3 + 2] * 50) * 37.719) * 43758.5453;
      return v - Math.floor(v);
    };
    const corner = new Float32Array(count * 3);
    const cells = new Float32Array(count * 3);
    const middle = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const first = i - (i % 3);
      corner[i * 3 + (i % 3)] = 1;
      cells.set([hash(first), hash(first + 1), hash(first + 2)], i * 3);
      for (let k = 0; k < 3; k++) middle[i * 3 + k] = (array[first * 3 + k] + array[first * 3 + 3 + k] + array[first * 3 + 6 + k]) / 3 - (k === 2 ? DOME[1] : 0);
    }
    geometry.setAttribute('corner', new BufferAttribute(corner, 3));
    geometry.setAttribute('cells', new BufferAttribute(cells, 3));
    geometry.setAttribute('middle', new BufferAttribute(middle, 3));
    geometry.translate(DOME[0], 0, -DOME[1]);
    const hits = HITS.map((p) => new Vector4(p.x, p.y, p.z, 0));
    const dead = Array.from({ length: 12 }, () => new Vector3());
    const guard = { value: 0 };
    const own = { uDome: { value: new Vector3(...DOME) }, uHit: { value: hits }, uDead: { value: dead }, uGuard: guard };
    const material = new ShaderMaterial({ uniforms: { ...uniforms, ...own }, vertexShader: glsl.shieldVertex, fragmentShader: glsl.shieldFragment, side: DoubleSide, ...add });
    return { geometry, hits, dead, guard, material, light: glowing(material) };
  }, []);

  useFrame(() => {
    // The packets of the avenue, counted as in Lights.tsx.
    let n = 0;
    for (let i = 0; i < 12; i++) {
      const seed = (i * 5 + 3) / 64;
      const gap = 11 + seed * 7;
      const run = surface.uTime.value * (7.5 + seed * 2) + seed * 700;
      const id = Math.floor(run / gap);
      const x = (i - 5.5) * 1.25;
      if ((id * 7 + (i * 5 + 3) * 11) % 17 < 4 && run - id * gap < 10) dead[n++].set(x, Math.sqrt(DOME[2] ** 2 - x * x) - DOME[1], run - id * gap);
    }
    if (n < 12) dead[n].z = -1;

    if (!live.attack) return;
    const t = calm ? 20 : clock() - live.attack;
    if (now.quiet && t < 5.5) now.stir = true;
    hits.forEach((hit, i) => {
      const age = t - i * ATTACK.gap - ATTACK.flight;
      hit.w = age < 6 ? age : 0;
    });
    const done = t - ATTACK.tries * ATTACK.gap - ATTACK.flight + 0.35;
    guard.value = done > 0 ? smoothstep(done, 0, 0.25) * (0.3 + 0.7 * Math.exp(-done * 1.1)) * (1 - smoothstep(done, 6, 9)) : 0;
  });
  return (
    <>
      <mesh geometry={geometry} material={material} renderOrder={7} />
      <mesh layers={LIVE} geometry={geometry} material={light} />
    </>
  );
}

/* ------------------------------------------------------------------ skill chips */

/** How far a chip comes up under the cursor. */
const LIFT = 0.45;

function names(done: () => void) {
  const w = 512;
  const h = 160;
  const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h * skills.length });
  const texture = new CanvasTexture(canvas);
  texture.anisotropy = 4;
  const draw = () => {
    const ink = canvas.getContext('2d')!;
    const { fontFamily } = getComputedStyle(document.body);
    ink.fillStyle = '#000';
    ink.fillRect(0, 0, canvas.width, canvas.height);
    ink.fillStyle = '#fff';
    ink.textAlign = 'center';
    ink.textBaseline = 'middle';
    skills.forEach((name, i) => {
      ink.font = `600 96px ${fontFamily}`;
      const fit = Math.min(1, (w * 0.94) / ink.measureText(name).width);
      ink.font = `600 ${96 * fit}px ${fontFamily}`;
      ink.fillText(name, w / 2, h * (i + 0.54));
    });
    texture.needsUpdate = true;
    done();
  };
  draw();
  document.fonts.ready.then(draw);
  return texture;
}

export function Chips({ board }: Props) {
  const invalidate = useThree((s) => s.invalidate);
  const tall = useThree(({ size }) => upright(size.width / size.height));
  const { rows, heat, chip, chipMaterial, plate, shadow, label, light } = useMemo(() => {
    const count = skills.length;
    const rows = new Float32Array(count * 6);
    const tags = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) {
      const row = Math.floor(i / (tall ? 2 : 4));
      const x = tall ? (i % 2 ? 2.15 : -2.15) : [-8.3, -4.5, 4.5, 8.3][i % 4];
      const n = board.plan.skill + (tall ? 9.4 - row * 3 : 4.6 - row * 3.05);
      rows.set([x, 0, -n, 0, 1, i / count], i * 6);
      tags.set([x, -n, i, i], i * 4);
    }
    const heat = { value: new Array<number>(count).fill(0) };
    const more = { uMap: { value: names(invalidate) }, uRows: { value: count }, uHeat: heat };
    const flat = (uShadow: number) =>
      new ShaderMaterial({ uniforms: { ...uniforms, ...more, uShadow: { value: uShadow } }, defines: { COUNT: count, LIFT }, vertexShader: glsl.labelVertex, fragmentShader: glsl.labelFragment, ...over });
    const label = flat(0);
    return {
      rows,
      heat,
      chip: board.many('soic', rows),
      chipMaterial: new ShaderMaterial({ uniforms, vertexShader: glsl.partVertex, fragmentShader: glsl.partFragment }),
      plate: board.squares('at', new InstancedBufferAttribute(tags, 4)),
      shadow: flat(1),
      label,
      light: glowing(label),
    };
  }, [board, tall, invalidate]);

  useFrame((_, dt) => {
    if (now.view?.next !== 'skills' && now.view?.from !== 'skills') return;
    const hand = surface.uHand.value;
    for (let i = 0; i < skills.length; i++) {
      const hot = hand.w > 0.1 && Math.abs(hand.x - rows[i * 6]) < 1.7 && Math.abs(hand.z - rows[i * 6 + 2]) < 1.35;
      heat.value[i] = lerp(heat.value[i], hot ? 1 : 0, ease(hot ? 16 : 5, dt));
      rows[i * 6 + 1] = now.rest ? 0 : heat.value[i] * LIFT;
    }
    touch(chip);
  });

  return (
    <>
      <mesh geometry={plate} material={shadow} renderOrder={4} frustumCulled={false} />
      <mesh geometry={chip} material={chipMaterial} frustumCulled={false} />
      <mesh geometry={plate} material={label} renderOrder={6} frustumCulled={false} />
      <mesh layers={LIVE} geometry={plate} material={light} frustumCulled={false} />
    </>
  );
}
