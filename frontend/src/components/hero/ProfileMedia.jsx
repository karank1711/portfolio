import { useEffect, useRef, useState } from 'react';
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion.js';

function isVideoPath(url) {
  if (!url || typeof url !== 'string') return false;
  const clean = url.split('?')[0].toLowerCase();
  return clean.endsWith('.mp4') || clean.endsWith('.webm') || clean.includes('/videos/');
}

function shouldSkipVideo() {
  if (typeof navigator === 'undefined') return false;
  try {
    const connection = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
    if (connection?.saveData) return true;
    const type = connection?.effectiveType;
    // Keep poster-only on constrained networks; Hero text never depends on MP4.
    if (type === 'slow-2g' || type === '2g' || type === '3g') return true;
  } catch {
    // Ignore connection API gaps.
  }
  return false;
}

export function ProfileMedia({
  mediaType = 'image',
  mediaUrl,
  imageUrl,
  alt = '',
}) {
  const reduceMotion = usePrefersReducedMotion();
  const [videoFailed, setVideoFailed] = useState(false);
  const [inView, setInView] = useState(false);
  const [videoReady, setVideoReady] = useState(false);
  const rootRef = useRef(null);
  const videoRef = useRef(null);

  const activeImage = imageUrl || (!isVideoPath(mediaUrl) ? mediaUrl : '');
  const wantsVideo = mediaType === 'video' && Boolean(mediaUrl) && !videoFailed;
  const allowVideo = wantsVideo && !reduceMotion && !shouldSkipVideo() && inView;
  const isVideo = allowVideo && videoReady;

  useEffect(() => {
    setVideoFailed(false);
    setVideoReady(false);
  }, [mediaUrl, mediaType]);

  useEffect(() => {
    if (!wantsVideo || reduceMotion || shouldSkipVideo()) return undefined;
    const node = rootRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') {
      setInView(true);
      return undefined;
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setInView(true);
          observer.disconnect();
        }
      },
      { rootMargin: '80px', threshold: 0.01 },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [wantsVideo, reduceMotion, mediaUrl]);

  useEffect(() => {
    if (!allowVideo) return undefined;

    let cancelled = false;
    let idleId = 0;
    let timeoutId = 0;

    const arm = () => {
      if (cancelled) return;
      setVideoReady(true);
    };

    // Poster paints first; attach the MP4 only after idle so LCP can settle on text/poster.
    if (typeof window !== 'undefined' && 'requestIdleCallback' in window) {
      idleId = window.requestIdleCallback(arm, { timeout: 3500 });
    } else {
      timeoutId = window.setTimeout(arm, 1200);
    }

    return () => {
      cancelled = true;
      if (idleId && typeof window !== 'undefined' && 'cancelIdleCallback' in window) {
        window.cancelIdleCallback(idleId);
      }
      if (timeoutId) window.clearTimeout(timeoutId);
    };
  }, [allowVideo, mediaUrl]);

  useEffect(() => {
    if (!isVideo || !videoRef.current) return undefined;
    const el = videoRef.current;
    el.muted = true;
    el.defaultMuted = true;
    const playPromise = el.play();
    if (playPromise !== undefined) {
      playPromise.catch(() => {
        // Silent catch for browser autoplay restrictions — poster remains visible.
      });
    }
    return undefined;
  }, [isVideo, mediaUrl]);

  return (
    <div ref={rootRef} className="relative aspect-square w-full overflow-hidden rounded-[0.9rem] sm:rounded-[1.2rem] bg-surface">
      {activeImage ? (
        <img
          src={activeImage}
          alt={alt}
          crossOrigin="anonymous"
          fetchPriority="high"
          decoding="async"
          width={680}
          height={680}
          className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-300 ${
            isVideo ? 'opacity-0' : 'opacity-100'
          }`}
        />
      ) : null}
      {isVideo ? (
        <video
          ref={videoRef}
          src={mediaUrl}
          poster={activeImage || undefined}
          autoPlay
          muted
          loop
          playsInline
          preload="none"
          onError={() => setVideoFailed(true)}
          className="absolute inset-0 h-full w-full object-cover"
        />
      ) : null}
    </div>
  );
}
