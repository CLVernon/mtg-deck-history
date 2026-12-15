/**
 * Native: the app is the only process that opens its database, so there is
 * nothing to coordinate. See instanceLock.web.ts for the browser version.
 */
export const YIELD_PAGE = 'yield.html';

export { isDatabaseLockedError } from './lockError';

export async function claimInstance(_onSuperseded: () => void): Promise<void> {}
