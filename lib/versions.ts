/**
 * Version numbering: a major change starts a new whole number (v1 → v2), a
 * minor change appends a point number (v1 → v1.1 → v1.2). Minor 0 is shown
 * without the point.
 */
export type VersionKind = 'major' | 'minor';

export type VersionNumber = { version_number: number; minor_number: number };

export function versionName(v: VersionNumber): string {
  return v.minor_number > 0 ? `v${v.version_number}.${v.minor_number}` : `v${v.version_number}`;
}

/** "v1.1 · label" when there is a label, otherwise just the number. */
export function versionTitle(v: VersionNumber & { label?: string | null }, separator = ' · '): string {
  return v.label ? `${versionName(v)}${separator}${v.label}` : versionName(v);
}

/** Highest first: by major, then minor. */
export function compareVersionsDesc(a: VersionNumber, b: VersionNumber): number {
  return b.version_number - a.version_number || b.minor_number - a.minor_number;
}

/**
 * The number a new version gets. The first version is always v1. Afterwards a
 * major change is the next whole number and a minor change is the next point
 * number after the highest existing version.
 */
export function nextVersionNumber(existing: VersionNumber[], kind: VersionKind): VersionNumber {
  if (existing.length === 0) return { version_number: 1, minor_number: 0 };
  const latest = [...existing].sort(compareVersionsDesc)[0];
  if (kind === 'major') return { version_number: latest.version_number + 1, minor_number: 0 };
  return { version_number: latest.version_number, minor_number: latest.minor_number + 1 };
}

/** The version(s) some matches were played with, in the order given (newest first from the repository): "v2" or "v2, v1.1". */
export function versionsPlayed(matches: ({ version_id: number } & VersionNumber)[]): string {
  const seen = new Map<number, string>();
  for (const m of matches) if (!seen.has(m.version_id)) seen.set(m.version_id, versionName(m));
  return [...seen.values()].join(', ');
}
