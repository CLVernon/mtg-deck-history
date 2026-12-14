/**
 * Native: the app is the only process that opens its database, so there is
 * nothing to coordinate. See instanceLock.web.ts for the browser version.
 */
export const YIELD_PAGE = 'yield.html';

export function isDatabaseLockedError(e: unknown): boolean {
  const message = e instanceof Error ? e.message : String(e);
  return /NoModificationAllowedError|access handle|database is locked|SQLITE_BUSY/i.test(message);
}

export async function claimInstance(_onSuperseded: () => void): Promise<void> {}
