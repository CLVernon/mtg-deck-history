/**
 * lib/syncManager.ts against a real in-memory database and a stubbed sync
 * Worker: what one sync sends and stores, how pulled rows are merged, and
 * how the background controller moves between states.
 */
import type { SQLiteDatabase } from 'expo-sqlite';

import { emitChange, subscribeChanges, type ChangeKind } from '../../lib/changes';
import { emptyCloudMeta, type CloudSyncConfig, type SyncRow } from '../../lib/cloudSync';
import { createDeck, createMatch, deleteMatch, getLatestVersion, listDecks, listMatchesForDeck } from '../../lib/repo';
import { cloudSyncNow, getSyncStatus, keepAccountData, OfflineError, requestSyncNow, setActiveSyncController, startSyncController } from '../../lib/syncManager';
import { loadCloudMeta, saveCloudMeta, saveCloudSyncConfig } from '../../lib/syncStore';
import { migrateDatabase } from '../../lib/db';
import { openTestDatabase } from '../sqlite';

jest.mock('../../lib/settingsStore', () => {
  const map = new Map<string, string>();
  return {
    __store: map,
    settingsStore: {
      get: jest.fn(async (key: string) => map.get(key) ?? null),
      set: jest.fn(async (key: string, value: string) => {
        map.set(key, value);
      }),
      remove: jest.fn(async (key: string) => {
        map.delete(key);
      }),
    },
  };
});

const { __store: store } = jest.requireMock('../../lib/settingsStore') as { __store: Map<string, string> };

type Call = { url: string; method: string; headers: Record<string, string>; body: any };
let calls: Call[] = [];
type Answer = { body?: unknown; status?: number; fail?: Error };
let answers: Answer[] = [];
/** The answer used once the scripted ones run out. */
let fallback: Answer = { body: { rows: [], next: 0, more: false, accepted: 0 } };

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

beforeEach(() => {
  calls = [];
  answers = [];
  fallback = { body: { rows: [], next: 0, more: false, accepted: 0 } };
  store.clear();
  (global.fetch as jest.Mock).mockImplementation(async (url: string, init?: RequestInit) => {
    calls.push({ url, method: init?.method ?? 'GET', headers: (init?.headers as Record<string, string>) ?? {}, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    const a = answers.shift() ?? fallback;
    if (a.fail) throw a.fail;
    return json(a.body, a.status);
  });
});

const config: CloudSyncConfig = { url: 'https://sync.example', token: 'session-token', user: { id: 'u1', name: 'Chris' }, autoSync: true };
const deck = { name: 'Boros Energy', format: 'Modern', archetype: 'Aggro', notes: '', colors: 'RW', key_card: '', key_card_image: '' };
const version = { label: 'v1', moxfield_url: '', decklist: '', notes: '' };
const matchInput = (version_id: number) => ({
  version_id,
  opponent_name: 'Alice',
  event: 'FNM',
  event_uid: 'ev-1',
  opponent_deck: 'Amulet Titan',
  game_wins: 2,
  game_losses: 0,
  game_draws: 0,
  play_draw: 'play' as const,
  notes: '',
  game1_notes: '',
  game2_notes: '',
  game3_notes: '',
  sideboarded: '',
  played_at: '2026-12-05',
});

async function open(): Promise<SQLiteDatabase> {
  const db = openTestDatabase() as unknown as SQLiteDatabase;
  await migrateDatabase(db);
  return db;
}

/** Rows as another device would have pushed them: a deck with one version. */
function remoteDeckRows(uid: string, name: string, updated_at = '2026-12-10T00:00:00.000Z'): SyncRow[] {
  const d = { uid, name, format: 'Modern', archetype: '', notes: '', colors: '', key_card: '', key_card_image: '', created_at: updated_at, updated_at };
  const v = { uid: `${uid}-v1`, deck_uid: uid, version_number: 1, minor_number: 0, label: '', moxfield_url: '', decklist: '', notes: '', created_at: updated_at, updated_at };
  return [
    { kind: 'deck', uid, updated_at, deleted: 0, payload: JSON.stringify(d) },
    { kind: 'version', uid: v.uid, updated_at, deleted: 0, payload: JSON.stringify(v) },
  ];
}

function changesDuring<T>(fn: () => Promise<T>): Promise<[T, ChangeKind[]]> {
  const kinds: ChangeKind[] = [];
  const stop = subscribeChanges((k) => kinds.push(k));
  return fn().then((r) => {
    stop();
    return [r, kinds] as [T, ChangeKind[]];
  });
}

describe('cloudSyncNow', () => {
  it('first sync pushes every row in one request and records the server cursor', async () => {
    const db = await open();
    const id = await createDeck(db, deck, version);
    await createMatch(db, id, matchInput((await getLatestVersion(db, id))!.id));
    answers.push({ body: { rows: [], next: 17, more: false, accepted: 3 } });

    const outcome = await cloudSyncNow(db, config, 'device-a');

    expect(outcome).toEqual({ kind: 'pushed', matches: 1 });
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe('https://sync.example/sync');
    expect(calls[0].method).toBe('POST');
    expect(calls[0].headers.Authorization).toBe('Bearer session-token');
    expect(calls[0].body.device).toBe('device-a');
    expect(calls[0].body.cursor).toBe(0);
    expect(calls[0].body.force).toBeUndefined();
    expect(calls[0].body.push.map((r: SyncRow) => r.kind)).toEqual(['deck', 'version', 'match']);
    expect(calls[0].body.push.every((r: SyncRow) => r.deleted === 0 && JSON.parse(r.payload).uid === r.uid)).toBe(true);

    const meta = await loadCloudMeta();
    expect(meta.cursor).toBe(17);
    expect(meta.fullPush).toBe(false);
    expect(meta.pushedUpTo).not.toBeNull();
    expect(meta.lastSyncedAt).not.toBeNull();
    expect(meta.forceUntil).toBeNull();
  });

  it('a second sync pushes only what changed since, and nothing at all when nothing did', async () => {
    const db = await open();
    const id = await createDeck(db, deck, version);
    await cloudSyncNow(db, config, 'device-a');
    expect(await cloudSyncNow(db, config, 'device-a')).toEqual({ kind: 'nothing' });
    expect(calls[1].body.push).toEqual([]);

    await new Promise((r) => setTimeout(r, 5));
    const m = await createMatch(db, id, matchInput((await getLatestVersion(db, id))!.id));
    expect(await cloudSyncNow(db, config, 'device-a')).toEqual({ kind: 'pushed', matches: 1 });
    expect(calls[2].body.push.map((r: SyncRow) => r.kind)).toEqual(['match']);

    await new Promise((r) => setTimeout(r, 5));
    await deleteMatch(db, m);
    expect(await cloudSyncNow(db, config, 'device-a')).toEqual({ kind: 'pushed', matches: 0 });
    expect(calls[3].body.push).toHaveLength(1);
    expect(calls[3].body.push[0]).toMatchObject({ kind: 'match', deleted: 1 });
  });

  it('merges pulled rows into the database and tells screens the data was replaced', async () => {
    const db = await open();
    await createDeck(db, deck, version);
    answers.push({ body: { rows: remoteDeckRows('remote-deck', 'Amulet Titan'), next: 5, more: false, accepted: 2 } });
    const [outcome, kinds] = await changesDuring(() => cloudSyncNow(db, config, 'device-a'));
    expect(outcome).toEqual({ kind: 'merged', added: 2, updated: 0, deleted: 0, pushed: true });
    expect(kinds).toEqual(['replaced']);
    const names = (await listDecks(db)).map((d) => d.name).sort();
    expect(names).toEqual(['Amulet Titan', 'Boros Energy']);
    expect((await loadCloudMeta()).cursor).toBe(5);
  });

  it('a pulled deletion removes the local row', async () => {
    const db = await open();
    const id = await createDeck(db, deck, version);
    const m = await createMatch(db, id, matchInput((await getLatestVersion(db, id))!.id));
    const uid = (await listMatchesForDeck(db, id))[0].uid;
    await cloudSyncNow(db, config, 'device-a');
    answers.push({ body: { rows: [{ kind: 'match', uid, updated_at: '2099-01-01T00:00:00.000Z', deleted: 1, payload: '{}' }], next: 6, more: false, accepted: 0 } });
    const outcome = await cloudSyncNow(db, config, 'device-a');
    expect(outcome).toMatchObject({ kind: 'merged', deleted: 1, pushed: false });
    expect(await listMatchesForDeck(db, id)).toEqual([]);
    expect(m).toBeGreaterThan(0);
  });

  it('keeps pulling pages until the server has no more, pushing only on the first', async () => {
    const db = await open();
    await createDeck(db, deck, version);
    answers.push({ body: { rows: remoteDeckRows('r1', 'One'), next: 2, more: true, accepted: 2 } }, { body: { rows: remoteDeckRows('r2', 'Two'), next: 4, more: false, accepted: 0 } });
    const outcome = await cloudSyncNow(db, config, 'device-a');
    expect(outcome).toMatchObject({ kind: 'merged', added: 4 });
    expect(calls).toHaveLength(2);
    expect(calls[0].body.push.length).toBeGreaterThan(0);
    expect(calls[1].body).toMatchObject({ cursor: 2, push: [] });
    expect((await loadCloudMeta()).cursor).toBe(4);
    expect((await listDecks(db)).map((d) => d.name).sort()).toEqual(['Boros Energy', 'One', 'Two']);
  });

  it('a forced sync carries force and keeps forcing for the next quarter of an hour', async () => {
    const db = await open();
    const id = await createDeck(db, deck, version);
    await cloudSyncNow(db, config, 'device-a', { force: true });
    expect(calls[0].body.force).toBe(true);
    const meta = await loadCloudMeta();
    expect(meta.forceUntil).not.toBeNull();
    expect(Date.parse(meta.forceUntil!) - Date.now()).toBeGreaterThan(14 * 60 * 1000);

    await new Promise((r) => setTimeout(r, 5));
    await createMatch(db, id, matchInput((await getLatestVersion(db, id))!.id));
    await cloudSyncNow(db, config, 'device-a');
    expect(calls[1].body.force).toBe(true);

    await cloudSyncNow(db, config, 'device-a');
    expect(calls[2].body.force).toBeUndefined();

    await saveCloudMeta({ ...(await loadCloudMeta()), forceUntil: '2000-01-01T00:00:00.000Z' });
    await new Promise((r) => setTimeout(r, 5));
    await createMatch(db, id, matchInput((await getLatestVersion(db, id))!.id));
    await cloudSyncNow(db, config, 'device-a');
    expect(calls[3].body.force).toBeUndefined();
  });

  it('a refused wipe (409) is not retried and leaves the cursor alone', async () => {
    const db = await open();
    await createDeck(db, deck, version);
    answers.push({ body: { error: 'This would delete most of your account.' }, status: 409 });
    await expect(cloudSyncNow(db, config, 'device-a')).rejects.toMatchObject({ name: 'CloudError', status: 409, message: 'This would delete most of your account.' });
    expect(calls).toHaveLength(1);
    expect(await loadCloudMeta()).toEqual(emptyCloudMeta);
  });

  it('a rejected session (401) explains itself and is not retried', async () => {
    const db = await open();
    answers.push({ body: {}, status: 401 });
    await expect(cloudSyncNow(db, config, 'device-a')).rejects.toThrow(/Sign in again/);
    expect(calls).toHaveLength(1);
  });

  it('a server failure (5xx) is retried twice before giving up', async () => {
    jest.useFakeTimers();
    try {
      const db = await open();
      answers.push({ body: { error: 'boom' }, status: 503 }, { body: { error: 'boom' }, status: 503 }, { body: { rows: [], next: 1, more: false, accepted: 0 } });
      const pending = cloudSyncNow(db, config, 'device-a');
      await jest.advanceTimersByTimeAsync(10_000);
      expect(await pending).toEqual({ kind: 'nothing' });
      expect(calls).toHaveLength(3);

      calls = [];
      answers.push({ body: {}, status: 500 }, { body: {}, status: 500 }, { body: {}, status: 500 });
      const failing = cloudSyncNow(db, config, 'device-a');
      failing.catch(() => undefined);
      await jest.advanceTimersByTimeAsync(10_000);
      await expect(failing).rejects.toMatchObject({ status: 500 });
      expect(calls).toHaveLength(3);
    } finally {
      jest.useRealTimers();
    }
  });

  it('an unreachable server is an OfflineError that says whether changes are waiting', async () => {
    const db = await open();
    await createDeck(db, deck, version);
    answers.push({ fail: new TypeError('Network request failed') });
    const e = await cloudSyncNow(db, config, 'device-a').catch((err) => err);
    expect(e).toBeInstanceOf(OfflineError);
    expect(e.pendingChanges).toBe(true);
    expect(await loadCloudMeta()).toEqual(emptyCloudMeta);

    await cloudSyncNow(db, config, 'device-a');
    answers.push({ fail: new TypeError('Network request failed') });
    const e2 = await cloudSyncNow(db, config, 'device-a').catch((err) => err);
    expect(e2).toBeInstanceOf(OfflineError);
    expect(e2.pendingChanges).toBe(false);
  });
});

describe('keepAccountData', () => {
  it('restores this device\'s recent deletions on the server, forgets its tombstones and merges a snapshot', async () => {
    const db = await open();
    const id = await createDeck(db, deck, version);
    const m = await createMatch(db, id, matchInput((await getLatestVersion(db, id))!.id));
    await deleteMatch(db, m);
    await saveCloudMeta({ ...emptyCloudMeta, cursor: 3, fullPush: false });
    answers.push({ body: { restored: 4, seq: 30 } }, { body: { rows: remoteDeckRows('snap-deck', 'From the account'), seq: 31 } });

    const [result, kinds] = await changesDuring(() => keepAccountData(db, config, 'device-a'));

    expect(result).toEqual({ restored: 4 });
    expect(calls.map((c) => [c.method, c.url])).toEqual([
      ['POST', 'https://sync.example/restore'],
      ['GET', 'https://sync.example/snapshot'],
    ]);
    expect(calls[0].body).toEqual({ device: 'device-a' });
    expect(kinds).toEqual(['replaced']);
    expect((await listDecks(db)).map((d) => d.name).sort()).toEqual(['Boros Energy', 'From the account']);
    expect(await db.getAllAsync('SELECT * FROM tombstones')).toEqual([]);
    expect(await loadCloudMeta()).toMatchObject({ cursor: 31, fullPush: false });
  });
});

describe('startSyncController', () => {
  let controller: ReturnType<typeof startSyncController> | null = null;

  beforeEach(() => {
    jest.useFakeTimers();
  });
  afterEach(() => {
    controller?.stop();
    controller = null;
    setActiveSyncController(null);
    jest.useRealTimers();
  });

  const settle = () => jest.advanceTimersByTimeAsync(20);

  it('is off without an account', async () => {
    const db = await open();
    controller = startSyncController(db);
    await settle();
    expect(getSyncStatus().state).toBe('off');
    expect(calls).toHaveLength(0);
  });

  it('syncs once at launch and settles idle with the outcome and the time', async () => {
    const db = await open();
    await saveCloudSyncConfig(config);
    controller = startSyncController(db);
    await settle();
    const status = getSyncStatus();
    expect(status.state).toBe('idle');
    expect(status.lastOutcome).toEqual({ kind: 'nothing' });
    expect(status.lastSyncedAt).not.toBeNull();
    expect(status.dirty).toBe(false);
    expect(status.needsUser).toBe(false);
    expect(calls).toHaveLength(1);
  });

  it('a local change marks the status dirty and syncs after the debounce, not before', async () => {
    const db = await open();
    await saveCloudSyncConfig(config);
    controller = startSyncController(db);
    await settle();
    emitChange('local');
    expect(getSyncStatus().dirty).toBe(true);
    await jest.advanceTimersByTimeAsync(4_000);
    expect(calls).toHaveLength(1);
    emitChange('local');
    await jest.advanceTimersByTimeAsync(4_000);
    expect(calls).toHaveLength(1);
    await jest.advanceTimersByTimeAsync(1_100);
    expect(calls).toHaveLength(2);
    expect(getSyncStatus().state).toBe('idle');
    expect(getSyncStatus().dirty).toBe(false);
  });

  it('a replaced database (import or sync) does not trigger a push', async () => {
    const db = await open();
    await saveCloudSyncConfig(config);
    controller = startSyncController(db);
    await settle();
    emitChange('replaced');
    await jest.advanceTimersByTimeAsync(6_000);
    expect(calls).toHaveLength(1);
    expect(getSyncStatus().dirty).toBe(false);
  });

  it('with auto sync off only a manual "Sync now" runs', async () => {
    const db = await open();
    await saveCloudSyncConfig({ ...config, autoSync: false });
    controller = startSyncController(db);
    await settle();
    expect(getSyncStatus().state).toBe('off');
    emitChange('local');
    await jest.advanceTimersByTimeAsync(6_000);
    expect(calls).toHaveLength(0);
    const outcome = await controller.runNow();
    expect(outcome).toEqual({ kind: 'nothing' });
    expect(calls).toHaveLength(1);
    expect(getSyncStatus().state).toBe('idle');
  });

  it('runNow cancels a pending debounced run and passes force through', async () => {
    const db = await open();
    await saveCloudSyncConfig(config);
    await createDeck(db, deck, version);
    controller = startSyncController(db);
    await settle();
    emitChange('local');
    await controller.runNow({ force: true });
    expect(calls).toHaveLength(2);
    await jest.advanceTimersByTimeAsync(6_000);
    expect(calls).toHaveLength(2);
    expect(calls[1].body.force).toBeUndefined();
    expect((await loadCloudMeta()).forceUntil).not.toBeNull();
  });

  it('a rejected session (401) pauses sync for the user instead of retrying', async () => {
    const db = await open();
    await saveCloudSyncConfig(config);
    fallback = { body: { error: 'Session expired' }, status: 401 };
    controller = startSyncController(db);
    await settle();
    const status = getSyncStatus();
    expect(status.state).toBe('error');
    expect(status.needsUser).toBe(true);
    expect(status.lastErrorStatus).toBe(401);
    expect(status.lastError).toContain('Session expired');
    await jest.advanceTimersByTimeAsync(10 * 60_000);
    expect(calls).toHaveLength(1);
  });

  it('a refused wipe (409) and a full account (413) also wait for the user', async () => {
    const db = await open();
    await saveCloudSyncConfig(config);
    fallback = { body: { error: 'Refused' }, status: 409 };
    controller = startSyncController(db);
    await settle();
    expect(getSyncStatus()).toMatchObject({ state: 'error', needsUser: true, lastErrorStatus: 409 });
    fallback = { body: {}, status: 413 };
    await controller.runNow();
    expect(getSyncStatus()).toMatchObject({ state: 'error', needsUser: true, lastErrorStatus: 413 });
    expect(getSyncStatus().lastError).toContain('row limit');
  });

  it('a server failure is retried after 30 s, and the status says it will', async () => {
    const db = await open();
    await saveCloudSyncConfig(config);
    fallback = { body: {}, status: 500 };
    controller = startSyncController(db);
    await jest.advanceTimersByTimeAsync(10_000);
    expect(calls).toHaveLength(3);
    expect(getSyncStatus()).toMatchObject({ state: 'error', needsUser: false, lastErrorStatus: 500 });
    // The run failed about 4.5 s in (three attempts); the retry is due 30 s after that.
    await jest.advanceTimersByTimeAsync(20_000);
    expect(calls).toHaveLength(3);
    fallback = { body: { rows: [], next: 0, more: false, accepted: 0 } };
    await jest.advanceTimersByTimeAsync(10_000);
    expect(calls).toHaveLength(4);
    expect(getSyncStatus().state).toBe('idle');
  });

  it('goes offline when the server cannot be reached and syncs again when connectivity returns', async () => {
    const db = await open();
    await saveCloudSyncConfig(config);
    await createDeck(db, deck, version);
    fallback = { fail: new TypeError('Network request failed') };
    controller = startSyncController(db);
    await settle();
    expect(getSyncStatus()).toMatchObject({ state: 'offline', dirty: true, lastError: null });
    await jest.advanceTimersByTimeAsync(10 * 60_000);
    expect(calls).toHaveLength(1);
    fallback = { body: { rows: [], next: 1, more: false, accepted: 2 } };
    controller.onOnline();
    await settle();
    expect(calls).toHaveLength(2);
    expect(getSyncStatus()).toMatchObject({ state: 'idle', dirty: false });
    controller.onOnline();
    await settle();
    expect(calls).toHaveLength(2);
  });

  it('a foreground return syncs at most once a minute', async () => {
    const db = await open();
    await saveCloudSyncConfig(config);
    controller = startSyncController(db);
    await settle();
    controller.onForeground();
    await settle();
    expect(calls).toHaveLength(1);
    await jest.advanceTimersByTimeAsync(61_000);
    controller.onForeground();
    await settle();
    expect(calls).toHaveLength(2);
  });

  it('a change during a run queues one more run after it', async () => {
    const db = await open();
    await saveCloudSyncConfig(config);
    let release: () => void = () => undefined;
    const gate = new Promise<void>((r) => (release = r));
    (global.fetch as jest.Mock).mockImplementationOnce(async (url: string, init?: RequestInit) => {
      calls.push({ url, method: init?.method ?? 'GET', headers: {}, body: JSON.parse(String(init?.body)) });
      await gate;
      return json({ rows: [], next: 0, more: false, accepted: 0 });
    });
    controller = startSyncController(db);
    await settle();
    expect(getSyncStatus().state).toBe('syncing');
    emitChange('local');
    release();
    await settle();
    expect(getSyncStatus().state).toBe('idle');
    expect(calls).toHaveLength(1);
    await jest.advanceTimersByTimeAsync(5_100);
    expect(calls).toHaveLength(2);
  });

  it('stop ends background syncing', async () => {
    const db = await open();
    await saveCloudSyncConfig(config);
    controller = startSyncController(db);
    await settle();
    controller.stop();
    emitChange('local');
    await jest.advanceTimersByTimeAsync(10_000);
    expect(calls).toHaveLength(1);
    expect(await controller.runNow()).toBeNull();
  });

  it('requestSyncNow reaches the active controller and resolves null without one', async () => {
    expect(await requestSyncNow()).toBeNull();
    const db = await open();
    await saveCloudSyncConfig(config);
    controller = startSyncController(db);
    await settle();
    setActiveSyncController(controller);
    expect(await requestSyncNow()).toEqual({ kind: 'nothing' });
    expect(calls).toHaveLength(2);
  });
});
