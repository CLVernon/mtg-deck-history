/**
 * lib/syncStore.ts: the signed-in account's session and this device's sync
 * cursor, kept in the settings store. The store is an in-memory map here.
 */
import { emptyCloudMeta, type CloudSyncConfig } from '../../lib/cloudSync';
import {
  clearCloudSyncConfig,
  forgetLegacySync,
  loadCloudMeta,
  loadCloudSyncConfig,
  loadInstallId,
  loadLastSyncedAt,
  markCloudFullResync,
  markCloudResync,
  saveCloudMeta,
  saveCloudSyncConfig,
} from '../../lib/syncStore';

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
const config: CloudSyncConfig = { url: 'https://sync.example', token: 'secret-token', user: { id: 'u1', name: 'Chris' }, autoSync: true };

beforeEach(() => store.clear());

describe('cloud sync config', () => {
  it('is null until a session is saved', async () => {
    expect(await loadCloudSyncConfig()).toBeNull();
  });

  it('round-trips, keeping the token under its own key apart from the rest', async () => {
    await saveCloudSyncConfig(config);
    expect(await loadCloudSyncConfig()).toEqual(config);
    expect(store.get('cloud-sync-token')).toBe('secret-token');
    expect(JSON.parse(store.get('cloud-sync-config')!)).toEqual({ url: 'https://sync.example', user: { id: 'u1', name: 'Chris' }, autoSync: true });
    expect(store.get('cloud-sync-config')).not.toContain('secret-token');
  });

  it('keeps autoSync off when saved off, and treats a missing flag as on', async () => {
    await saveCloudSyncConfig({ ...config, autoSync: false });
    expect((await loadCloudSyncConfig())!.autoSync).toBe(false);
    store.set('cloud-sync-config', JSON.stringify({ url: config.url, user: config.user }));
    expect((await loadCloudSyncConfig())!.autoSync).toBe(true);
  });

  it('is null when the token or the config is missing or broken', async () => {
    store.set('cloud-sync-config', JSON.stringify({ url: config.url, user: config.user }));
    expect(await loadCloudSyncConfig()).toBeNull();
    store.set('cloud-sync-token', 't');
    expect(await loadCloudSyncConfig()).not.toBeNull();
    store.set('cloud-sync-config', '{not json');
    expect(await loadCloudSyncConfig()).toBeNull();
    store.set('cloud-sync-config', JSON.stringify({ url: config.url }));
    expect(await loadCloudSyncConfig()).toBeNull();
    store.set('cloud-sync-config', JSON.stringify({ user: config.user }));
    expect(await loadCloudSyncConfig()).toBeNull();
  });

  it('defaults a missing user name to empty', async () => {
    store.set('cloud-sync-config', JSON.stringify({ url: config.url, user: { id: 'u1' } }));
    store.set('cloud-sync-token', 't');
    expect((await loadCloudSyncConfig())!.user).toEqual({ id: 'u1', name: '' });
  });

  it('clearCloudSyncConfig signs the device out and forgets its cursor but keeps the install id', async () => {
    await saveCloudSyncConfig(config);
    await saveCloudMeta({ ...emptyCloudMeta, cursor: 9 });
    const install = await loadInstallId();
    await clearCloudSyncConfig();
    expect(await loadCloudSyncConfig()).toBeNull();
    expect(await loadCloudMeta()).toEqual(emptyCloudMeta);
    expect(store.has('cloud-sync-token')).toBe(false);
    expect(await loadInstallId()).toBe(install);
  });
});

describe('cloud sync meta', () => {
  it('starts as the empty meta: cursor 0 and a full push due', async () => {
    expect(await loadCloudMeta()).toEqual({ cursor: 0, pushedUpTo: null, fullPush: true, lastSyncedAt: null, forceUntil: null });
  });

  it('round-trips and fills in fields an older save did not have', async () => {
    const meta = { cursor: 12, pushedUpTo: '2026-12-01T00:00:00.000Z', fullPush: false, lastSyncedAt: '2026-12-01T00:00:01.000Z', forceUntil: '2026-12-01T00:15:00.000Z' };
    await saveCloudMeta(meta);
    expect(await loadCloudMeta()).toEqual(meta);
    store.set('cloud-sync-meta', JSON.stringify({ cursor: 3 }));
    expect(await loadCloudMeta()).toEqual({ ...emptyCloudMeta, cursor: 3 });
  });

  it('falls back to the empty meta when the saved text is broken', async () => {
    store.set('cloud-sync-meta', '{{');
    expect(await loadCloudMeta()).toEqual(emptyCloudMeta);
  });

  it('markCloudResync asks for a full push but keeps the cursor', async () => {
    await saveCloudMeta({ ...emptyCloudMeta, cursor: 7, fullPush: false, pushedUpTo: 'x' });
    await markCloudResync();
    expect(await loadCloudMeta()).toEqual({ ...emptyCloudMeta, cursor: 7, fullPush: true, pushedUpTo: 'x' });
  });

  it('markCloudFullResync asks for a full push and pulls the whole account again', async () => {
    await saveCloudMeta({ ...emptyCloudMeta, cursor: 7, fullPush: false, lastSyncedAt: 'then' });
    await markCloudFullResync();
    expect(await loadCloudMeta()).toEqual({ ...emptyCloudMeta, cursor: 0, fullPush: true, lastSyncedAt: 'then' });
  });

  it('loadLastSyncedAt is null without an account and the saved time with one', async () => {
    await saveCloudMeta({ ...emptyCloudMeta, lastSyncedAt: '2026-12-01T00:00:00.000Z' });
    expect(await loadLastSyncedAt()).toBeNull();
    await saveCloudSyncConfig(config);
    expect(await loadLastSyncedAt()).toBe('2026-12-01T00:00:00.000Z');
  });
});

describe('install id', () => {
  it('is made once, as 24 hex characters, and then reused', async () => {
    const id = await loadInstallId();
    expect(id).toMatch(/^[0-9a-f]{24}$/);
    expect(await loadInstallId()).toBe(id);
    expect(store.get('sync-install-id')).toBe(id);
  });
});

describe('forgetLegacySync', () => {
  it('removes the old GitHub sync keys and nothing else', async () => {
    store.set('github-sync-config', 'a');
    store.set('github-sync-token', 'b');
    store.set('github-sync-meta', 'c');
    await saveCloudSyncConfig(config);
    await forgetLegacySync();
    expect([...store.keys()].sort()).toEqual(['cloud-sync-config', 'cloud-sync-token']);
  });
});
