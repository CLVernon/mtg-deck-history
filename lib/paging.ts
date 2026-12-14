/** Page maths for long lists. Pages are 0-based. */
export function pageCount(total: number, pageSize: number): number {
  return Math.max(1, Math.ceil(total / pageSize));
}

/** Keeps a page index inside the valid range, which can shrink when rows are deleted. */
export function clampPage(page: number, total: number, pageSize: number): number {
  return Math.min(Math.max(0, page), pageCount(total, pageSize) - 1);
}

export function pageSlice<T>(items: T[], page: number, pageSize: number): T[] {
  const p = clampPage(page, items.length, pageSize);
  return items.slice(p * pageSize, p * pageSize + pageSize);
}

/** "1–10 of 42" for the summary line. */
export function pageLabel(page: number, total: number, pageSize: number): string {
  if (total === 0) return '0 of 0';
  const p = clampPage(page, total, pageSize);
  const from = p * pageSize + 1;
  const to = Math.min(total, from + pageSize - 1);
  return `${from}–${to} of ${total}`;
}
