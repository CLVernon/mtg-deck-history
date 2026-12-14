import { backupContentHash, type Backup } from './backup';
import type { Tombstone } from './types';

/**
 * Three-way-ish merge of two copies of the data using per-row `updated_at`
 * and tombstones. Deterministic: both devices merging the same two copies
 * produce the same result, so after one round trip they agree.
 *
 * Rules, per row (matched by uid):
 *  - present on one side only: kept, unless a tombstone at least as new as it says it was deleted;
 *  - present on both: the newer `updated_at` wins, local wins ties, except
 *    that two copies with the same `updated_at` but different content (one
 *    was saved by an app version that did not know some fields yet) resolve
 *    to the fuller copy, re-stamped `now` so every device adopts it;
 *  - a row edited after it was deleted elsewhere comes back (and the tombstone is dropped);
 *  - rows whose parent deck/version is gone are dropped;
 *  - two versions of one deck with the same number: the later-created one is renumbered.
 */
export type MergeResult = {
  merged: Backup;
  added: number;
  updated: number;
  deleted: number;
  /** The merged data differs from `local`: the device must import it. */
  localChanged: boolean;
  /** The merged data differs from `remote`: it must be pushed. */
  remoteChanged: boolean;
};

type Row = { uid: string; updated_at: string };

export function mergeBackups(local: Backup, remote: Backup, now: string = new Date().toISOString()): MergeResult {
  const tombstones = new Map<string, Tombstone>();
  for (const t of [...local.tombstones, ...remote.tombstones]) {
    const prev = tombstones.get(t.uid);
    if (!prev || t.deleted_at > prev.deleted_at) tombstones.set(t.uid, t);
  }

  let added = 0;
  let updated = 0;
  let deleted = 0;

  function mergeRows<T extends Row>(localRows: T[], remoteRows: T[]): T[] {
    const l = new Map(localRows.map((r) => [r.uid, r]));
    const r = new Map(remoteRows.map((r) => [r.uid, r]));
    const out: T[] = [];
    for (const uid of new Set([...l.keys(), ...r.keys()])) {
      const a = l.get(uid);
      const b = r.get(uid);
      let pick = a && b ? (b.updated_at > a.updated_at ? b : a) : (a ?? b)!;
      let fromRemote = pick !== a;
      if (a && b && a.updated_at === b.updated_at && !sameContent(a, b)) {
        // Same edit, different content: one copy lost fields. Keep the
        // fuller one and give it a new timestamp so the other side takes it.
        const winner = fullness(b) > fullness(a) ? b : a;
        pick = { ...winner, updated_at: now };
        fromRemote = winner === b;
      }
      const tomb = tombstones.get(uid);
      if (tomb && tomb.deleted_at >= pick.updated_at) {
        if (a) deleted += 1;
        continue;
      }
      if (tomb) tombstones.delete(uid); // edited after deletion: the edit wins
      if (!a) added += 1;
      else if (fromRemote) updated += 1;
      out.push(pick);
    }
    return out;
  }

  const decks = mergeRows(local.decks, remote.decks);
  const deckUids = new Set(decks.map((d) => d.uid));

  let versions = mergeRows(local.deck_versions, remote.deck_versions).filter((v) => deckUids.has(v.deck_uid));
  versions = renumberDuplicates(versions, now);
  const versionUids = new Set(versions.map((v) => v.uid));

  const guides = mergeRows(local.sideboard_guide_entries, remote.sideboard_guide_entries).filter((g) =>
    versionUids.has(g.version_uid)
  );
  const matches = mergeRows(local.matches, remote.matches).filter((m) => deckUids.has(m.deck_uid) && versionUids.has(m.version_uid));

  const merged: Backup = {
    app: 'mtg-deck-history',
    format: 2,
    exported_at: now,
    decks: sortRows(decks),
    deck_versions: sortRows(versions),
    sideboard_guide_entries: sortRows(guides),
    matches: sortRows(matches),
    tombstones: [...tombstones.values()].sort((x, y) => (x.uid < y.uid ? -1 : 1)),
  };

  const mergedHash = backupContentHash(merged);
  return {
    merged,
    added,
    updated,
    deleted,
    localChanged: mergedHash !== backupContentHash(local),
    remoteChanged: mergedHash !== backupContentHash(remote),
  };
}

function sameContent(a: object, b: object): boolean {
  const keys = [...new Set([...Object.keys(a), ...Object.keys(b)])].sort();
  const ra = a as Record<string, unknown>;
  const rb = b as Record<string, unknown>;
  return keys.every((k) => JSON.stringify(ra[k] ?? null) === JSON.stringify(rb[k] ?? null));
}

/** How many fields carry something: non-empty strings, non-zero numbers, true, non-empty arrays. */
function fullness(row: object): number {
  return Object.values(row as Record<string, unknown>).filter((v) =>
    typeof v === 'string' ? v !== '' : typeof v === 'number' ? v !== 0 : Array.isArray(v) ? v.length > 0 : v === true
  ).length;
}

function sortRows<T extends { uid: string; created_at: string }>(rows: T[]): T[] {
  return [...rows].sort((a, b) => (a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : a.uid < b.uid ? -1 : 1));
}

function renumberDuplicates<
  T extends { uid: string; deck_uid: string; version_number: number; minor_number: number; created_at: string; updated_at: string },
>(versions: T[], now: string): T[] {
  const byDeck = new Map<string, T[]>();
  for (const v of versions) byDeck.set(v.deck_uid, [...(byDeck.get(v.deck_uid) ?? []), v]);
  const out: T[] = [];
  for (const group of byDeck.values()) {
    const ordered = [...group].sort(
      (a, b) =>
        a.version_number - b.version_number ||
        a.minor_number - b.minor_number ||
        (a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : a.uid < b.uid ? -1 : 1)
    );
    const used = new Set<string>();
    const maxMinor = new Map<number, number>();
    for (const v of ordered) {
      const key = `${v.version_number}.${v.minor_number}`;
      if (used.has(key)) {
        // Two devices numbered a version the same way; the later one becomes the next point release.
        const minor = (maxMinor.get(v.version_number) ?? 0) + 1;
        out.push({ ...v, minor_number: minor, updated_at: now });
        used.add(`${v.version_number}.${minor}`);
        maxMinor.set(v.version_number, minor);
      } else {
        used.add(key);
        maxMinor.set(v.version_number, Math.max(maxMinor.get(v.version_number) ?? 0, v.minor_number));
        out.push(v);
      }
    }
  }
  return out;
}
