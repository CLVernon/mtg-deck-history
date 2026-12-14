import { parseBackup, type Backup } from './backup';
import type { Tombstone, TombstoneKind } from './types';

/**
 * Sync through the app's shared Cloudflare Worker and D1 database
 * (see worker/). The user signs in with a passkey and gets a session
 * token. Rows travel one by one: each sync is a single request that
 * pushes what this device changed since its last push and brings back
 * what other devices wrote since its cursor. lib/merge.ts decides
 * conflicts.
 */
export type CloudUser = { id: string; name: string };

export type CloudSyncConfig = {
  /** Server URL, normally SYNC_SERVER_URL from constants/app.ts. */
  url: string;
  /** Session token issued at sign-in. */
  token: string;
  user: CloudUser;
  autoSync: boolean;
};

export type CloudPasskey = { id: string; label: string; created_at: string; last_used_at: string | null; backed_up: number };

/** Link codes: 8 characters from an alphabet without 0/O/1/I, shown as ABCD-EFGH. */
export const LINK_CODE_LENGTH = 8;

/** Uppercases and strips anything that is not a letter or digit (spaces, dashes, O/0 and I/1 mix-ups). */
export function normalizeLinkCode(input: string): string {
  return input.toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
}

export function formatLinkCode(code: string): string {
  const c = normalizeLinkCode(code);
  return c.length === LINK_CODE_LENGTH ? `${c.slice(0, 4)}-${c.slice(4)}` : c;
}

/** `force` applies a push whose deletions would remove most of the account, which the server otherwise refuses (409). */
export type SyncRequest = { device: string; cursor: number; push: SyncRow[]; limit?: number; force?: boolean };
export type SyncResponse = { rows: SyncRow[]; next: number; more: boolean; accepted: number };

export type CloudSyncMeta = {
  /** Server sequence number up to which this device has pulled. */
  cursor: number;
  /** This device's clock when it last pushed; rows stamped after it still need pushing. */
  pushedUpTo: string | null;
  /** Push every row next time (first sync, after importing a backup, or on request). */
  fullPush: boolean;
  lastSyncedAt: string | null;
  /** Until when pushes carry `force`: the user confirmed deletions the server refused as a wipe, and the next few must not be refused again. */
  forceUntil?: string | null;
};

export const emptyCloudMeta: CloudSyncMeta = { cursor: 0, pushedUpTo: null, fullPush: true, lastSyncedAt: null, forceUntil: null };

export type SyncRowKind = TombstoneKind;
export type SyncRow = { kind: SyncRowKind; uid: string; updated_at: string; deleted: 0 | 1; payload: string };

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

/** WebAuthn JSON shapes from @simplewebauthn; kept loose here so lib/ stays free of browser types. */
type OptionsJSON = unknown;
type CredentialJSON = object;

export class CloudClient {
  private url: string;
  private token: string | null;
  private fetchImpl: FetchLike;
  constructor(config: { url: string; token?: string | null }, fetchImpl?: FetchLike) {
    this.url = config.url;
    this.token = config.token ?? null;
    this.fetchImpl = fetchImpl ?? ((url, init) => fetch(url, init));
  }

  // Accounts (no token needed)
  registerOptions(name: string): Promise<{ options: OptionsJSON; challengeId: string }> {
    return this.request('POST', '/auth/register/options', { name });
  }
  register(challengeId: string, response: CredentialJSON, label: string): Promise<{ token: string; user: CloudUser }> {
    return this.request('POST', '/auth/register', { challengeId, response, label });
  }
  loginOptions(): Promise<{ options: OptionsJSON; challengeId: string }> {
    return this.request('POST', '/auth/login/options', {});
  }
  login(challengeId: string, response: CredentialJSON): Promise<{ token: string; user: CloudUser }> {
    return this.request('POST', '/auth/login', { challengeId, response });
  }
  linkDevice(code: string): Promise<{ token: string; user: CloudUser }> {
    return this.request('POST', '/auth/link', { code });
  }

  // Signed in
  me(): Promise<{ user: CloudUser; passkeys: CloudPasskey[]; rows: number; cap: number; seq: number }> {
    return this.request('GET', '/me');
  }
  sync(body: SyncRequest): Promise<SyncResponse> {
    return this.request('POST', '/sync', body);
  }
  replace(device: string, rows: SyncRow[]): Promise<{ accepted: number; seq: number }> {
    return this.request('POST', '/replace', { device, rows });
  }
  /** Undoes what this device deleted from the account in the last quarter of an hour. */
  restoreDeletions(device: string): Promise<{ restored: number; seq: number }> {
    return this.request('POST', '/restore', { device });
  }
  snapshot(): Promise<{ rows: SyncRow[]; seq: number }> {
    return this.request('GET', '/snapshot');
  }
  passkeyOptions(): Promise<{ options: OptionsJSON; challengeId: string }> {
    return this.request('POST', '/passkeys/options', {});
  }
  addPasskey(challengeId: string, response: CredentialJSON, label: string): Promise<{ passkey: CloudPasskey }> {
    return this.request('POST', '/passkeys', { challengeId, response, label });
  }
  createLinkCode(): Promise<{ code: string; expires_at: string }> {
    return this.request('POST', '/link/code', {});
  }
  removePasskey(id: string): Promise<{ ok: boolean }> {
    return this.request('DELETE', `/passkeys/${encodeURIComponent(id)}`);
  }
  deleteAccount(): Promise<{ ok: boolean }> {
    return this.request('DELETE', '/account');
  }

  private async request<T>(method: 'GET' | 'POST' | 'DELETE', path: string, body?: unknown): Promise<T> {
    const res = await this.fetchImpl(`${this.url}${path}`, {
      method,
      cache: 'no-store',
      headers: {
        Accept: 'application/json',
        ...(this.token ? { Authorization: `Bearer ${this.token}` } : {}),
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
          ? 'Sign in again with your passkey.'
          : res.status === 404 && this.token
            ? 'Sign out on this device, then sign in to another account or create a new one.'
            : res.status === 413 && !apiMessage
              ? 'The account has reached its row limit.'
            : res.status >= 500
              ? 'The sync server had trouble; the next sync will try again.'
              : '';
      const message = apiMessage || `Sync server returned ${res.status}.`;
      throw new CloudError(hint && !message.includes(hint) ? `${message} ${hint}` : message, res.status);
    }
    if (json === null || typeof json !== 'object') throw new CloudError('The sync server did not answer with JSON.', res.status);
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
