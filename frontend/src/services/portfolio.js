import { api } from '@/services/api.js';

const projectCache = new Map();
let inflightPortfolio = null;

export function getPortfolio() {
  // Reuse only an in-flight request. Failed or settled responses are not cached.
  if (inflightPortfolio) return inflightPortfolio;

  inflightPortfolio = api('/portfolio', { method: 'GET', cache: 'no-store' }).finally(() => {
    inflightPortfolio = null;
  });
  return inflightPortfolio;
}

export function getProject(slug, preview) {
  const cacheKey = `${slug}:${preview || ''}`;
  if (!preview && projectCache.has(cacheKey)) {
    return projectCache.get(cacheKey);
  }
  const query = preview ? `?preview=${encodeURIComponent(preview)}` : '';
  const promise = api(`/projects/slug/${encodeURIComponent(slug)}${query}`).catch((err) => {
    projectCache.delete(cacheKey);
    throw err;
  });
  if (!preview) {
    projectCache.set(cacheKey, promise);
  }
  return promise;
}

export function prefetchProject(slug) {
  if (!slug || projectCache.has(`${slug}:`)) return;
  getProject(slug).catch(() => {});
}

export function sendMessage(body) {
  return api('/contact', { method: 'POST', body });
}
