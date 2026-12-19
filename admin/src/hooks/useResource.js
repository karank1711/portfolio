import { useCallback, useEffect, useRef, useState } from 'react';
import { api, isStaleSessionError, peekApiCache } from '@/services/api.js';

export function useResource(path) {
  const cached = peekApiCache(path);
  const [items, setItems] = useState(() => (Array.isArray(cached) ? cached : []));
  const [status, setStatus] = useState(() => (Array.isArray(cached) ? 'ready' : 'loading'));
  const [error, setError] = useState('');
  const requestIdRef = useRef(0);

  const reload = useCallback(async () => {
    const requestId = ++requestIdRef.current;
    setStatus((current) => (current === 'ready' ? 'ready' : 'loading'));
    try {
      const data = await api(path, { fresh: true });
      if (requestId !== requestIdRef.current) return null;
      setItems(Array.isArray(data) ? data : []);
      setError('');
      setStatus('ready');
      return data;
    } catch (err) {
      if (requestId !== requestIdRef.current || isStaleSessionError(err)) return null;
      setError(err.message || 'Unable to load');
      setStatus((current) => (current === 'ready' ? 'ready' : 'error'));
      return null;
    }
  }, [path]);

  useEffect(() => {
    reload();
    return () => {
      requestIdRef.current += 1;
    };
  }, [reload]);

  return { items, setItems, status, error, reload };
}
