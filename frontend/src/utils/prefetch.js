/** Intent-based / idle prefetch helpers for critical section chunks. */

export function prefetchAbout() {
  return import('@/components/about/About.jsx').catch(() => {});
}
