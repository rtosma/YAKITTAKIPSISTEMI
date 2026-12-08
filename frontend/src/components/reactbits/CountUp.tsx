import React, { useRef, useState } from 'react';
import { gsap, useGSAP, prefersReducedMotion, isJsdomEnv } from '../../utils/gsap';

interface CountUpProps {
  to: number;
  from?: number;
  duration?: number;
  delay?: number;
  decimals?: number;
  formatter?: (value: number) => string;
  className?: string;
}

/**
 * Crisp GSAP-driven numeric transition with tabular numerals for zero layout shift.
 */
export const CountUp: React.FC<CountUpProps> = ({
  to,
  from = 0,
  duration = 0.5,
  delay = 0,
  decimals = 0,
  formatter,
  className = ''
}) => {
  const skipAnim = prefersReducedMotion() || isJsdomEnv();
  const [displayValue, setDisplayValue] = useState<number>(skipAnim ? to : from);
  const counterRef = useRef<{ value: number }>({ value: skipAnim ? to : from });
  const spanRef = useRef<HTMLSpanElement>(null);

  useGSAP(
    () => {
      if (prefersReducedMotion() || isJsdomEnv()) {
        counterRef.current.value = to;
        setDisplayValue(to);
        return;
      }

      const tween = gsap.to(counterRef.current, {
        value: to,
        duration,
        delay,
        ease: 'power2.out',
        onUpdate: () => {
          const factor = Math.pow(10, decimals);
          setDisplayValue(Math.round(counterRef.current.value * factor) / factor);
        }
      });

      return () => {
        tween.kill();
      };
    },
    { scope: spanRef, dependencies: [to, duration, delay, decimals] }
  );

  const formatted = formatter
    ? formatter(displayValue)
    : decimals > 0
      ? displayValue.toFixed(decimals)
      : String(Math.round(displayValue));

  return (
    <span ref={spanRef} className={`tabular-nums ${className}`}>
      {formatted}
    </span>
  );
};
