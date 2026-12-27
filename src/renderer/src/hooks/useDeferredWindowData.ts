import { useEffect, useRef, useState, useTransition } from 'react';

const MAX_CACHE_ENTRIES = 8;

/**
 * Progressive / deferred window loader for large multi-year datasets.
 * - Immediately serves cached windows in O(1) via an internal LRU map.
 * - On rapid navigation (spamming prev/next year), cancels intermediate work
 *   and schedules computation inside React.startTransition + rAF so slide/fade
 *   animations never drop a frame.
 */
export function useDeferredWindowData<T>(
  cacheKey: string,
  compute: () => T,
  depsKey: unknown
): { value: T; isPending: boolean } {
  const cacheRef = useRef<Map<string, T>>(new Map());
  const lastDepsRef = useRef<unknown>(depsKey);
  const computeRef = useRef(compute);
  computeRef.current = compute;

  // Invalidate LRU cache when underlying data reference changes
  if (lastDepsRef.current !== depsKey) {
    lastDepsRef.current = depsKey;
    cacheRef.current.clear();
  }

  const readOrComputeImmediate = (key: string): T => {
    const hit = cacheRef.current.get(key);
    if (hit !== undefined) {
      // Refresh LRU order
      cacheRef.current.delete(key);
      cacheRef.current.set(key, hit);
      return hit;
    }
    const fresh = computeRef.current();
    cacheRef.current.set(key, fresh);
    if (cacheRef.current.size > MAX_CACHE_ENTRIES) {
      const oldestKey = cacheRef.current.keys().next().value;
      if (oldestKey !== undefined) cacheRef.current.delete(oldestKey);
    }
    return fresh;
  };

  const [value, setValue] = useState<T>(() => readOrComputeImmediate(cacheKey));
  const [isPending, startTransition] = useTransition();
  const activeKeyRef = useRef(cacheKey);
  const lastComputedKeyRef = useRef(cacheKey);
  const lastComputedDepsRef = useRef(depsKey);

  useEffect(() => {
    activeKeyRef.current = cacheKey;

    // Fast path: already cached for this exact depsKey -> instant O(1)
    const cached = cacheRef.current.get(cacheKey);
    if (cached !== undefined && lastComputedDepsRef.current === depsKey) {
      if (lastComputedKeyRef.current !== cacheKey) {
        lastComputedKeyRef.current = cacheKey;
        setValue(cached);
      }
      return;
    }

    // Defer heavy recalculation to next frame inside a transition so slide animation starts immediately
    let cancelled = false;
    const rafId = window.requestAnimationFrame(() => {
      if (cancelled || activeKeyRef.current !== cacheKey) return;
      startTransition(() => {
        if (cancelled || activeKeyRef.current !== cacheKey) return;
        const fresh = readOrComputeImmediate(cacheKey);
        lastComputedKeyRef.current = cacheKey;
        lastComputedDepsRef.current = depsKey;
        setValue(fresh);
      });
    });

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(rafId);
    };
  }, [cacheKey, depsKey]);

  return { value, isPending };
}
