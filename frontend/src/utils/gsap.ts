import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { useGSAP } from '@gsap/react';

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function isJsdomEnv(): boolean {
  return typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent);
}

if (typeof window !== 'undefined') {
  gsap.registerPlugin(useGSAP);
  if (typeof window.matchMedia === 'function' && !isJsdomEnv()) {
    gsap.registerPlugin(ScrollTrigger);
  }
}

export { gsap, ScrollTrigger, useGSAP };
