import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { getPortfolio } from '@/services/portfolio.js';

const PortfolioContext = createContext(null);
const CACHE_KEY = 'portfolio_data_cache_v3';
const CACHE_META_KEY = 'portfolio_data_cache_meta_v3';
/** Soft freshness window for silent background refresh. */
const SOFT_TTL_MS = 60 * 1000;

function getCachedPortfolio() {
  try {
    const raw = sessionStorage.getItem(CACHE_KEY) || localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function getCacheFetchedAt() {
  try {
    const raw = sessionStorage.getItem(CACHE_META_KEY) || localStorage.getItem(CACHE_META_KEY);
    if (!raw) return 0;
    const meta = JSON.parse(raw);
    return Number(meta?.fetchedAt) || 0;
  } catch {
    return 0;
  }
}

function saveCachedPortfolio(value) {
  try {
    const raw = JSON.stringify(value);
    const meta = JSON.stringify({ fetchedAt: Date.now() });
    sessionStorage.setItem(CACHE_KEY, raw);
    sessionStorage.setItem(CACHE_META_KEY, meta);
    localStorage.setItem(CACHE_KEY, raw);
    localStorage.setItem(CACHE_META_KEY, meta);
  } catch {}
}

function applyPortfolio(next, { dataStringRef, setData, save = true } = {}) {
  if (!next || typeof next !== 'object') return false;
  const nextString = JSON.stringify(next);
  if (nextString === dataStringRef.current) {
    if (save) saveCachedPortfolio(next);
    return false;
  }
  dataStringRef.current = nextString;
  setData(next);
  if (save) saveCachedPortfolio(next);
  return true;
}

export function PortfolioProvider({ children, initialData = null }) {
  const seed = initialData || null;
  const initialDataRef = useRef(seed || getCachedPortfolio());
  const [data, setData] = useState(() => initialDataRef.current);
  // Seeded/bootstrap/cached data paints immediately; API refresh stays in the background.
  const [status, setStatus] = useState(() => (initialDataRef.current ? 'ready' : 'loading'));
  const [error, setError] = useState('');
  const lastFetchedRef = useRef(getCacheFetchedAt());
  const dataStringRef = useRef(initialDataRef.current ? JSON.stringify(initialDataRef.current) : '');
  const inflightRef = useRef(null);

  // Persist bootstrap seed so repeat navigations stay instant.
  useEffect(() => {
    if (seed) saveCachedPortfolio(seed);
  }, [seed]);

  const load = useCallback(async ({ silent = false } = {}) => {
    if (inflightRef.current) return inflightRef.current;

    // Only show the full loading shell when we have nothing to render yet.
    if (!silent && !dataStringRef.current) setStatus('loading');

    const request = (async () => {
      try {
        const next = await getPortfolio();
        if (!next || typeof next !== 'object') {
          throw new Error('Invalid portfolio response');
        }
        applyPortfolio(next, { dataStringRef, setData, save: true });
        setError('');
        setStatus('ready');
        lastFetchedRef.current = Date.now();
      } catch (err) {
        // Keep valid cached/bootstrap content on failure; only error when nothing is available.
        if (!dataStringRef.current) {
          setError(err.message || 'Unable to load portfolio');
          setStatus('error');
        }
      } finally {
        inflightRef.current = null;
      }
    })();

    inflightRef.current = request;
    return request;
  }, []);

  useEffect(() => {
    const hasData = Boolean(initialDataRef.current);
    const stale = Date.now() - lastFetchedRef.current > SOFT_TTL_MS;
    // Always revalidate in background when we already painted; block only with zero data.
    if (!hasData || stale) {
      load({ silent: hasData });
    }
  }, [load]);

  useEffect(() => {
    const onFocus = () => {
      if (document.visibilityState && document.visibilityState !== 'visible') return;
      if (Date.now() - lastFetchedRef.current > SOFT_TTL_MS) {
        load({ silent: true });
      }
    };
    window.addEventListener('focus', onFocus);
    window.addEventListener('visibilitychange', onFocus);
    return () => {
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('visibilitychange', onFocus);
    };
  }, [load]);

  const value = useMemo(
    () => ({ status, data, error, reload: () => load({ silent: Boolean(dataStringRef.current) }) }),
    [status, data, error, load],
  );
  return <PortfolioContext.Provider value={value}>{children}</PortfolioContext.Provider>;
}

export function usePortfolio() {
  return useContext(PortfolioContext);
}
