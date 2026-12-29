'use client';

import { useCallback, useEffect, useRef, useState, type PointerEvent } from 'react';
import { live } from '@/lib/live';
import { read, samples, shrink, type Stroke } from '@/lib/mind';

const ORDER = [7, 3, 5, 2, 8, 4, 9, 6, 0, 1];

/** Draws only the first part of the strokes, `share` from 0 to 1. */
function part(strokes: Stroke[], share: number) {
  const lengths = strokes.map((s) => s.slice(1).reduce((sum, p, i) => sum + Math.hypot(p[0] - s[i][0], p[1] - s[i][1]), 0));
  let left = lengths.reduce((a, b) => a + b, 0) * share;
  const out: Stroke[] = [];
  for (const s of strokes) {
    if (left <= 0) break;
    const line = [s[0]];
    for (let i = 1; i < s.length && left > 0; i++) {
      const d = Math.hypot(s[i][0] - s[i - 1][0], s[i][1] - s[i - 1][1]);
      const k = Math.min(1, left / (d || 1));
      line.push([s[i - 1][0] + (s[i][0] - s[i - 1][0]) * k, s[i - 1][1] + (s[i][1] - s[i - 1][1]) * k]);
      left -= d;
    }
    out.push(line);
  }
  return out;
}

/** A pad to draw a digit on. The network in the 3D world reads it. Until someone draws, it shows examples. */
export default function Pad() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const small = useRef<CanvasRenderingContext2D>(null);
  const strokes = useRef<Stroke[]>([]);
  const drawing = useRef(false);
  const [mine, setMine] = useState(false);
  const [example, setExample] = useState(0);
  const [answer, setAnswer] = useState<ReturnType<typeof read>>();

  const show = useCallback((lines: Stroke[]) => {
    const { width } = canvas.current!;
    const ink = canvas.current!.getContext('2d')!;
    ink.clearRect(0, 0, width, width);
    ink.strokeStyle = '#ffd9a0';
    ink.lineWidth = width * 0.075;
    ink.lineCap = ink.lineJoin = 'round';
    for (const line of lines) {
      ink.beginPath();
      ink.moveTo(line[0][0] * width, line[0][1] * width);
      for (const [x, y] of line) ink.lineTo(x * width, y * width);
      ink.stroke();
    }
    small.current ??= Object.assign(document.createElement('canvas'), { width: 32, height: 32 }).getContext('2d', { willReadFrequently: true });
    if (lines.length) live.input = shrink(lines, small.current!);
    else live.input = new Float32Array(64);
    live.wake();
    setAnswer(lines.length ? read(live.input) : undefined);
  }, []);

  // The examples: draw one, wait, draw the next.
  useEffect(() => {
    if (mine) return;
    const shape = samples[ORDER[example % 10]].map((s) => s.map(([x, y]) => [0.2 + x * 0.6, 0.14 + y * 0.72]));
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return show(shape);
    let frame = 0;
    let begin = 0;
    let seen = true;
    const watch = new IntersectionObserver(([e]) => (seen = e.isIntersecting));
    watch.observe(canvas.current!);
    const run = (t: number) => {
      frame = requestAnimationFrame(run);
      if (!seen) return void (begin = 0);
      begin ||= t;
      const age = (t - begin) / 1000;
      if (age < 1.3) show(part(shape, Math.min(age / 1.1, 1)));
      else if (age > 4.2) setExample((i) => i + 1);
    };
    frame = requestAnimationFrame(run);
    return () => {
      cancelAnimationFrame(frame);
      watch.disconnect();
    };
  }, [mine, example, show]);

  const point = (e: PointerEvent) => {
    const box = canvas.current!.getBoundingClientRect();
    return [(e.clientX - box.left) / box.width, (e.clientY - box.top) / box.height];
  };
  const down = (e: PointerEvent) => {
    canvas.current!.setPointerCapture(e.pointerId);
    if (!mine) strokes.current = [];
    setMine(true);
    drawing.current = true;
    strokes.current.push([point(e)]);
    show(strokes.current);
  };
  const moved = (e: PointerEvent) => {
    if (!drawing.current) return;
    strokes.current.at(-1)!.push(point(e));
    show(strokes.current);
  };
  const again = () => {
    strokes.current = [];
    if (mine) show([]);
    else setExample((i) => i + 1);
  };

  return (
    <div className="mt-[min(1.75rem,3svh)] flex items-end gap-6 short:mt-3 short:gap-5">
      <canvas
        ref={canvas}
        width={416}
        height={416}
        role="img"
        aria-label="A pad to draw a digit on"
        onPointerDown={down}
        onPointerMove={moved}
        onPointerUp={() => (drawing.current = false)}
        onPointerCancel={() => (drawing.current = false)}
        className="pad"
      />
      <div>
        <p aria-live={mine ? 'polite' : 'off'} className="min-h-[5.5rem] short:min-h-0">
          {answer ? (
            <>
              <span className="block text-muted">It reads {answer.digit === 8 ? 'an' : 'a'}</span>
              <span className="display block text-6xl font-medium leading-none text-gold tabular-nums short:text-4xl">{answer.digit}</span>
              <span className="mt-1 block text-muted">{Math.round(answer.sure * 100)}% sure</span>
            </>
          ) : (
            <span className="block text-balance text-muted">Any digit from 0 to 9.</span>
          )}
        </p>
        <button type="button" onClick={again} className="link -mb-2 mt-2">
          {mine ? 'Clear' : 'Next example'}
        </button>
      </div>
    </div>
  );
}
