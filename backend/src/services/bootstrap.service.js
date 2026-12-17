import { getSupabase } from '../config/supabase.js';

const BOOTSTRAP_BUCKET = 'profile';
const BOOTSTRAP_PATH = 'snapshots/portfolio-bootstrap.json';

let publishInflight = null;

/**
 * Publish the public portfolio snapshot to Supabase public storage so the
 * frontend can hydrate Hero/content from CDN without waiting on Render.
 */
export async function publishPortfolioBootstrap(portfolio) {
  if (!portfolio || typeof portfolio !== 'object') return null;
  if (publishInflight) return publishInflight;

  publishInflight = (async () => {
    try {
      const body = Buffer.from(JSON.stringify(portfolio), 'utf8');
      const supabase = getSupabase();
      const { error } = await supabase.storage.from(BOOTSTRAP_BUCKET).upload(BOOTSTRAP_PATH, body, {
        contentType: 'application/json; charset=utf-8',
        upsert: true,
        cacheControl: '60',
      });
      if (error) {
        console.error('Bootstrap snapshot upload failed:', error.message || error);
        return null;
      }
      const { data } = supabase.storage.from(BOOTSTRAP_BUCKET).getPublicUrl(BOOTSTRAP_PATH);
      return data?.publicUrl || null;
    } catch (error) {
      console.error('Bootstrap snapshot publish error:', error.message || error);
      return null;
    } finally {
      publishInflight = null;
    }
  })();

  return publishInflight;
}

export function getBootstrapPublicUrl() {
  try {
    const { data } = getSupabase().storage.from(BOOTSTRAP_BUCKET).getPublicUrl(BOOTSTRAP_PATH);
    return data?.publicUrl || null;
  } catch {
    return null;
  }
}

export { BOOTSTRAP_BUCKET, BOOTSTRAP_PATH };
