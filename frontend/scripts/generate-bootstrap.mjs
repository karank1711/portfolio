/**
 * Build-time portfolio bootstrap for Vercel CDN first paint.
 * Fetches live public API (or PORTFOLIO_BOOTSTRAP_API) — never hardcodes content.
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const outPath = resolve(__dirname, '../public/portfolio-bootstrap.json');

const apiBase = (process.env.PORTFOLIO_BOOTSTRAP_API
  || process.env.VITE_API_URL
  || 'https://portfolio-6kzk.onrender.com/api')
  .replace(/\/+$/, '');
const portfolioUrl = apiBase.endsWith('/api')
  ? `${apiBase}/portfolio`
  : `${apiBase}/api/portfolio`;

async function main() {
  mkdirSync(dirname(outPath), { recursive: true });
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 45000);
  try {
    const response = await fetch(portfolioUrl, {
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new Error(`Bootstrap fetch failed: ${response.status}`);
    }
    const payload = await response.json();
    const data = payload?.data ?? payload;
    if (!data || typeof data !== 'object' || !data.profile) {
      throw new Error('Bootstrap payload missing profile');
    }
    writeFileSync(outPath, `${JSON.stringify(data)}\n`, 'utf8');
    console.log(`[bootstrap] wrote ${outPath} (${Buffer.byteLength(JSON.stringify(data))} bytes)`);
  } catch (error) {
    // Keep an existing bootstrap file if present so builds do not wipe first paint.
    console.warn(`[bootstrap] skipped refresh: ${error.message}`);
  } finally {
    clearTimeout(timer);
  }
}

main();
