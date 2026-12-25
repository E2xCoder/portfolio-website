'use client';

import type { ReactNode } from 'react';
import { domAnimation, LazyMotion, MotionConfig } from 'motion/react';
import * as m from 'motion/react-m';

/** Content that comes up once when it is scrolled into view. */
export default function Rise({ delay = 0, className, children }: { delay?: number; className?: string; children: ReactNode }) {
  return (
    <LazyMotion features={domAnimation} strict>
      <MotionConfig reducedMotion="user">
        <m.div
          className={className}
          initial={{ opacity: 0, y: 48 }}
          whileInView={{ opacity: 1, y: 0 }}
          // It waits until the flight to its section is nearly over.
          viewport={{ once: true, amount: 0.15, margin: '0px 0px -40% 0px' }}
          transition={{ duration: 1, delay, ease: [0.16, 1, 0.3, 1] }}
        >
          {children}
        </m.div>
      </MotionConfig>
    </LazyMotion>
  );
}
