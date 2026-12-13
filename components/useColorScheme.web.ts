import { useSyncExternalStore } from 'react';

// Static rendering has no window; the server snapshot is always 'light' and the
// client switches to the real preference after hydration without a mismatch.
const query = typeof window !== 'undefined' && 'matchMedia' in window ? window.matchMedia('(prefers-color-scheme: dark)') : null;

function subscribe(onChange: () => void) {
  query?.addEventListener('change', onChange);
  return () => query?.removeEventListener('change', onChange);
}

export function useColorScheme(): 'light' | 'dark' {
  return useSyncExternalStore<'light' | 'dark'>(
    subscribe,
    () => (query?.matches ? 'dark' : 'light'),
    () => 'light'
  );
}
