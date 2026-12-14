import { parseBackup, type Backup } from './backup';
import type { Tombstone, TombstoneKind } from './types';

/**
 * Sync through the app's own Cloudflare Worker and D1 database
 * (see worker/). Rows travel one by one: the device pushes what changed
 * since its last push and pulls what other devices wrote since its cursor.
 * The same merge rules as GitHub sync decide conflicts (lib/merge.ts).
 */
export type CloudSyncConfig = {
  /** Worker URL, e.g. https://mtg-deck-history-sync.alice.workers.dev */
  url: string;
  token: string;
  autoSync: boolean;
};

export type CloudSyncMeta = {
  /** Server sequence number up to which this device has pulled. */
  cursor: number;
  /** This device's clock when it last pushed; rows stamped after it still need pushing. */
  pushedUpTo: string | null;
  /** Push every row next time (first sync, after importing a backup, or on request). */
  fullPush: boolean;
  lastSyncedAt: string | null;
};

export const emptyCloudMeta: CloudSyncMeta = { cursor: 0, pushedUpTo: null, fullPush: true, lastSyncedAt: null };

export type SyncRowKind = TombstoneKind;
export type SyncRow = { kind: SyncRowKind; uid: string; updated_at: string; deleted: 0 | 1; payload: string };

/** Accepts a bare host or a URL, returns "https://host" without a trailing slash, or null if unusable. */
export function normalizeWorkerUrl(input: string): string | null {
  let s = input.trim();
  if (s === '') return null;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) {
    if (!/^https?:\/\//i.test(s)) return null;
  } else {
    s = `https://${s}`;
  }
  try {
    const u = new URL(s);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    if (u.hostname === '') return null;
    return `${u.protocol}//${u.host}${u.pathname.replace(/\/+$/, '')}`;
  } catch {
    return null;
  }
}

export function backupToRows(b: Backup): SyncRow[] {
  const live = <T extends { uid: string; updated_at: string }>(kind: SyncRowKind, rows: T[]): SyncRow[] =>
    rows.map((r) => ({ kind, uid: r.uid, updated_at: r.updated_at, deleted: 0, payload: JSON.stringify(r) }));
  return [
    ...live('deck', b.decks),
    ...live('version', b.deck_versions),
    ...live('guide', b.sideboard_guide_entries),
    ...live('match', b.matches),
    ...b.tombstones.map((t) => ({ kind: t.kind, uid: t.uid, updated_at: t.deleted_at, deleted: 1 as const, payload: '{}' })),
  ];
}

/** The rows as a partial backup: each row validated like a backup file's, but rows may refer to decks or versions this device already holds. */
export function rowsToBackup(rows: SyncRow[], now: string = new Date().toISOString()): Backup {
  const parse = (payload: string): unknown => {
    try {
      return JSON.parse(payload);
    } catch {
      return null;
    }
  };
  const by = (kind: SyncRowKind) => rows.filter((r) => r.kind === kind && r.deleted === 0).map((r) => parse(r.payload)).filter((p) => p !== null);
  const tombstones: Tombstone[] = rows.filter((r) => r.deleted === 1).map((r) => ({ uid: r.uid, kind: r.kind, deleted_at: r.updated_at }));
  const raw = {
    app: 'mtg-deck-history',
    format: 2,
    exported_at: now,
    decks: by('deck'),
    deck_versions: by('version'),
    sideboard_guide_entries: by('guide'),
    matches: by('match'),
    tombstones,
  };
  return parseBackup(JSON.stringify(raw), { partial: true });
}

/** Rows stamped after `since` (all of them when `since` is null), minus exact copies of `skip`. */
export function changedSince(b: Backup, since: string | null, skip: SyncRow[] = []): SyncRow[] {
  const seen = new Set(skip.map(rowKey));
  return backupToRows(b).filter((r) => (since === null || r.updated_at > since) && !seen.has(rowKey(r)));
}

function rowKey(r: SyncRow): string {
  return `${r.kind}\u0000${r.uid}\u0000${r.updated_at}\u0000${r.deleted}`;
}

export class CloudError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'CloudError';
    this.status = status;
  }
}

type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

export class CloudClient {
  private config: Pick<CloudSyncConfig, 'url' | 'token'>;
  private fetchImpl: FetchLike;
  constructor(config: Pick<CloudSyncConfig, 'url' | 'token'>, fetchImpl?: FetchLike) {
    this.config = config;
    this.fetchImpl = fetchImpl ?? ((url, init) => fetch(url, init));
  }

  health(): Promise<{ ok: boolean; rows: number; seq: number }> {
    return this.request('GET', '/health');
  }

  pull(since: number, device: string, limit = 500): Promise<{ rows: SyncRow[]; next: number; more: boolean }> {
    const q = new URLSearchParams({ since: String(since), device, limit: String(limit) });
    return this.request('GET', `/pull?${q.toString()}`);
  }

  push(device: string, rows: SyncRow[]): Promise<{ accepted: number; seq: number }> {
    return this.request('POST', '/push', { device, rows });
  }

  replace(device: string, rows: SyncRow[]): Promise<{ accepted: number; seq: number }> {
    return this.request('POST', '/replace', { device, rows });
  }

  snapshot(): Promise<{ rows: SyncRow[]; seq: number }> {
    return this.request('GET', '/snapshot');
  }

  private async request<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
    const res = await this.fetchImpl(`${this.config.url}${path}`, {
      method,
      cache: 'no-store',
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${this.config.token}`,
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    let json: unknown = null;
    try {
      json = text === '' ? null : JSON.parse(text);
    } catch {
      json = null;
    }
    if (!res.ok) {
      const apiMessage = json && typeof json === 'object' && typeof (json as { error?: unknown }).error === 'string' ? (json as { error: string }).error : '';
      const hint =
        res.status === 401
          ? 'The sync token does not match the one set on the Worker.'
          : res.status === 404
            ? 'Nothing answers at that URL. Check the Worker address.'
            : res.status >= 500
              ? 'The Worker had trouble; the next sync will try again.'
              : '';
      throw new CloudError([`Sync server returned ${res.status}${apiMessage ? ` (${apiMessage})` : ''}.`, hint].filter(Boolean).join(' '), res.status);
    }
    if (json === null || typeof json !== 'object') throw new CloudError('The sync server did not answer with JSON. Check the Worker address.', res.status);
    return json as T;
  }
}

/** A random id for this install, so the server can leave out a device's own rows when it pulls. */
export function makeInstallId(): string {
  const bytes = new Uint8Array(12);
  const c = globalThis.crypto as { getRandomValues?: (a: Uint8Array) => void } | undefined;
  if (c?.getRandomValues) c.getRandomValues(bytes);
  else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
}
