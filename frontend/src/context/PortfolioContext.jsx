import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { getPortfolio } from '@/services/portfolio.js';
import {
  BOOTSTRAP_TIMEOUT_MS,
  canTrustSocialLinks,
  isPortfolioShape,
  loadStaticBootstrap,
  portfolioRevision,
  shouldAcceptPortfolio,
  startLiveRevalidation,
} from '@/services/bootstrap.js';

const PortfolioContext = createContext(null);
const CACHE_KEY = 'portfolio_data_cache_v3';
const CACHE_META_KEY = 'portfolio_data_cache_meta_v3';
/** Soft freshness window for silent background refresh. */
const SOFT_TTL_MS = 60 * 1000;
const FOCUS_DEDUPE_MS = 1500;
const RETRY_DELAYS_MS = [4000, 12000, 30000];

function getCachedPortfolio() {
  try {
    const raw = sessionStorage.getItem(CACHE_KEY) || localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return isPortfolioShape(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function saveCachedPortfolio(value, { source = 'cache', fetchedAt = Date.now() } = {}) {
  if (!isPortfolioShape(value)) return { ok: false, reason: 'invalid' };
  try {
    const existing = getCachedPortfolio();
    // Stored source labels are not proof that cached data is currently fresh.
    if (existing && !shouldAcceptPortfolio(value, existing, {
      candidateSource: source,
      currentSource: 'cache',
    })) {
      return { ok: false, reason: 'rejected' };
    }

    const raw = JSON.stringify(value);
    const meta = JSON.stringify({
      fetchedAt,
      source,
      revision: portfolioRevision(value),
    });
    sessionStorage.setItem(CACHE_KEY, raw);
    sessionStorage.setItem(CACHE_META_KEY, meta);
    localStorage.setItem(CACHE_KEY, raw);
    localStorage.setItem(CACHE_META_KEY, meta);
    return { ok: true, reason: null };
  } catch {
    return { ok: false, reason: 'write' };
  }
}

function withTimeout(promise, timeoutMs) {
  return new Promise((resolve, reject) => {
    const timeoutId = window.setTimeout(() => {
      reject(new Error('Portfolio request timed out'));
    }, timeoutMs);
    promise.then(
      (value) => {
        window.clearTimeout(timeoutId);
        resolve(value);
      },
      (error) => {
        window.clearTimeout(timeoutId);
        reject(error);
      },
    );
  });
}

function applyPortfolio(next, {
  dataStringRef,
  sourceRef,
  setData,
  save = true,
  source = 'api',
} = {}) {
  if (!isPortfolioShape(next)) return { accepted: false, changed: false, persisted: false };

  const current = dataStringRef.current ? JSON.parse(dataStringRef.current) : null;
  if (current && !shouldAcceptPortfolio(next, current, {
    candidateSource: source,
    currentSource: sourceRef.current || 'cache',
  })) {
    return { accepted: false, changed: false, persisted: false };
  }

  let persisted = !save;
  if (save) {
    const saved = saveCachedPortfolio(next, {
      source,
      fetchedAt: Date.now(),
    });
    if (!saved.ok && saved.reason === 'rejected') {
      return { accepted: false, changed: false, persisted: false };
    }
    persisted = Boolean(saved.ok);
  }

  const nextString = JSON.stringify(next);
  const changed = nextString !== dataStringRef.current;
  sourceRef.current = source;
  if (changed) {
    dataStringRef.current = nextString;
    setData(next);
  }
  return { accepted: true, changed, persisted };
}

export function PortfolioProvider({
  children,
  initialData = null,
  initialSource = null,
  initialSocialFresh = false,
}) {
  const seed = initialData || null;
  const initialDataRef = useRef(seed || getCachedPortfolio());
  const [data, setData] = useState(() => initialDataRef.current);
  const [socialFresh, setSocialFresh] = useState(() => Boolean(initialSocialFresh));
  const [status, setStatus] = useState(() => (initialDataRef.current ? 'ready' : 'loading'));
  const [error, setError] = useState('');
  const lastFetchedRef = useRef(0);
  const lastFocusAtRef = useRef(0);
  const dataStringRef = useRef(initialDataRef.current ? JSON.stringify(initialDataRef.current) : '');
  const sourceRef = useRef(initialSource === 'api' || initialSource === 'live' ? 'cache' : (initialSource || (initialDataRef.current ? 'cache' : '')));
  const inflightRef = useRef(null);
  const socialFreshRef = useRef(Boolean(initialSocialFresh));
  const retryAttemptRef = useRef(0);
  const retryTimerRef = useRef(null);
  const openTabTimerRef = useRef(null);
  const mountedRef = useRef(false);

  const markSocialFresh = useCallback((value) => {
    if (!mountedRef.current) return;
    socialFreshRef.current = value;
    setSocialFresh(value);
  }, []);

  const clearRetryTimer = useCallback(() => {
    if (retryTimerRef.current) {
      window.clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
  }, []);

  const clearOpenTabTimer = useCallback(() => {
    if (openTabTimerRef.current) {
      window.clearTimeout(openTabTimerRef.current);
      openTabTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (!seed) return;
    saveCachedPortfolio(seed, {
      source: 'cache',
      fetchedAt: Date.now(),
    });
  }, [seed]);

  const load = useCallback(async ({ silent = false } = {}) => {
    if (inflightRef.current) return inflightRef.current;

    if (!silent && !dataStringRef.current) setStatus('loading');

    const request = (async () => {
      let acceptedFresh = false;
      let trustedSocial = false;
      try {
        if (!mountedRef.current) return;
        const portfolioPromise = withTimeout(getPortfolio(), BOOTSTRAP_TIMEOUT_MS.api).catch((err) => err);
        const liveRequests = startLiveRevalidation();

        // Apply API results without waiting for a hanging CDN request.
        const [apiBootstrap, portfolioResult] = await Promise.all([
          liveRequests.api,
          portfolioPromise,
        ]);

        if (apiBootstrap) {
          const applied = applyPortfolio(apiBootstrap, {
            dataStringRef,
            sourceRef,
            setData,
            save: true,
            source: 'api',
          });
          acceptedFresh = acceptedFresh || applied.accepted;
        }

        let portfolio = null;
        if (!(portfolioResult instanceof Error) && isPortfolioShape(portfolioResult)) {
          portfolio = portfolioResult;
          const applied = applyPortfolio(portfolio, {
            dataStringRef,
            sourceRef,
            setData,
            save: true,
            source: 'api',
          });
          acceptedFresh = acceptedFresh || applied.accepted;
        }

        // API data is already applied. CDN is considered next, with a single bounded timeout.
        const cdn = await liveRequests.cdn;
        if (cdn) {
          const applied = applyPortfolio(cdn, {
            dataStringRef,
            sourceRef,
            setData,
            save: true,
            source: 'live',
          });
          acceptedFresh = acceptedFresh || applied.accepted;
        }

        const current = dataStringRef.current ? JSON.parse(dataStringRef.current) : null;
        trustedSocial = Boolean(acceptedFresh) && canTrustSocialLinks({
          accepted: current,
          cdn,
          api: apiBootstrap,
          portfolio,
        });

        if (portfolioResult instanceof Error && !acceptedFresh) {
          throw portfolioResult;
        }
        if (!acceptedFresh && !current) {
          const fallback = await loadStaticBootstrap();
          if (fallback) {
            applyPortfolio(fallback, {
              dataStringRef,
              sourceRef,
              setData,
              save: true,
              source: 'static',
            });
          }
        }

        if (!dataStringRef.current) {
          throw new Error('Unable to load portfolio');
        }

        if (!mountedRef.current) return;

        setError('');
        setStatus('ready');
        if (trustedSocial) {
          lastFetchedRef.current = Date.now();
          retryAttemptRef.current = 0;
          clearRetryTimer();
        }
      } catch (err) {
        if (!mountedRef.current) return;
        if (!dataStringRef.current) {
          setError(err.message || 'Unable to load portfolio');
          setStatus('error');
        } else {
          setStatus('ready');
        }
      } finally {
        if (mountedRef.current) {
          if (trustedSocial && acceptedFresh) {
            markSocialFresh(true);
          } else if (!socialFreshRef.current && retryAttemptRef.current < RETRY_DELAYS_MS.length) {
            const delay = RETRY_DELAYS_MS[retryAttemptRef.current];
            retryAttemptRef.current += 1;
            clearRetryTimer();
            retryTimerRef.current = window.setTimeout(() => {
              retryTimerRef.current = null;
              if (!mountedRef.current) return;
              load({ silent: true });
            }, delay);
          }
        }
        inflightRef.current = null;
      }
    })();

    inflightRef.current = request;
    return request;
  }, [clearRetryTimer, markSocialFresh]);

  const scheduleOpenTabRefresh = useCallback(() => {
    clearOpenTabTimer();
    if (!mountedRef.current) return;

    const elapsed = lastFetchedRef.current ? Date.now() - lastFetchedRef.current : 0;
    const delay = lastFetchedRef.current ? Math.max(0, SOFT_TTL_MS - elapsed) : SOFT_TTL_MS;

    openTabTimerRef.current = window.setTimeout(() => {
      openTabTimerRef.current = null;
      if (!mountedRef.current) return;

      const visible = !document.visibilityState || document.visibilityState === 'visible';
      const due = !lastFetchedRef.current || (Date.now() - lastFetchedRef.current >= SOFT_TTL_MS);
      if (visible && due && !inflightRef.current) {
        load({ silent: true }).finally(() => {
          if (mountedRef.current) scheduleOpenTabRefresh();
        });
        return;
      }
      if (!visible) {
        openTabTimerRef.current = window.setTimeout(() => {
          openTabTimerRef.current = null;
          if (mountedRef.current) scheduleOpenTabRefresh();
        }, SOFT_TTL_MS);
        return;
      }
      scheduleOpenTabRefresh();
    }, delay);
  }, [clearOpenTabTimer, load]);

  useEffect(() => {
    mountedRef.current = true;
    const hasData = Boolean(initialDataRef.current);
    load({ silent: hasData }).finally(() => {
      if (mountedRef.current) scheduleOpenTabRefresh();
    });
    return () => {
      mountedRef.current = false;
      clearRetryTimer();
      clearOpenTabTimer();
    };
  }, [load, clearRetryTimer, clearOpenTabTimer, scheduleOpenTabRefresh]);

  useEffect(() => {
    const refreshIfNeeded = () => {
      if (!mountedRef.current) return;
      if (document.visibilityState && document.visibilityState !== 'visible') return;
      const now = Date.now();
      if (now - lastFocusAtRef.current < FOCUS_DEDUPE_MS) return;
      const recentlyFetched = lastFetchedRef.current && (now - lastFetchedRef.current < SOFT_TTL_MS);
      if (socialFreshRef.current && recentlyFetched) return;
      lastFocusAtRef.current = now;
      load({ silent: true }).finally(() => {
        if (mountedRef.current) scheduleOpenTabRefresh();
      });
    };

    const onFocus = () => refreshIfNeeded();
    window.addEventListener('focus', onFocus);
    window.addEventListener('visibilitychange', onFocus);

    return () => {
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('visibilitychange', onFocus);
    };
  }, [load, scheduleOpenTabRefresh]);

  const visibleData = useMemo(() => {
    if (!data) return data;
    if (socialFresh) return data;
    return { ...data, socialLinks: [] };
  }, [data, socialFresh]);

  const value = useMemo(
    () => ({
      status,
      data: visibleData,
      error,
      reload: () => load({ silent: Boolean(dataStringRef.current) }),
    }),
    [status, visibleData, error, load],
  );
  return <PortfolioContext.Provider value={value}>{children}</PortfolioContext.Provider>;
}

export function usePortfolio() {
  return useContext(PortfolioContext);
}
