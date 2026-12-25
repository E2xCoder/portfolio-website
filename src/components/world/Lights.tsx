import { useMemo } from 'react';
import { createPortal, useFrame } from '@react-three/fiber';
import { InstancedBufferAttribute, InstancedBufferGeometry, MathUtils, PlaneGeometry, QuadraticBezierCurve3, ShaderMaterial, Vector3 } from 'three';
import { ATTACK, clock, live } from '@/lib/live';
import type { Board } from './board';
import { HITS } from './City';
import { air, dim } from './film';
import { FLOOR } from './path';
import * as glsl from './shaders';
import { add, now, surface, uniforms } from './surface';

/** 1 right after the contact form was sent. */
export const burst = { value: 0 };
/** How far the camera moved in this frame. */
export const move = { value: new Vector3() };

const quad = new PlaneGeometry(2, 2);

function repeat(count: number) {
  const g = new InstancedBufferGeometry();
  g.setIndex(quad.index);
  g.setAttribute('position', quad.attributes.position);
  g.instanceCount = count;
  return g;
}

/** Dust around the camera, which turns into streaks when it flies, and signals that leave the board at its end. */
export function Sparks({ board }: { board: Board }) {
  const { geometry, material } = useMemo(() => {
    const count = 620;
    const geometry = repeat(count);
    geometry.setAttribute('seed', new InstancedBufferAttribute(Float32Array.from({ length: count * 4 }, Math.random), 4));
    const material = new ShaderMaterial({
      uniforms: { ...uniforms, uAround: { value: now.eye }, uMove: move, uEdge: { value: board.plan.edge }, uBurst: burst, uDim: dim, uSize: { value: [1, 1] } },
      vertexShader: glsl.sparkVertex,
      fragmentShader: glsl.sparkFragment,
      ...add,
    });
    return { geometry, material };
  }, [board]);
  useFrame(({ gl }) => {
    material.uniforms.uSize.value = [gl.domElement.width, gl.domElement.height];
  });
  return createPortal(<mesh geometry={geometry} material={material} frustumCulled={false} />, air);
}

const RED = [1, 0.13, 0.07];
const GOLD = [1, 0.7, 0.32];
const mix = MathUtils.lerp;

/** The logins of the simulated attack, and the request that a visitor sends through the hall. */
export function Streaks({ calm }: { calm: boolean }) {
  const { geometry, material, head, tail, way } = useMemo(() => {
    const count = HITS.length + 1;
    const geometry = repeat(count);
    const [head, tail] = [0, 1].map(() => new InstancedBufferAttribute(new Float32Array(count * 4), 4));
    geometry.setAttribute('head', head);
    geometry.setAttribute('tail', tail);
    geometry.setAttribute('hue', new InstancedBufferAttribute(new Float32Array([...HITS.flatMap(() => RED), ...GOLD]), 3));
    return {
      geometry,
      head,
      tail,
      way: new QuadraticBezierCurve3(new Vector3(), new Vector3(0, FLOOR + 1.7, -100), new Vector3(2.35, FLOOR + 2.35, -104.2)),
      material: new ShaderMaterial({ uniforms, vertexShader: glsl.streakVertex, fragmentShader: glsl.streakFragment, ...add }),
    };
  }, []);

  useFrame(() => {
    const { eye } = now;
    HITS.forEach((hit, i) => {
      const t = (clock() - live.attack - i * ATTACK.gap) / ATTACK.flight;
      const on = live.attack && !calm && t > 0 && t < 1.35 && eye.y > -1;
      const at = (f: number) => {
        const k = MathUtils.clamp(f, 0, 1);
        return [mix(eye.x + 1.6 + i * 0.5, hit.x, k), mix(2.4 + (i % 3) * 0.6, hit.y, k) + Math.sin(k * Math.PI) * 0.4, mix(eye.z + 3, hit.z, k)] as const;
      };
      head.setXYZW(i, ...at(t), 0.34);
      tail.setXYZW(i, ...at(t - 0.4), on ? 3 : 0);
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
    head.setXYZW(last, p.x, p.y, p.z, 0.3);
    way.getPoint(trail, p);
    tail.setXYZW(last, p.x, p.y, p.z, on ? 2.4 : 0);
    head.needsUpdate = tail.needsUpdate = true;
    if (on || ask.w > 0.02) now.stir = true;
  });
  return createPortal(<mesh geometry={geometry} material={material} frustumCulled={false} />, air);
}
