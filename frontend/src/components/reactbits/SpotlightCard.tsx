import React, { useRef, useState } from 'react';
import { prefersReducedMotion } from '../../utils/gsap';

interface SpotlightCardProps extends React.HTMLAttributes<HTMLDivElement> {
  children: React.ReactNode;
  spotlightColor?: string;
}

/**
 * Subtle ReactBits-inspired SpotlightCard tuned for clean B2B SaaS dashboards.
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
  const [position, setPosition] = useState({ x: 0, y: 0 });
  const [opacity, setOpacity] = useState(0);

  const handleMouseMove: React.MouseEventHandler<HTMLDivElement> = (e) => {
    onMouseMove?.(e);
    if (!cardRef.current || prefersReducedMotion()) return;
    const rect = cardRef.current.getBoundingClientRect();
    setPosition({ x: e.clientX - rect.left, y: e.clientY - rect.top });
  };

  const handleMouseEnter: React.MouseEventHandler<HTMLDivElement> = (e) => {
    onMouseEnter?.(e);
    if (!prefersReducedMotion()) setOpacity(1);
  };

  const handleMouseLeave: React.MouseEventHandler<HTMLDivElement> = (e) => {
    onMouseLeave?.(e);
    setOpacity(0);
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
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 transition-opacity duration-200"
        style={{
          opacity,
          background: `radial-gradient(240px circle at ${position.x}px ${position.y}px, ${spotlightColor}, transparent 72%)`
        }}
      />
      <div className="relative z-10 h-full">{children}</div>
    </div>
  );
};
