import { useMemo } from 'react';
import { createPortal, useFrame } from '@react-three/fiber';
import { DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, MathUtils, PlaneGeometry, QuadraticBezierCurve3, ShaderMaterial, Vector3 } from 'three';
import { ATTACK, clock, live } from '@/lib/live';
import type { Board } from './board';
import { HITS } from './City';
import { air, glowing, LIVE, MOVING, picture, size } from './film';
import { FLOOR } from './path';
import * as glsl from './shaders';
import { add, chance, now, surface, uniforms } from './surface';

/** 1 right after the contact form was sent. */
export const burst = { value: 0 };
/** How far the camera moved in this frame. */
export const move = { value: new Vector3() };

const quad = new PlaneGeometry(2, 2);
/** The same from 0 to 1 along x. */
const strip = new PlaneGeometry(1, 2).translate(0.5, 0, 0);

function repeat(count: number, quad = strip) {
  const g = new InstancedBufferGeometry();
  g.setIndex(quad.index);
  g.setAttribute('position', quad.attributes.position);
  g.instanceCount = count;
  return g;
}

/** Length of the trail behind a packet, also in its shader. */
const TAIL = 4;

/** Lit threads: where each one begins and ends, its colour and half its width. */
function threads(count: number, defines?: object) {
  const geometry = repeat(count);
  const [from, to, hue] = ['from', 'to', 'hue'].map((key) => {
    const rows = new InstancedBufferAttribute(new Float32Array(count * 4), 4).setUsage(DynamicDrawUsage);
    geometry.setAttribute(key, rows);
    return rows;
  });
  const material = new ShaderMaterial({ uniforms: { ...uniforms, uSize: size }, defines: { ...defines }, vertexShader: glsl.packetVertex, fragmentShader: glsl.packetFragment, ...add });
  return { geometry, material, from, to, hue };
}

/** Packets of light that run along the traces. The shield counts those of the avenue the same way. */
export function Packets({ board }: { board: Board }) {
  const { geometry, material, light, from, to, hue } = useMemo(() => {
    const all = threads(1500);
    return { ...all, light: glowing(all.material) };
  }, []);

  useFrame(() => {
    const time = surface.uTime.value;
    const north = -now.eye.z;
    let i = 0;
    if (now.eye.y > -1.2)
      for (const { x, n, dx, dn, wide, size, s, seed, avenue, last } of board.runs) {
        if (Math.max(n, n + dn) < north - 3 || Math.min(n, n + dn) > north + 80) continue;
        const gap = avenue ? 11 + seed * 7 : 12 + seed * 22;
        const run = time * (avenue ? 7.5 + seed * 2 : 3 + ((seed * 97) % 1) * 3) + seed * 700 - s;
        for (let id = Math.ceil((run - size - TAIL) / gap); id * gap <= run && i < from.count; id++) {
          const head = run - id * gap;
          const kind = (((id * 7 + Math.round(seed * 64) * 11) % 17) + 17) % 17;
          const bad = avenue && kind < 4;
          const [a, b] = [Math.max(head - TAIL, 0), Math.min(head, size, bad ? -s : size)];
          if (b <= a) continue;
          from.setXYZW(i, x + (dx * a) / size, 0.034, -n - (dn * a) / size, head - a);
          to.setXYZW(i, x + (dx * b) / size, 0.034, -n - (dn * b) / size, head - b);
          const [r, g, blue] = bad ? [1, 0.07, 0.04] : kind < 7 ? [0.2, 0.5, 1] : [1, 0.58, 0.2];
          // At the end of a trace the light goes out behind its head.
          const power = (avenue ? 1 : 0.6) * (last && !avenue ? Math.max(1 - (head - size), 0) : 1);
          hue.setXYZW(i++, r * power, g * power, blue * power, wide);
        }
      }
    geometry.instanceCount = i;
    for (const rows of [from, to, hue]) {
      rows.clearUpdateRanges();
      rows.addUpdateRange(0, i * 4);
      rows.needsUpdate = true;
    }
  });
  return (
    <>
      <mesh layers={MOVING} geometry={geometry} material={material} renderOrder={5} frustumCulled={false} />
      <mesh layers={LIVE} geometry={geometry} material={light} frustumCulled={false} />
    </>
  );
}

/** Dust around the camera, which turns into streaks when it flies, and signals that leave the board at its end. */
export function Sparks({ board }: { board: Board }) {
  const { geometry, material } = useMemo(() => {
    const count = 620;
    const geometry = repeat(count, quad);
    geometry.setAttribute('seed', new InstancedBufferAttribute(Float32Array.from({ length: count * 4 }, chance(7)), 4));
    const material = new ShaderMaterial({
      uniforms: { ...uniforms, uAround: { value: now.eye }, uMove: move, uEdge: { value: board.plan.edge }, uBurst: burst, uDim: picture.uDim, uSize: size },
      vertexShader: glsl.sparkVertex,
      fragmentShader: glsl.sparkFragment,
      ...add,
    });
    return { geometry, material };
  }, [board]);
  return createPortal(<mesh geometry={geometry} material={material} frustumCulled={false} />, air);
}

const RED = [1, 0.13, 0.07] as const;
const GOLD = [1, 0.7, 0.32] as const;
const mix = MathUtils.lerp;

/** The logins of the simulated attack, and the request that a visitor sends through the hall. */
export function Streaks({ calm }: { calm: boolean }) {
  const { geometry, material, from, to, hue, way } = useMemo(
    () => ({ ...threads(HITS.length + 1, { FLY: 1 }), way: new QuadraticBezierCurve3(new Vector3(), new Vector3(0, FLOOR + 1.7, -100), new Vector3(2.35, FLOOR + 2.35, -104.2)) }),
    [],
  );

  useFrame(() => {
    const { eye } = now;
    HITS.forEach((hit, i) => {
      const t = (clock() - live.attack - i * ATTACK.gap) / ATTACK.flight;
      const on = live.attack && !calm && t > 0 && t < 1.35 && eye.y > -1;
      const at = (f: number) => {
        const k = MathUtils.clamp(f, 0, 1);
        return [mix(eye.x + 1.6 + i * 0.5, hit.x, k), mix(2.4 + (i % 3) * 0.6, hit.y, k) + Math.sin(k * Math.PI) * 0.4, mix(eye.z + 3, hit.z, k)] as const;
      };
      to.setXYZ(i, ...at(t));
      from.setXYZ(i, ...at(t - 0.4));
      hue.setXYZW(i, ...RED, on ? 0.06 : 0);
    });

    // To the server, wait there for the answer, and back.
    const last = HITS.length;
    const ask = surface.uAsk.value;
    const age = clock() - live.asked;
    const back = live.answered ? clock() - Math.max(live.answered, live.asked + 1.1) : 0;
    const on = live.asked > 0 && !calm && back < 0.95 && eye.y < -1;
    way.v0.set(eye.x * 0.5, FLOOR + 1.1, eye.z - 1.6);
    const go = (t: number) => MathUtils.smootherstep(t, 0, 1);
    const f = back > 0 ? 1 - go(back / 0.9) : go(age / 0.95);
    const trail = back > 0 ? 1 - go(back / 0.9 - 0.16) : go(age / 0.95 - 0.16);
    const p = way.getPoint(f);
    ask.set(p.x, p.y, p.z, on ? 1 + (f === 1 ? Math.sin(age * 18) * 0.4 : 0) : ask.w * 0.9);
    to.setXYZ(last, p.x, p.y, p.z);
    way.getPoint(trail, p);
    from.setXYZ(last, p.x, p.y - 0.01, p.z);
    hue.setXYZW(last, ...GOLD, on ? 0.05 : 0);
    from.needsUpdate = to.needsUpdate = hue.needsUpdate = true;
    if (now.quiet && (on || ask.w > 0.02)) now.stir = true;
  });
  return createPortal(<mesh geometry={geometry} material={material} frustumCulled={false} />, air);
}
