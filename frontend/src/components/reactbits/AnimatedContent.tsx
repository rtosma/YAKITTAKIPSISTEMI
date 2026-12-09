import React, { useRef } from 'react';
import { gsap, useGSAP, prefersReducedMotion, isJsdomEnv } from '../../utils/gsap';

interface AnimatedContentProps extends React.HTMLAttributes<HTMLDivElement> {
  children: React.ReactNode;
  distance?: number;
  direction?: 'vertical' | 'horizontal';
  reverse?: boolean;
  duration?: number;
  delay?: number;
  initialOpacity?: number;
  scale?: number;
}

/**
 * Minimal, fast GSAP reveal wrapper for clean business interfaces (no scroll-gating delays).
 */
export const AnimatedContent: React.FC<AnimatedContentProps> = ({
  children,
  distance = 8,
  direction = 'vertical',
  reverse = false,
  duration = 0.22,
  delay = 0,
  initialOpacity = 0,
  scale = 1,
  className = '',
  ...rest
}) => {
  const ref = useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      if (!ref.current || prefersReducedMotion() || isJsdomEnv()) return;

      const offset = reverse ? -distance : distance;
      gsap.fromTo(
        ref.current,
        {
          opacity: initialOpacity,
          scale,
          ...(direction === 'horizontal' ? { x: offset } : { y: offset })
        },
        {
          opacity: 1,
          scale: 1,
          x: 0,
          y: 0,
          duration,
          delay,
          ease: 'power2.out',
          clearProps: 'transform,opacity'
        }
      );
    },
    { scope: ref, dependencies: [distance, direction, reverse, duration, delay, scale] }
  );

  return (
    <div ref={ref} className={className} {...rest}>
      {children}
    </div>
  );
};
