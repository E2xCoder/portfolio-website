import { useMemo } from 'react';
import { CanvasTexture, CylinderGeometry, InstancedBufferAttribute, InstancedBufferGeometry, RepeatWrapping, ShaderMaterial } from 'three';
import { projects, skills } from '@/lib/content';
import type { Board } from './board';
import * as glsl from './shaders';
import { over, uniforms } from './surface';

/** What stands on the chips, coils and capacitors, and next to them on the board. */
const NAMES = [...projects.map((p) => p.title), ...skills].slice(0, 16);
/** The letters that engineers print next to a part. */
const SIGNS: Record<string, string> = { qfp: 'U', soic: 'U', bga: 'U', canS: 'C', canM: 'C', canL: 'C', coil: 'L', sink: 'H', crystal: 'Y', led: 'D' };
/** Width of the print on top of a chip, and how high that is. */
const TOPS: Record<string, [width: number, height: number]> = { qfp: [2.5, 0.52], soic: [2.4, 0.54], bga: [2.3, 0.46] };

const paint = (width: number, height: number, draw: (ink: CanvasRenderingContext2D, font: string) => void) => {
  const canvas = Object.assign(document.createElement('canvas'), { width, height });
  const texture = new CanvasTexture(canvas);
  texture.anisotropy = 8;
  const redraw = () => {
    const ink = canvas.getContext('2d')!;
    ink.setTransform(1, 0, 0, 1, 0, 0);
    ink.fillStyle = '#000';
    ink.fillRect(0, 0, width, height);
    ink.fillStyle = ink.strokeStyle = '#fff';
    ink.textBaseline = 'middle';
    draw(ink, getComputedStyle(document.body).fontFamily);
    texture.needsUpdate = true;
  };
  redraw();
  document.fonts.ready.then(redraw);
  return texture;
};

/** 16 chips in the upper half, 64 short marks in the lower one. */
const sheet = (marks: string[]) =>
  paint(1024, 1024, (ink, font) => {
    NAMES.forEach((name, i) => {
      const [x, y] = [(i % 4) * 256, Math.floor(i / 4) * 128];
      ink.textAlign = 'left';
      ink.font = `600 40px ${font}`;
      ink.font = `600 ${40 * Math.min(1, 216 / ink.measureText(name).width)}px ${font}`;
      ink.fillText(name, x + 20, y + 52);
      ink.font = `500 21px ${font}`;
      ink.fillText(`EE ${String(i + 1).padStart(2, '0')}  Berlin`, x + 20, y + 91);
      ink.beginPath();
      ink.arc(x + 226, y + 24, 8, 0, 7);
      ink.fill();
    });
    ink.textAlign = 'center';
    marks.forEach((mark, i) => {
      ink.font = `600 ${mark.length > 4 ? 34 : 46}px ${font}`;
      ink.fillText(mark, (i % 8) * 128 + 64, 512 + Math.floor(i / 8) * 64 + 34);
    });
  });

/** The black coat of a capacitor, once for the front and once for the back. */
const coat = () => {
  const texture = paint(1024, 512, (ink, font) => {
    for (const x of [0, 512]) {
      ink.fillRect(x + 418, 0, 62, 512);
      ink.textAlign = 'left';
      ink.font = `700 104px ${font}`;
      ink.fillText('4700', x + 108, 176);
      ink.font = `600 58px ${font}`;
      ink.fillText('µF  35 V', x + 112, 262);
      ink.font = `500 34px ${font}`;
      ink.fillText('105 °C', x + 112, 338);
      ink.fillRect(x + 112, 396, 236, 5);
    }
    ink.fillStyle = '#000';
    for (const x of [0, 512]) for (let y = 40; y < 512; y += 86) ink.fillRect(x + 434, y, 30, 8);
  });
  texture.wrapS = RepeatWrapping;
  return texture;
};

export function Prints({ board }: { board: Board }) {
  const { labels, ink, coats, skin } = useMemo(() => {
    const places: number[] = [];
    const marks = ['16.000'];
    const count: Record<string, number> = {};
    const spots = board.places.filter(({ part }) => SIGNS[part]);
    for (const { part, rows } of spots) {
      const { width, depth } = board.shape(part);
      for (let i = 0; i < rows.length; i += 6) {
        const [x, lift, z, turn, scale] = rows.subarray(i, i + 5);
        const top = TOPS[part];
        const name = (at: number[], turn: number, wide: number, upright: number) => {
          const cell = (count.name = (count.name ?? 0) + 1) % NAMES.length;
          places.push(...at, turn, wide * scale, (wide / 2) * scale, (cell % 4) / 4, 1 - (Math.floor(cell / 4) + 1) / 8, 0.25, 0.125, upright ? 0.35 : 0.5, upright);
        };
        const sign = SIGNS[part];
        const number = (count[sign] = (count[sign] ?? 0) + 1);
        if (top) name([x, lift + top[1] * scale, z], turn, top[0], 0);
        // What stands beside the street shows its side to it. The ink on metal is dark.
        const side = (-Math.sign(x) * Math.PI) / 2;
        if (part === 'coil' && Math.abs(x) > 7) name([x - Math.sign(x) * 1.156 * scale, 0.66 * scale, z], side, 1.9, 1);
        if (part === 'coil' && Math.abs(x) < 7) name([x, 0.66 * scale, z + 1.216 * scale], 0, 1.9, 1);
        if (part === 'crystal') places.push(x - Math.sign(x) * 0.606 * scale, 0.5 * scale, z, side, 1.5 * scale, 0.75 * scale, 0, 0.5 - 1 / 16, 0.125, 0.0625, -0.8, 1);
        // Next to the part, on the side of the visitor.
        const text = sign + (((number - 1) % 12) + 1);
        const at = marks.includes(text) ? marks.indexOf(text) : marks.push(text) - 1;
        const across = Math.abs(Math.sin(turn)) > 0.7;
        const [w, d] = [(across ? depth : width) * scale, (across ? width : depth) * scale];
        if (at < 64) places.push(x - w / 2 + 0.3, 0.036, z + d / 2 + 0.17, 0, 0.62, 0.31, (at % 8) / 8, 0.5 - (Math.floor(at / 8) + 1) / 16, 0.125, 0.0625, 0.8, 0);
      }
    }
    const data = new Float32Array(places);
    const row = (from: number) => new InstancedBufferAttribute(Float32Array.from({ length: data.length / 3 }, (_, i) => data[Math.floor(i / 4) * 12 + from + (i % 4)]), 4);
    const labels = board.squares('at', row(0));
    labels.setAttribute('box', row(4));
    labels.setAttribute('more', row(8));

    const coats = (['canS', 'canM', 'canL'] as const).flatMap((part) => {
      const [r, h] = { canS: [0.62, 1.5], canM: [0.95, 2.5], canL: [1.25, 3.7] }[part];
      const tube = new CylinderGeometry(r * 1.005, r * 1.005, h - 0.86, 40, 1, true, -Math.PI / 2).translate(0, (h - 0.86) / 2 + 0.68, 0);
      const rows = new Float32Array(board.places.filter((p) => p.part === part).flatMap((p) => [...p.rows]));
      const g = new InstancedBufferGeometry();
      g.setIndex(tube.index);
      for (const key of ['position', 'normal', 'uv']) g.setAttribute(key, tube.getAttribute(key));
      g.setAttribute('at', new InstancedBufferAttribute(Float32Array.from({ length: (rows.length / 6) * 4 }, (_, i) => rows[Math.floor(i / 4) * 6 + (i % 4)]), 4));
      g.setAttribute('more', new InstancedBufferAttribute(Float32Array.from({ length: (rows.length / 6) * 2 }, (_, i) => rows[Math.floor(i / 2) * 6 + 4 + (i % 2)]), 2));
      g.instanceCount = rows.length / 6;
      return g;
    });
    return {
      labels,
      coats,
      ink: new ShaderMaterial({ uniforms: { ...uniforms, uMap: { value: sheet(marks.slice(0, 64)) } }, vertexShader: glsl.printVertex, fragmentShader: glsl.printFragment, ...over }),
      skin: new ShaderMaterial({ uniforms: { ...uniforms, uMap: { value: coat() } }, vertexShader: glsl.coatVertex, fragmentShader: glsl.coatFragment }),
    };
  }, [board]);
  return (
    <>
      {coats.map((g, i) => <mesh key={i} geometry={g} material={skin} frustumCulled={false} />)}
      <mesh geometry={labels} material={ink} renderOrder={4} frustumCulled={false} />
    </>
  );
}
