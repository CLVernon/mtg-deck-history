/**
 * The web build keeps the SQLite file open through exclusive OPFS handles, so
 * only one tab or installed window can use the database at a time. Chrome on
 * Android shares storage between a tab and the installed app, which is the
 * common way to end up with two.
 *
 * Rule: the most recently opened instance wins. It takes a Web Lock with
 * `steal`, which rejects the previous holder's request; that instance then
 * navigates to a static hand-off page, which unloads its worker and releases
 * the file handles.
 */
export const YIELD_PAGE = 'yield.html';
/** Also hard-coded in public/yield.html, which waits for it to come free and returns to the app. */
const LOCK_NAME = 'mtg-deck-history-database';

export function isDatabaseLockedError(e: unknown): boolean {
  const message = e instanceof Error ? e.message : String(e);
  return /NoModificationAllowedError|access handle|database is locked|SQLITE_BUSY/i.test(message);
}

export async function claimInstance(onSuperseded: () => void): Promise<void> {
  if (typeof navigator === 'undefined' || !navigator.locks) return;
  await new Promise<void>((resolve) => {
    navigator.locks
      .request(LOCK_NAME, { steal: true }, () => {
        resolve();
        // Hold the lock for the life of this page.
        return new Promise<void>(() => {});
      })
      .catch((e: unknown) => {
        // Rejected with AbortError when a newer instance steals the lock.
        if (e instanceof Error && e.name === 'AbortError') onSuperseded();
        else resolve();
      });
  });
}
