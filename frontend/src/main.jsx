import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { HelmetProvider } from 'react-helmet-async';
import App from '@/App.jsx';
import { PortfolioProvider } from '@/context/PortfolioContext.jsx';
import { ThemeProvider } from '@/context/ThemeContext.jsx';
import {
  isPortfolioShape,
  loadLivePortfolioBootstrap,
  loadStaticBootstrap,
  pickFresherPortfolio,
} from '@/services/bootstrap.js';
import '@/styles/index.css';

const CACHE_KEY = 'portfolio_data_cache_v3';
const FIRST_PAINT_WAIT_MS = 450;
const STATIC_FALLBACK_WAIT_MS = 150;

function readCachedPortfolio() {
  try {
    const raw = sessionStorage.getItem(CACHE_KEY) || localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return isPortfolioShape(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function wait(ms) {
  return new Promise((resolve) => {
    window.setTimeout(() => resolve(null), Math.max(0, ms));
  });
}

function remaining(deadline) {
  return Math.max(0, deadline - Date.now());
}

function trackPromise(promise) {
  const state = { settled: false, value: null };
  const tracked = Promise.resolve(promise).then(
    (value) => {
      state.settled = true;
      state.value = value;
      return value;
    },
    () => {
      state.settled = true;
      state.value = null;
      return null;
    },
  );
  return { tracked, state };
}

async function raceUntil(request, deadline) {
  if (request.state.settled) return request.state.value;
  const ms = remaining(deadline);
  if (ms <= 0) return null;
  return Promise.race([request.tracked, wait(ms)]);
}

async function readIfSettled(state) {
  await Promise.resolve();
  return state.settled ? state.value : null;
}

/**
 * Resolve Hero-ready data before the first React paint when possible.
 * Profile content can paint immediately. Social URLs stay unverified until revalidation.
 */
async function resolveInitialPortfolio() {
  const cached = readCachedPortfolio();
  const liveRequest = trackPromise(loadLivePortfolioBootstrap().catch(() => null));

  if (cached) {
    const readyLive = await readIfSettled(liveRequest.state);
    if (readyLive) {
      const fresher = pickFresherPortfolio(readyLive, cached, 'live', 'cache');
      if (fresher === readyLive) return { data: readyLive, source: 'live' };
    }
    return { data: cached, source: 'cache' };
  }

  const deadline = Date.now() + FIRST_PAINT_WAIT_MS;
  const staticRequest = trackPromise(loadStaticBootstrap().catch(() => null));

  try {
    const live = await raceUntil(liveRequest, deadline);
    if (live) return { data: live, source: 'live' };

    const fallback = await raceUntil(staticRequest, Date.now() + STATIC_FALLBACK_WAIT_MS);
    const lateLive = liveRequest.state.settled
      ? liveRequest.state.value
      : remaining(deadline) > 0
        ? await raceUntil(liveRequest, deadline)
        : await readIfSettled(liveRequest.state);
    if (lateLive) return { data: lateLive, source: 'live' };

    if (fallback) return { data: fallback, source: 'static' };
    return { data: null, source: null };
  } catch {
    const fallback = staticRequest.state.settled
      ? staticRequest.state.value
      : await raceUntil(staticRequest, Date.now() + STATIC_FALLBACK_WAIT_MS);
    return fallback ? { data: fallback, source: 'static' } : { data: null, source: null };
  }
}

async function start() {
  const initial = await resolveInitialPortfolio();
  const cached = readCachedPortfolio();
  const initialData = pickFresherPortfolio(initial.data, cached, initial.source || 'cache', 'cache')
    || initial.data
    || cached
    || null;
  const usedCache = Boolean(initialData && cached && initialData === cached);
  const initialSource = usedCache ? 'cache' : (initial.source || (cached ? 'cache' : null));

  createRoot(document.getElementById('root')).render(
    <StrictMode>
      <HelmetProvider>
        <BrowserRouter>
          <ThemeProvider>
            <PortfolioProvider
              initialData={initialData}
              initialSource={initialSource}
              initialSocialFresh={false}
            >
              <App />
            </PortfolioProvider>
          </ThemeProvider>
        </BrowserRouter>
      </HelmetProvider>
    </StrictMode>,
  );
}

start();
