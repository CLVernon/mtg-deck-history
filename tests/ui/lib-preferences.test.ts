/**
 * lib/preferences.ts: display preferences in the device settings store
 * (not the database, not synced). The store is replaced by an in-memory
 * map; the module is reloaded per test so its cache starts empty.
 */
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

type Prefs = typeof import('../../lib/preferences');
type Store = { __store: Map<string, string>; settingsStore: { get: jest.Mock; set: jest.Mock; remove: jest.Mock } };

let prefs: Prefs;
let store: Store;

beforeEach(() => {
  jest.resetModules();
  store = jest.requireMock('../../lib/settingsStore') as Store;
  store.__store.clear();
  store.settingsStore.get.mockClear();
  store.settingsStore.set.mockClear();
  prefs = jest.requireActual('../../lib/preferences') as Prefs;
});

const KEY = 'pref:visual:each-copy' as const;

describe('preference keys', () => {
  it('names the two visual-list preferences with distinct pref: keys', () => {
    expect(prefs.PREFERENCE_KEYS.visualEachCopy).toBe('pref:visual:each-copy');
    expect(prefs.PREFERENCE_KEYS.visualNames).toBe('pref:visual:names');
    const values = Object.values(prefs.PREFERENCE_KEYS);
    expect(new Set(values).size).toBe(values.length);
    expect(values.every((v) => v.startsWith('pref:'))).toBe(true);
  });

  it('booleans are stored as "1" and "0"', () => {
    expect(prefs.fromBool(true)).toBe('1');
    expect(prefs.fromBool(false)).toBe('0');
    expect(prefs.asBool('1')).toBe(true);
    expect(prefs.asBool('0')).toBe(false);
    expect(prefs.asBool('')).toBe(false);
    expect(prefs.asBool('true')).toBe(false);
  });
});

describe('readPreference', () => {
  it('returns the fallback when nothing is stored, and remembers it without writing', async () => {
    expect(await prefs.readPreference(KEY, '0')).toBe('0');
    expect(await prefs.readPreference(KEY, '1')).toBe('0');
    expect(store.settingsStore.get).toHaveBeenCalledTimes(1);
    expect(store.settingsStore.set).not.toHaveBeenCalled();
  });

  it('returns what the device has stored', async () => {
    store.__store.set(KEY, '1');
    expect(await prefs.readPreference(KEY, '0')).toBe('1');
  });

  it('reads the store once per key and serves later reads from the cache', async () => {
    store.__store.set(KEY, '1');
    await prefs.readPreference(KEY, '0');
    store.__store.set(KEY, '0');
    expect(await prefs.readPreference(KEY, '0')).toBe('1');
    expect(store.settingsStore.get).toHaveBeenCalledTimes(1);
  });

  it('falls back when the store cannot be read', async () => {
    store.settingsStore.get.mockRejectedValueOnce(new Error('keychain locked'));
    expect(await prefs.readPreference(KEY, '1')).toBe('1');
  });
});

describe('writePreference', () => {
  it('persists the value under its key and later reads return it', async () => {
    await prefs.writePreference(KEY, '1');
    expect(store.__store.get(KEY)).toBe('1');
    expect(await prefs.readPreference(KEY, '0')).toBe('1');
  });

  it('keeps the two preferences apart', async () => {
    await prefs.writePreference(prefs.PREFERENCE_KEYS.visualEachCopy, '1');
    await prefs.writePreference(prefs.PREFERENCE_KEYS.visualNames, '0');
    expect(await prefs.readPreference(prefs.PREFERENCE_KEYS.visualEachCopy, '0')).toBe('1');
    expect(await prefs.readPreference(prefs.PREFERENCE_KEYS.visualNames, '1')).toBe('0');
  });

  it('tells subscribers the key and the new value, before the store write settles', async () => {
    const seen: [string, string][] = [];
    const stop = prefs.subscribePreferences((key, value) => seen.push([key, value]));
    const pending = prefs.writePreference(KEY, '1');
    expect(seen).toEqual([[KEY, '1']]);
    await pending;
    stop();
  });

  it('does not fail when the store cannot be written, and still serves the new value', async () => {
    store.settingsStore.set.mockRejectedValueOnce(new Error('keychain full'));
    await expect(prefs.writePreference(KEY, '1')).resolves.toBeUndefined();
    expect(await prefs.readPreference(KEY, '0')).toBe('1');
  });
});

describe('subscribePreferences', () => {
  it('stops notifying after unsubscribe, and other subscribers keep hearing', async () => {
    const a: string[] = [];
    const b: string[] = [];
    const stopA = prefs.subscribePreferences((_k, v) => a.push(v));
    const stopB = prefs.subscribePreferences((_k, v) => b.push(v));
    await prefs.writePreference(KEY, '1');
    stopA();
    await prefs.writePreference(KEY, '0');
    stopB();
    await prefs.writePreference(KEY, '1');
    expect(a).toEqual(['1']);
    expect(b).toEqual(['1', '0']);
  });
});
