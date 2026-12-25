'use client';

import { useEffect, useRef, useState } from 'react';
import { certificates } from '@/lib/content';

/** The list next to the certificates on the board. The one that is in front of the camera lights up. */
export default function Certificates() {
  const list = useRef<HTMLUListElement>(null);
  const [front, setFront] = useState(0);

  useEffect(() => {
    const section = list.current!.closest('section')!;
    const look = () => {
      const { top, height } = section.getBoundingClientRect();
      const read = Math.min(Math.max(-top / (height - section.firstElementChild!.clientHeight), 0), 1);
      setFront(Math.round(read * (certificates.length - 1)));
    };
    look();
    window.addEventListener('scroll', look, { passive: true });
    return () => window.removeEventListener('scroll', look);
  }, []);

  return (
    <ul ref={list} className="certificates mt-3 short:mt-2 short:grid short:grid-cols-2 short:gap-x-5">
      {certificates.map(({ title, side, image }, i) => (
        <li key={image}>
          <a href={image} target="_blank" rel="noopener noreferrer" className="row" data-front={i === front || undefined}>
            <span className="font-medium">{title}</span>
            <span className="text-muted short:sr-only">{side}</span>
          </a>
        </li>
      ))}
    </ul>
  );
}
