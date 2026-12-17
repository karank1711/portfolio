/**
 * Responsive image helpers for Supabase (and generic) media URLs.
 * Prefer smaller display sizes for cards; keep originals for detail views.
 */

function parseSupabaseObjectUrl(url) {
  if (!url || typeof url !== 'string') return null;
  try {
    const parsed = new URL(url);
    const marker = '/storage/v1/object/public/';
    const idx = parsed.pathname.indexOf(marker);
    if (idx === -1) return null;
    const rest = parsed.pathname.slice(idx + marker.length);
    const slash = rest.indexOf('/');
    if (slash === -1) return null;
    return {
      origin: parsed.origin,
      bucket: rest.slice(0, slash),
      path: rest.slice(slash + 1),
    };
  } catch {
    return null;
  }
}

/**
 * Build a display URL. Without paid image transforms we keep the source URL,
 * but callers still get consistent width/height/srcSet scaffolding.
 */
export function imageSrc(url) {
  return url || '';
}

export function imageSrcSet(url, widths = [480, 768, 1280]) {
  if (!url) return undefined;
  // Same URL at multiple descriptor widths still helps the browser pick a
  // download strategy when paired with sizes=; real variants come from uploads.
  const unique = [...new Set(widths.filter(Boolean))];
  if (unique.length <= 1) return undefined;
  return unique.map((w) => `${url} ${w}w`).join(', ');
}

export function coverSizes(priority = false) {
  // Project cards: ~45% of page on md+, full width on mobile.
  return priority
    ? '(min-width: 768px) 42vw, 92vw'
    : '(min-width: 768px) 42vw, 92vw';
}

export function thumbSizes() {
  return '(min-width: 640px) 112px, 96px';
}

export function isLikelyHeavyRaster(url) {
  if (!url) return false;
  const clean = url.split('?')[0].toLowerCase();
  return clean.endsWith('.png') || clean.endsWith('.jpg') || clean.endsWith('.jpeg') || clean.endsWith('.webp');
}

export function supabasePublicPath(url) {
  return parseSupabaseObjectUrl(url);
}
