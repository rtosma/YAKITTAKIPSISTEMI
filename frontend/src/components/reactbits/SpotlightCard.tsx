import React, { useRef } from 'react';
import { prefersReducedMotion } from '../../utils/gsap';

interface SpotlightCardProps extends React.HTMLAttributes<HTMLDivElement> {
  children: React.ReactNode;
  spotlightColor?: string;
}

function supportsFineHover(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return true;
  }
  return window.matchMedia('(hover: hover) and (pointer: fine)').matches;
}

/**
 * Subtle ReactBits-inspired SpotlightCard tuned for clean B2B SaaS dashboards.
 * Updates overlay styles via DOM ref to avoid per-frame React re-renders on pointer move.
 */
export const SpotlightCard: React.FC<SpotlightCardProps> = ({
  children,
  className = '',
  spotlightColor = 'rgba(46, 135, 164, 0.08)',
  onMouseMove,
  onMouseEnter,
  onMouseLeave,
  ...rest
}) => {
  const cardRef = useRef<HTMLDivElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);

  const handleMouseMove: React.MouseEventHandler<HTMLDivElement> = (e) => {
    onMouseMove?.(e);
    if (!cardRef.current || !overlayRef.current || prefersReducedMotion() || !supportsFineHover()) return;
    const rect = cardRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    overlayRef.current.style.background = `radial-gradient(240px circle at ${x}px ${y}px, ${spotlightColor}, transparent 72%)`;
  };

  const handleMouseEnter: React.MouseEventHandler<HTMLDivElement> = (e) => {
    onMouseEnter?.(e);
    if (!overlayRef.current || prefersReducedMotion() || !supportsFineHover()) return;
    overlayRef.current.style.opacity = '1';
  };

  const handleMouseLeave: React.MouseEventHandler<HTMLDivElement> = (e) => {
    onMouseLeave?.(e);
    if (!overlayRef.current) return;
    overlayRef.current.style.opacity = '0';
  };

  return (
    <div
      ref={cardRef}
      onMouseMove={handleMouseMove}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      className={`relative overflow-hidden ${className}`}
      {...rest}
    >
      <div
        ref={overlayRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 transition-opacity duration-200"
        style={{
          opacity: 0,
          background: `radial-gradient(240px circle at 0px 0px, ${spotlightColor}, transparent 72%)`
        }}
      />
      <div className="relative z-10 h-full">{children}</div>
    </div>
  );
};
