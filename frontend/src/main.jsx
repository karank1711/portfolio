import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { HelmetProvider } from 'react-helmet-async';
import App from '@/App.jsx';
import { PortfolioProvider } from '@/context/PortfolioContext.jsx';
import { ThemeProvider } from '@/context/ThemeContext.jsx';
import { loadPortfolioBootstrap } from '@/services/bootstrap.js';
import '@/styles/index.css';

const CACHE_KEY = 'portfolio_data_cache_v3';

function readCachedPortfolio() {
  try {
    const raw = sessionStorage.getItem(CACHE_KEY) || localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

/**
 * Resolve Hero-ready data before the first React paint when possible.
 * Prefer cache, then the early HTML bootstrap promise (CDN/build JSON).
 */
async function resolveInitialPortfolio() {
  const cached = readCachedPortfolio();
  if (cached) return cached;

  try {
    const boot = await Promise.race([
      loadPortfolioBootstrap(),
      new Promise((resolve) => {
        window.setTimeout(() => resolve(null), 450);
      }),
    ]);
    return boot || null;
  } catch {
    return null;
  }
}

async function start() {
  const initialPortfolio = await resolveInitialPortfolio();
  createRoot(document.getElementById('root')).render(
    <StrictMode>
      <HelmetProvider>
        <BrowserRouter>
          <ThemeProvider>
            <PortfolioProvider initialData={initialPortfolio}>
              <App />
            </PortfolioProvider>
          </ThemeProvider>
        </BrowserRouter>
      </HelmetProvider>
    </StrictMode>,
  );
}

start();
