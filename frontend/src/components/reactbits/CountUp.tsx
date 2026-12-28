import React, { useRef } from 'react';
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

function formatNumericValue(
  value: number,
  decimals: number,
  formatter?: (value: number) => string
): string {
  if (formatter) return formatter(value);
  return decimals > 0 ? value.toFixed(decimals) : String(Math.round(value));
}

/**
 * Crisp GSAP-driven numeric transition with tabular numerals for zero layout shift.
 * Writes directly to DOM textContent on each animation frame to avoid React re-renders.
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
  const counterRef = useRef<{ value: number }>({ value: skipAnim ? to : from });
  const spanRef = useRef<HTMLSpanElement>(null);
  const formatterRef = useRef(formatter);
  formatterRef.current = formatter;

  useGSAP(
    () => {
      if (!spanRef.current) return;

      if (prefersReducedMotion() || isJsdomEnv()) {
        counterRef.current.value = to;
        spanRef.current.textContent = formatNumericValue(to, decimals, formatterRef.current);
        return;
      }

      const factor = Math.pow(10, decimals);
      const tween = gsap.to(counterRef.current, {
        value: to,
        duration,
        delay,
        ease: 'power2.out',
        onUpdate: () => {
          if (!spanRef.current) return;
          const rounded = Math.round(counterRef.current.value * factor) / factor;
          spanRef.current.textContent = formatNumericValue(rounded, decimals, formatterRef.current);
        }
      });

      return () => {
        tween.kill();
      };
    },
    { scope: spanRef, dependencies: [to, duration, delay, decimals] }
  );

  const initialText = formatNumericValue(skipAnim ? to : from, decimals, formatter);

  return (
    <span ref={spanRef} className={`tabular-nums ${className}`}>
      {initialText}
    </span>
  );
};
