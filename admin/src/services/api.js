const TOKEN_KEY = 'portfolio.admin.token';

export class ApiError extends Error {
  constructor(message, status = 500) {
    super(message);
    this.status = status;
  }
}

export function getToken() {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token) {
  const next = token || null;
  const previous = getToken();
  if (next) localStorage.setItem(TOKEN_KEY, next);
  else localStorage.removeItem(TOKEN_KEY);
  if ((previous || null) !== next) resetAdminSession();
}

export function isStaleSessionError(error) {
  return Boolean(error?.staleSession);
}

function apiBase() {
  return import.meta.env.VITE_API_URL || 'http://localhost:5000/api';
}

const GET_CACHE_TTL_MS = 20 * 1000;
const getCache = new Map();
const inflightGets = new Map();
let cacheGeneration = 0;
let sessionEpoch = 0;

function sessionKey(token = getToken()) {
  return token || '';
}

export function invalidateAdminCache() {
  cacheGeneration += 1;
  getCache.clear();
  inflightGets.clear();
}

export function resetAdminSession() {
  sessionEpoch += 1;
  invalidateAdminCache();
}

function staleSessionError() {
  const error = new ApiError('Session changed', 401);
  error.staleSession = true;
  return error;
}

function sessionStillCurrent(tokenAtStart, epochAtStart) {
  return sessionEpoch === epochAtStart && sessionKey() === sessionKey(tokenAtStart);
}

export function peekApiCache(path) {
  const hit = getCache.get(path);
  if (!hit) return null;
  if (hit.token !== sessionKey() || hit.generation !== cacheGeneration) return null;
  return hit.data;
}

function rememberGet(path, data, token, generation) {
  if (generation !== cacheGeneration || sessionKey() !== sessionKey(token)) return;
  getCache.set(path, { data, at: Date.now(), token: sessionKey(token), generation });
}

export async function api(path, { method = 'GET', body, formData, fresh = false } = {}) {
  const headers = {};
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  let payload;
  if (formData) {
    payload = formData;
  } else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }

  const isGet = method === 'GET' && !formData;
  const tokenAtStart = token;
  const generationAtStart = cacheGeneration;
  const epochAtStart = sessionEpoch;
  const inflightKey = `${sessionKey(tokenAtStart)}::${generationAtStart}::${path}`;

  if (isGet && !fresh) {
    const hit = getCache.get(path);
    if (
      hit
      && hit.token === sessionKey(tokenAtStart)
      && hit.generation === generationAtStart
      && Date.now() - hit.at < GET_CACHE_TTL_MS
    ) {
      return hit.data;
    }
    if (inflightGets.has(inflightKey)) return inflightGets.get(inflightKey);
  }

  const request = (async () => {
    let response;
    try {
      response = await fetch(`${apiBase()}${path}`, { method, headers, body: payload });
    } catch {
      throw new ApiError('Unable to reach the server.', 0);
    }

    const json = await response.json().catch(() => ({}));
    if (!sessionStillCurrent(tokenAtStart, epochAtStart)) {
      throw staleSessionError();
    }
    if (response.status === 401 && !path.startsWith('/auth/login')) {
      setToken(null);
      window.dispatchEvent(new Event('admin:unauthorized'));
      throw new ApiError(json.message || 'Request failed', 401);
    }
    if (!response.ok || json.success === false) {
      throw new ApiError(json.message || 'Request failed', response.status);
    }
    if (isGet) rememberGet(path, json.data, tokenAtStart, generationAtStart);
    else invalidateAdminCache();
    return json.data;
  })();

  if (isGet) {
    inflightGets.set(inflightKey, request);
    const clearInflight = () => {
      if (inflightGets.get(inflightKey) === request) inflightGets.delete(inflightKey);
    };
    request.then(clearInflight, clearInflight);
  }

  return request;
}

export function uploadWithProgress(path, formData, { onProgress, timeout = 300000 } = {}) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${apiBase()}${path}`);
    const token = getToken();
    const epochAtStart = sessionEpoch;
    if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    xhr.timeout = timeout;

    if (xhr.upload && onProgress) {
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable && event.total > 0) {
          const percent = Math.min(100, Math.round((event.loaded / event.total) * 100));
          onProgress(percent);
        }
      };
    }

    xhr.onload = () => {
      let json = {};
      try {
        json = JSON.parse(xhr.responseText);
      } catch {}

      if (!sessionStillCurrent(token, epochAtStart)) {
        reject(staleSessionError());
        return;
      }

      if (xhr.status === 401) {
        setToken(null);
        window.dispatchEvent(new Event('admin:unauthorized'));
      }

      if (xhr.status >= 200 && xhr.status < 300 && json.success !== false) {
        invalidateAdminCache();
        resolve(json.data);
      } else {
        reject(new ApiError(json.message || `Upload failed with status ${xhr.status}`, xhr.status));
      }
    };

    xhr.onerror = () => {
      reject(new ApiError('Network error during upload. Please check your connection.', 0));
    };

    xhr.ontimeout = () => {
      reject(new ApiError('Upload timed out. The file took too long to transfer.', 0));
    };

    xhr.onabort = () => {
      reject(new ApiError('Upload was cancelled.', 0));
    };

    xhr.send(formData);
  });
}

export function siteUrl(path = '') {
  const base = import.meta.env.VITE_SITE_URL || 'http://localhost:5173';
  return `${base.replace(/\/$/, '')}${path}`;
}
