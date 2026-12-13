import React, { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import Lenis from 'lenis';
import { gsap, ScrollTrigger, prefersReducedMotion, isJsdomEnv } from '../../utils/gsap';

interface SmoothScrollProviderProps {
  children: React.ReactNode;
}

/**
 * Snappy, understated Lenis smooth scrolling for business SaaS ergonomics.
 * Synced with GSAP ticker; disabled for `prefers-reduced-motion: reduce` and jsdom.
 */
export const SmoothScrollProvider: React.FC<SmoothScrollProviderProps> = ({ children }) => {
  const lenisRef = useRef<Lenis | null>(null);
  const { pathname } = useLocation();

  useEffect(() => {
    if (typeof window === 'undefined' || prefersReducedMotion() || isJsdomEnv()) {
      return;
    }

    const lenis = new Lenis({
      duration: 0.7,
      easing: (t) => 1 - Math.pow(1 - t, 3),
      smoothWheel: true,
      touchMultiplier: 1.25,
      prevent: (node) => Boolean(node.closest('[data-lenis-prevent], .custom-scrollbar, [role="dialog"]'))
    });

    lenisRef.current = lenis;
    lenis.on('scroll', ScrollTrigger.update);

    const tick = (time: number) => {
      lenis.raf(time * 1000);
    };

    gsap.ticker.add(tick);
    gsap.ticker.lagSmoothing(0);

    return () => {
      gsap.ticker.remove(tick);
      lenis.destroy();
      lenisRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (lenisRef.current) {
      lenisRef.current.scrollTo(0, { immediate: true });
      ScrollTrigger.refresh();
    } else if (typeof window !== 'undefined' && typeof window.scrollTo === 'function' && !isJsdomEnv()) {
      window.scrollTo(0, 0);
    }
  }, [pathname]);

  return <>{children}</>;
};
