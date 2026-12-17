import { useEffect, useRef, useState } from 'react';

/**
 * Delay mounting heavy below-fold trees (e.g. Contact/framer) until near viewport.
 */
export function DeferredMount({ children, rootMargin = '200px 0px', fallback = null }) {
  const ref = useRef(null);
  const [show, setShow] = useState(false);

  useEffect(() => {
    if (show) return undefined;
    const node = ref.current;
    if (!node || typeof IntersectionObserver === 'undefined') {
      setShow(true);
      return undefined;
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setShow(true);
          observer.disconnect();
        }
      },
      { rootMargin, threshold: 0.01 },
    );
    observer.observe(node);
    const timeoutId = window.setTimeout(() => setShow(true), 4000);
    return () => {
      observer.disconnect();
      window.clearTimeout(timeoutId);
    };
  }, [show, rootMargin]);

  return <div ref={ref}>{show ? children : fallback}</div>;
}
