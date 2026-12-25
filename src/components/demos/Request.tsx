'use client';

import { useState } from 'react';
import { clock, live } from '@/lib/live';

type Answer = number | 'failed' | undefined;

/** Sends a real request to the server behind this page and measures how long the answer takes. */
export default function Request() {
  const [busy, setBusy] = useState(false);
  const [answer, setAnswer] = useState<Answer>();

  const send = async () => {
    if (busy) return;
    setBusy(true);
    setAnswer(undefined);
    live.asked = clock();
    live.answered = 0;
    live.wake();
    const begin = performance.now();
    let result: Answer = 'failed';
    try {
      const res = await fetch('/', { method: 'HEAD', cache: 'no-store' });
      if (res.ok) result = Math.max(1, Math.round(performance.now() - begin));
    } catch {
      // Offline: the text below says so.
    }
    live.answered = clock();
    // The light in the 3D world needs two seconds for the way there and back.
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.setTimeout(() => {
      setAnswer(result);
      setBusy(false);
    }, calm ? 0 : Math.max(0, 2000 - (performance.now() - begin)));
  };

  return (
    <div className="mt-[min(1.75rem,3svh)] short:mt-3 short:flex short:items-center short:gap-6">
      <button type="button" onClick={send} aria-disabled={busy} className="btn">
        Send a request
      </button>
      <p aria-live="polite" className="mt-4 min-h-[3.5rem] text-lg wide:mt-5 leading-7 short:mt-0 short:min-h-0 short:text-base">
        {busy && <span className="text-muted">On its way…</span>}
        {answer === 'failed' && 'No answer. Are you offline?'}
        {typeof answer === 'number' && (
          <span className="appear block">
            The server answered in <strong className="font-medium text-gold">{answer} ms</strong>.
          </span>
        )}
      </p>
    </div>
  );
}
