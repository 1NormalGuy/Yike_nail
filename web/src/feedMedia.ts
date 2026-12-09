import { useCallback, useEffect, useMemo, useState } from 'react';

type MediaResult = 'loaded' | 'failed';
type MediaState = { state: 'loading' | MediaResult; started: number };

export function useFeedMedia(sources: readonly string[], active: string | undefined, started: boolean) {
  const [media, setMedia] = useState(() => new Map<string, MediaState>());
  const wanted = useMemo(() => new Set(sources), [sources]);

  useEffect(() => {
    setMedia(previous => {
      let changed = false;
      const next = new Map<string, MediaState>();
      let pending = 0;
      for (const [source, value] of previous) {
        if (!wanted.has(source)) { changed = true; continue; }
        next.set(source, value);
        if (source !== active && value.state === 'loading') pending++;
      }
      const capacity = started ? 3 : 1;
      const requestStart = performance.now();
      for (const source of sources) {
        if (pending >= capacity) break;
        if (source === active || next.has(source)) continue;
        next.set(source, { state: 'loading', started: requestStart });
        changed = true;
        pending++;
      }
      return changed ? next : previous;
    });
  }, [active, media, sources, started, wanted]);

  const settle = useCallback((source: string, state: MediaResult) => {
    setMedia(previous => {
      if (previous.get(source)?.state === state) return previous;
      const next = new Map(previous);
      next.set(source, { state, started: performance.now() });
      return next;
    });
  }, []);

  const retry = useCallback(() => {
    const now = performance.now();
    setMedia(previous => {
      const next = new Map(previous);
      for (const [source, value] of previous) {
        if (source !== active && (value.state === 'failed' || (value.state === 'loading' && now - value.started >= 4500))) {
          next.delete(source);
        }
      }
      return next.size === previous.size ? previous : next;
    });
  }, [active]);

  useEffect(() => {
    window.addEventListener('online', retry);
    return () => window.removeEventListener('online', retry);
  }, [retry]);

  return { media, settle, retry };
}
