/**
 * Installed web app only (display-mode standalone): keeps a guard entry at
 * the very bottom of the browser history, so the Android back button on the
 * first page has somewhere to land that is still this document. Without it
 * the browser steps out of the document and the installed app is left
 * showing an empty page. Reaching the guard steps forward again at once,
 * and the router never hears about it: this module runs before the router
 * mounts, so its listener comes first and stops the event there. Leaving
 * the app is what the system home button is for.
 */
const GUARD = { guard: true } as const;

if (typeof window !== 'undefined' && isStandalone()) {
  // Runs while the document still has its single launch entry: that entry
  // becomes the guard and a copy of it (same URL, no state yet) goes on top
  // for the router to take over.
  const href = window.location.href;
  window.history.replaceState(GUARD, '', href);
  window.history.pushState(null, '', href);
  window.addEventListener('popstate', (e: PopStateEvent) => {
    if (!(e.state as { guard?: boolean } | null)?.guard) return;
    e.stopImmediatePropagation();
    window.history.go(1);
  });
}

/** Imported for its side effect; see above. Returns a no-op cleanup so a layout effect can call it. */
export function installBackGuard(): () => void {
  return () => {};
}

function isStandalone(): boolean {
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return nav.standalone === true || (typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches);
}
