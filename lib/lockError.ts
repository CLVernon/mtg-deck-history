/**
 * Whether an error means the database file is held by another tab or
 * window. The web SQLite worker passes only the error's message to the
 * page (a DOMException's name does not survive the trip), and Chrome's
 * text for a taken OPFS access handle is "No modification allowed."
 */
export function isDatabaseLockedError(e: unknown): boolean {
  const message = e instanceof Error ? `${e.name} ${e.message}` : String(e);
  return /NoModificationAllowedError|no modification allowed|access handle|database is locked|SQLITE_BUSY/i.test(message);
}
