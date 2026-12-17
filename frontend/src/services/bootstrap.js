/**
 * First-paint portfolio bootstrap sources (never hardcoded content).
 * Order: early HTML promise → same-origin build snapshot → live CDN snapshot.
 */

const BOOTSTRAP_PATH = '/portfolio-bootstrap.json';

function isPortfolioShape(value) {
  return Boolean(value && typeof value === 'object' && (value.profile || value.about || value.projects));
}

async function fetchJson(url, { signal, cache = 'default' } = {}) {
  const response = await fetch(url, { signal, cache, headers: { Accept: 'application/json' } });
  if (!response.ok) return null;
  const payload = await response.json().catch(() => null);
  // Support both raw portfolio objects and { data: portfolio } wrappers.
  if (isPortfolioShape(payload)) return payload;
  if (isPortfolioShape(payload?.data)) return payload.data;
  return null;
}

/**
 * Resolve the earliest available bootstrap payload without blocking on Render.
 */
export async function loadPortfolioBootstrap({ signal } = {}) {
  const early = typeof window !== 'undefined' ? window.__PORTFOLIO_BOOTSTRAP_PROMISE__ : null;
  if (early && typeof early.then === 'function') {
    try {
      const fromEarly = await early;
      if (isPortfolioShape(fromEarly)) return fromEarly;
    } catch {
      // Fall through to other sources.
    }
  }

  try {
    const local = await fetchJson(BOOTSTRAP_PATH, { signal, cache: 'force-cache' });
    if (local) return local;
  } catch {
    // Continue.
  }

  const cdnUrl = import.meta.env.VITE_BOOTSTRAP_URL
    || 'https://tqpbklxmghazkmpopngb.supabase.co/storage/v1/object/public/profile/snapshots/portfolio-bootstrap.json';
  if (cdnUrl) {
    try {
      const remote = await fetchJson(cdnUrl, { signal, cache: 'no-cache' });
      if (remote) return remote;
    } catch {
      // API refresh remains the final source of truth.
    }
  }

  return null;
}
