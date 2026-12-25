'use client';

import dynamic from 'next/dynamic';
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';

const World = dynamic(() => import('./world/World'), { ssr: false });

const query = '(prefers-reduced-motion: reduce)';
const subscribe = (changed: () => void) => {
  const media = window.matchMedia(query);
  media.addEventListener('change', changed);
  return () => media.removeEventListener('change', changed);
};

const draws = (options?: WebGLContextAttributes) => !!document.createElement('canvas').getContext('webgl2', options);

/** The 3D world behind the page. Without a graphics chip the processor draws it. Where not even that works, one picture of it lies behind the opening and scrolls away. */
export default function Backdrop() {
  const calm = useSyncExternalStore(subscribe, () => window.matchMedia(query).matches, () => false);
  const [mode, setMode] = useState<'wait' | 'world' | 'slow' | 'still'>('wait');
  const fail = useCallback(() => setMode('still'), []);

  useEffect(() => {
    if (!('DecompressionStream' in window)) setMode('still');
    else setMode(draws({ failIfMajorPerformanceCaveat: true }) ? 'world' : draws() ? 'slow' : 'still');
  }, []);

  if (mode === 'still') return <div aria-hidden className="still" />;
  return (
    <div aria-hidden className="fixed inset-x-0 top-0 -z-10 h-lvh">
      {mode !== 'wait' && <World calm={calm} slow={mode === 'slow'} onReady={ready} onFail={fail} />}
    </div>
  );
}

/** From here on the board shows the screenshots and skill names, so the page hides its own copies. */
function ready() {
  document.documentElement.dataset.world = '';
}
