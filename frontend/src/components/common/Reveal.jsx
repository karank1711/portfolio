import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion.js';

const SECTION_ROUTES = new Set([
  '/about',
  '/skills',
  '/experience',
  '/education',
  '/projects',
  '/achievements',
  '/contact',
]);

/**
 * Scroll-reveal using CSS transforms only.
 * Never leaves content permanently invisible: IO failure / timeout forces show.
 */
export function Reveal({ children, className = '', delay = 0, immediate = false }) {
  const reduce = usePrefersReducedMotion();
  const { pathname } = useLocation();
  const onSectionRoute = SECTION_ROUTES.has(pathname);
  const startVisible = Boolean(reduce || immediate || onSectionRoute);
  const ref = useRef(null);
  const [visible, setVisible] = useState(startVisible);

  useEffect(() => {
    if (startVisible) {
      setVisible(true);
      return undefined;
    }
    if (visible || !ref.current) return undefined;
    if (typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return undefined;
    }

    const node = ref.current;
    let done = false;
    const show = () => {
      if (done) return;
      done = true;
      setVisible(true);
      observer.disconnect();
      window.clearTimeout(timeoutId);
    };

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) show();
      },
      // Positive bottom margin preloads content before it reaches the fold.
      { rootMargin: '0px 0px 20% 0px', threshold: 0.01 },
    );
    observer.observe(node);

    // Safety: never keep content hidden if IO never fires.
    const timeoutId = window.setTimeout(show, 1200);

    return () => {
      done = true;
      observer.disconnect();
      window.clearTimeout(timeoutId);
    };
  }, [startVisible, visible]);

  return (
    <div
      ref={ref}
      className={`reveal ${visible ? 'reveal-in' : ''} ${className}`}
      style={delay && !startVisible ? { transitionDelay: `${delay}s` } : undefined}
    >
      {children}
    </div>
  );
}
