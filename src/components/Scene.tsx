'use client';

import { useRef, type ReactNode } from 'react';
import { domAnimation, LazyMotion, useScroll, useTransform } from 'motion/react';
import * as m from 'motion/react-m';
import { cn } from '@/lib/utils';

type Props = {
  id?: string;
  /** The place of the camera in this section, see world/path.ts. */
  shot: string;
  /** How long the section stays on screen, in percent of the screen height. */
  hold?: number;
  /** Extra way before it, for a longer flight. In percent of the screen height. */
  gap?: number;
  /** The opening is there from the start, so its text does not fade in. */
  first?: boolean;
  className?: string;
  children: ReactNode;
};

/** A section that fills the screen while the camera holds its shot. Its text leaves before the camera flies on. */
export default function Scene({ id, shot, hold = 50, gap = 0, first, className, children }: Props) {
  const ref = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start end', 'end start'] });
  const here = 100 / (200 + hold);
  // The text of the opening leaves sooner, or it would move up over the name.
  const range = [here * 0.7, here * 0.97, 1 - here * 0.97, 1 - here * (first ? 0.84 : 0.7)];
  const opacity = useTransform(scrollYProgress, range, [first ? 1 : 0, 1, 1, 0]);
  const y = useTransform(scrollYProgress, range, [first ? 0 : 70, 0, 0, -70]);

  return (
    <LazyMotion features={domAnimation} strict>
      <section
        ref={ref}
        id={id}
        data-shot={shot}
        className="relative"
        style={{ height: `${100 + hold}svh`, marginTop: `${gap}svh` }}
        // Tabbing into a section brings all of it on screen, not only the focused link.
        onFocus={(e) => {
          const top = ref.current!.getBoundingClientRect().top;
          if (e.target.matches(':focus-visible') && (top > 1 || top < (-hold * window.innerHeight) / 100 - 1)) ref.current!.scrollIntoView();
        }}
      >
        <m.div style={{ opacity, y }} className={cn('scene wrap sticky top-0 flex h-svh', className)}>
          {children}
        </m.div>
      </section>
    </LazyMotion>
  );
}
