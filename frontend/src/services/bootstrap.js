/**
 * First-paint portfolio bootstrap sources (never hardcoded content).
 * Live API/CDN snapshots win. Same-origin build JSON is fallback only.
 */

const STATIC_BOOTSTRAP_PATH = '/portfolio-bootstrap.json';
const DEFAULT_CDN_BOOTSTRAP_URL = 'https://tqpbklxmghazkmpopngb.supabase.co/storage/v1/object/public/profile/snapshots/portfolio-bootstrap.json';

export const BOOTSTRAP_TIMEOUT_MS = {
  cdn: 2500,
  api: 4000,
  static: 1200,
};

const inflightRequests = new Map();
let consumedEarlyCdn = false;
let consumedEarlyStatic = false;

export function isPortfolioShape(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  if (!value.profile || typeof value.profile !== 'object' || Array.isArray(value.profile)) return false;
  if (value.about != null && (typeof value.about !== 'object' || Array.isArray(value.about))) return false;
  if (value.socialLinks != null && !Array.isArray(value.socialLinks)) return false;
  if (value.projects != null && !Array.isArray(value.projects)) return false;
  if (value.skills != null && !Array.isArray(value.skills)) return false;
  if (value.experiences != null && !Array.isArray(value.experiences)) return false;
  if (value.education != null && !Array.isArray(value.education)) return false;
  if (value.achievements != null && !Array.isArray(value.achievements)) return false;
  return true;
}

export function unwrapPortfolio(payload) {
  if (isPortfolioShape(payload)) return payload;
  if (isPortfolioShape(payload?.data)) return payload.data;
  return null;
}

function considerTime(max, value) {
  const time = Date.parse(value);
  return Number.isFinite(time) && time > max ? time : max;
}

function collectionRevision(items) {
  let max = 0;
  for (const item of Array.isArray(items) ? items : []) {
    max = considerTime(max, item?.updatedAt);
    max = considerTime(max, item?.createdAt);
  }
  return max;
}

function isFetchedSource(source) {
  return source === 'live' || source === 'api';
}

function isUntrustedSource(source) {
  return !source || source === 'cache' || source === 'static';
}

export function hasSocialLinksField(data) {
  return Array.isArray(data?.socialLinks);
}

export function isAuthoritativeEmptySocialLinks(data) {
  return hasSocialLinksField(data) && data.socialLinks.length === 0;
}

/** Social-link revision only. Unrelated section timestamps cannot hide a social change. */
export function socialRevision(data) {
  return collectionRevision(data?.socialLinks);
}

export function socialSignature(data) {
  return (Array.isArray(data?.socialLinks) ? data.socialLinks : [])
    .map((link) => [link?.id || '', link?.platform || '', link?.url || '', link?.updatedAt || '', link?.isEnabled === false ? '0' : '1'].join('|'))
    .sort()
    .join(';');
}

export function socialUrlsAgree(left, right) {
  if (!isPortfolioShape(left) || !isPortfolioShape(right)) return false;
  const urls = (data) => (Array.isArray(data.socialLinks) ? data.socialLinks : [])
    .map((link) => `${link?.platform || ''}|${link?.url || ''}|${link?.isEnabled === false ? '0' : '1'}`)
    .sort()
    .join(';');
  return urls(left) === urls(right);
}

/** Latest known content timestamp across the portfolio payload. */
export function portfolioRevision(data) {
  if (!isPortfolioShape(data)) return 0;
  let max = 0;
  max = considerTime(max, data.profile?.updatedAt);
  max = considerTime(max, data.about?.updatedAt);
  max = considerTime(max, data.resume?.uploadedAt);
  max = Math.max(
    max,
    collectionRevision(data.skills),
    collectionRevision(data.experiences),
    collectionRevision(data.education),
    collectionRevision(data.projects),
    collectionRevision(data.achievements),
    socialRevision(data),
  );
  return max;
}

export function isOlderPortfolio(candidate, current) {
  if (!isPortfolioShape(candidate)) return true;
  if (!isPortfolioShape(current)) return false;
  return !shouldAcceptPortfolio(candidate, current);
}

/**
 * Decide whether candidate may replace current.
 * Equal or missing social timestamps never use source rank to pick a conflicting URL.
 */
export function shouldAcceptPortfolio(candidate, current, { candidateSource = 'cache', currentSource = 'cache' } = {}) {
  if (!isPortfolioShape(candidate)) return false;
  if (!isPortfolioShape(current)) return true;

  const socialConflict = socialSignature(candidate) !== socialSignature(current)
    || hasSocialLinksField(candidate) !== hasSocialLinksField(current);
  if (socialConflict) {
    // A successful API payload with socialLinks: [] is an authoritative removal, not a missing field.
    if (candidateSource === 'api' && isAuthoritativeEmptySocialLinks(candidate) && !isAuthoritativeEmptySocialLinks(current)) {
      return true;
    }
    // Missing socialLinks is not an empty collection and must not clear known links.
    if (!hasSocialLinksField(candidate) && hasSocialLinksField(current)) {
      return false;
    }

    const candidateSocial = socialRevision(candidate);
    const currentSocial = socialRevision(current);
    if (candidateSocial > currentSocial) return true;
    if (candidateSocial < currentSocial) return false;
    // CDN cannot overwrite an accepted API URL unless CDN is newer.
    if (candidateSource === 'live' && currentSource === 'api') return false;
    // Freshness cannot be proven from equal timestamps. A cached payload must not beat a new fetch.
    return isFetchedSource(candidateSource) && isUntrustedSource(currentSource);
  }

  const candidateRev = portfolioRevision(candidate);
  const currentRev = portfolioRevision(current);
  if (candidateRev > currentRev) return true;
  if (candidateRev < currentRev) return false;
  return isFetchedSource(candidateSource) || candidateSource === currentSource;
}

export function pickFresherPortfolio(primary, secondary, primarySource = 'api', secondarySource = 'live') {
  if (!isPortfolioShape(primary)) return isPortfolioShape(secondary) ? secondary : null;
  if (!isPortfolioShape(secondary)) return primary;
  return shouldAcceptPortfolio(secondary, primary, {
    candidateSource: secondarySource,
    currentSource: primarySource,
  }) ? secondary : primary;
}

export function canTrustSocialLinks({ accepted, cdn = null, api = null, portfolio = null } = {}) {
  if (!isPortfolioShape(accepted)) return false;

  const acceptedSignature = socialSignature(accepted);
  const portfolioMatches = isPortfolioShape(portfolio) && socialSignature(portfolio) === acceptedSignature;
  const apiMatches = isPortfolioShape(api) && socialSignature(api) === acceptedSignature;
  const cdnMatches = isPortfolioShape(cdn) && socialSignature(cdn) === acceptedSignature;
  const apiSource = isPortfolioShape(portfolio) ? portfolio : (isPortfolioShape(api) ? api : null);

  if (portfolioMatches || apiMatches) {
    // Successful API data is authoritative when CDN cannot prove a newer social revision.
    return true;
  }

  if (cdnMatches && apiSource) {
    if (socialUrlsAgree(cdn, apiSource)) return true;
    return socialRevision(cdn) > socialRevision(apiSource);
  }

  return false;
}

function apiBase() {
  const configured = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';
  const base = configured.replace(/\/+$/, '');
  return base.endsWith('/api') ? base : `${base}/api`;
}

function cdnBootstrapUrl() {
  return import.meta.env.VITE_BOOTSTRAP_URL || DEFAULT_CDN_BOOTSTRAP_URL;
}

function dedupe(key, factory) {
  if (inflightRequests.has(key)) return inflightRequests.get(key);
  const request = Promise.resolve()
    .then(factory)
    .finally(() => {
      if (inflightRequests.get(key) === request) inflightRequests.delete(key);
    });
  inflightRequests.set(key, request);
  return request;
}

async function fetchJson(url, { signal, cache = 'default', timeoutMs = BOOTSTRAP_TIMEOUT_MS.api } = {}) {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timeoutId = window.setTimeout(() => controller?.abort(), timeoutMs);
  const onAbort = () => controller?.abort();
  if (signal) {
    if (signal.aborted) controller?.abort();
    else signal.addEventListener('abort', onAbort, { once: true });
  }

  try {
    const response = await fetch(url, {
      signal: controller?.signal || signal,
      cache,
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) return null;
    const payload = await response.json().catch(() => null);
    return unwrapPortfolio(payload);
  } catch {
    return null;
  } finally {
    window.clearTimeout(timeoutId);
    if (signal) signal.removeEventListener('abort', onAbort);
  }
}

async function readEarlyPromise(promise, timeoutMs) {
  if (!promise || typeof promise.then !== 'function') return null;
  let timeoutId;
  try {
    const payload = await Promise.race([
      promise,
      new Promise((resolve) => {
        timeoutId = window.setTimeout(() => resolve(null), timeoutMs);
      }),
    ]);
    return unwrapPortfolio(payload);
  } catch {
    return null;
  } finally {
    if (timeoutId) window.clearTimeout(timeoutId);
  }
}

export async function loadLiveCdnBootstrap({ signal } = {}) {
  return dedupe('cdn', async () => {
    if (!consumedEarlyCdn) {
      consumedEarlyCdn = true;
      const early = typeof window !== 'undefined' ? window.__PORTFOLIO_LIVE_BOOTSTRAP_PROMISE__ : null;
      // Use the index.html request once. Do not start a second CDN timeout in the same attempt.
      return readEarlyPromise(early, BOOTSTRAP_TIMEOUT_MS.cdn);
    }

    return fetchJson(cdnBootstrapUrl(), {
      signal,
      cache: 'no-cache',
      timeoutMs: BOOTSTRAP_TIMEOUT_MS.cdn,
    });
  });
}

export async function loadApiBootstrap({ signal } = {}) {
  return dedupe('api-bootstrap', () => fetchJson(`${apiBase()}/portfolio/bootstrap`, {
    signal,
    cache: 'no-cache',
    timeoutMs: BOOTSTRAP_TIMEOUT_MS.api,
  }));
}

export async function loadStaticBootstrap({ signal } = {}) {
  return dedupe('static', async () => {
    if (!consumedEarlyStatic) {
      consumedEarlyStatic = true;
      const early = typeof window !== 'undefined' ? window.__PORTFOLIO_STATIC_BOOTSTRAP_PROMISE__ : null;
      const fromEarly = await readEarlyPromise(early, BOOTSTRAP_TIMEOUT_MS.static);
      if (fromEarly) return fromEarly;
    }

    return fetchJson(STATIC_BOOTSTRAP_PATH, {
      signal,
      cache: 'default',
      timeoutMs: BOOTSTRAP_TIMEOUT_MS.static,
    });
  });
}

/**
 * First successful live source, used only to paint profile content quickly.
 * Social URLs stay unverified until CDN and API bootstrap are both considered.
 */
export async function loadLivePortfolioBootstrap({ signal } = {}) {
  const cdnPromise = loadLiveCdnBootstrap({ signal });
  const apiPromise = loadApiBootstrap({ signal });

  const firstLive = await new Promise((resolve) => {
    let pending = 2;
    const consider = (data) => {
      if (data) {
        resolve(data);
        return;
      }
      pending -= 1;
      if (pending === 0) resolve(null);
    };
    cdnPromise.then(consider, () => consider(null));
    apiPromise.then(consider, () => consider(null));
  });

  return firstLive;
}

export async function loadPortfolioBootstrap({ signal } = {}) {
  const live = await loadLivePortfolioBootstrap({ signal });
  if (live) return live;
  return loadStaticBootstrap({ signal });
}

export function startLiveRevalidation({ signal } = {}) {
  return {
    cdn: loadLiveCdnBootstrap({ signal }),
    api: loadApiBootstrap({ signal }),
  };
}

/**
 * Revalidate against live sources. Callers that need API independence should use startLiveRevalidation.
 */
export async function revalidatePortfolioSources({ signal } = {}) {
  const pending = startLiveRevalidation({ signal });
  const api = await pending.api;
  const cdn = await pending.cdn;
  const live = pickFresherPortfolio(api, cdn, 'api', 'live');
  if (live) {
    return {
      data: live,
      source: api && live === api ? 'api' : 'live',
      cdn,
      api,
    };
  }
  const fallback = await loadStaticBootstrap({ signal });
  return fallback ? { data: fallback, source: 'static', cdn, api } : { data: null, source: null, cdn, api };
}
