'use client';

import { useEffect, useRef, useState } from 'react';
import { ATTACK, clock, live } from '@/lib/live';

/** From a range that is reserved for examples, so it belongs to nobody. */
const ADDRESS = '203.0.113.55';

const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Plays a password attack. The log and the shield in the 3D world run on the same clock. */
export default function Attack() {
  const [tries, setTries] = useState<string[]>([]);
  const [caught, setCaught] = useState(false);
  const timers = useRef<number[]>([]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  const start = () => {
    timers.current.forEach(clearTimeout);
    setTries([]);
    setCaught(false);
    live.attack = clock();
    live.wake();
    const begin = Date.now();
    const after = (seconds: number, run: () => void) => window.setTimeout(run, calm() ? 0 : seconds * 1000);
    timers.current = Array.from({ length: ATTACK.tries }, (_, i) => {
      const at = i * ATTACK.gap + ATTACK.flight;
      return after(at, () => setTries((all) => [...all, new Date(begin + at * 1000).toTimeString().slice(0, 8)]));
    });
    timers.current.push(after(ATTACK.tries * ATTACK.gap + ATTACK.flight - 0.35, () => setCaught(true)));
  };

  return (
    <div className="mt-[min(1.75rem,3svh)] short:mt-3">
      <button type="button" onClick={start} className="btn">
        {tries.length ? 'Attack again' : 'Start an attack'}
      </button>
      <div aria-live="polite" className="log mt-5 min-h-[4.75rem] text-[0.95rem] leading-6 wide:min-h-[9.5rem] wide:text-base short:mt-2 short:min-h-[2.75rem] short:whitespace-nowrap short:text-sm short:leading-5">
        <ol>
          {tries.map((time, i) => (
            <li key={i} className={`appear ${caught ? 'text-muted short:text-paper' : ''}`}>
              <time className="tabular-nums">{time}</time> Failed password from {ADDRESS}
            </li>
          ))}
        </ol>
        {caught && <p className="appear mt-1 font-medium text-gold">SSH brute force detected. Address blocked.</p>}
      </div>
    </div>
  );
}
