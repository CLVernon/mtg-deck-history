/**
 * True when an error means the request never reached the server (no signal,
 * airplane mode, DNS down), as opposed to a response the server sent back.
 * fetch rejects with a TypeError in that case on every platform; the
 * messages differ by engine so only the type and a few phrases are checked.
 */
export function isNetworkError(e: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
  if (!(e instanceof Error)) return false;
  if (e.name === 'TypeError') return true;
  return /network request failed|failed to fetch|load failed|internet connection|network connection was lost/i.test(e.message);
}
