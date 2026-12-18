/**
 * lib/account.ts at the request level: which URL and body each account
 * flow sends to the sync Worker, and how the answer is stored as the
 * device's session. Passkeys are stubbed (the native build has none).
 */
import { SYNC_SERVER_URL } from '../../constants/app';
import { addPasskey, createAccount, createLinkCode, passkeyLabel, signIn, signInWithCode } from '../../lib/account';
import { CloudError, emptyCloudMeta, type CloudSyncConfig } from '../../lib/cloudSync';
import { createPasskey, usePasskey } from '../../lib/passkey';
import { loadCloudMeta, loadCloudSyncConfig, saveCloudMeta } from '../../lib/syncStore';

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
jest.mock('../../lib/passkey', () => ({
  passkeysSupported: jest.fn(() => true),
  createPasskey: jest.fn(async () => ({ id: 'new-credential', type: 'public-key' })),
  usePasskey: jest.fn(async () => ({ id: 'used-credential', type: 'public-key' })),
}));

const { __store: store } = jest.requireMock('../../lib/settingsStore') as { __store: Map<string, string> };

type Call = { url: string; method: string; headers: Record<string, string>; body: unknown };
let calls: Call[] = [];
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/** Answers requests in order; each entry is the JSON body (and status) of one response. */
function answerWith(...responses: { body: unknown; status?: number }[]) {
  (global.fetch as jest.Mock).mockImplementation(async (url: string, init?: RequestInit) => {
    calls.push({ url, method: init?.method ?? 'GET', headers: (init?.headers as Record<string, string>) ?? {}, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    const next = responses.shift();
    if (!next) throw new Error(`unexpected request ${url}`);
    return json(next.body, next.status);
  });
}

const user = { id: 'user-1', name: 'Chris' };
const signedIn: CloudSyncConfig = { url: 'https://sync.example', token: 'session-token', user, autoSync: true };

beforeEach(() => {
  calls = [];
  store.clear();
  (createPasskey as jest.Mock).mockClear();
  (usePasskey as jest.Mock).mockClear();
});

describe('passkeyLabel', () => {
  it('names the device on a native build', () => {
    expect(passkeyLabel()).toBe('iPhone');
  });
});

describe('createAccount', () => {
  it('asks for registration options, creates the passkey, registers it and stores the session', async () => {
    answerWith({ body: { options: { challenge: 'abc', rp: { name: 'MTG Deck History' } }, challengeId: 'ch-1' } }, { body: { token: 'tok-1', user } });
    const config = await createAccount('Chris');

    expect(calls.map((c) => [c.method, c.url])).toEqual([
      ['POST', `${SYNC_SERVER_URL}/auth/register/options`],
      ['POST', `${SYNC_SERVER_URL}/auth/register`],
    ]);
    expect(calls[0].body).toEqual({ name: 'Chris' });
    expect(calls[0].headers.Authorization).toBeUndefined();
    expect(calls[0].headers['Content-Type']).toBe('application/json');
    expect(createPasskey).toHaveBeenCalledWith({ challenge: 'abc', rp: { name: 'MTG Deck History' } });
    expect(calls[1].body).toEqual({ challengeId: 'ch-1', response: { id: 'new-credential', type: 'public-key' }, label: 'iPhone' });

    expect(config).toEqual({ url: SYNC_SERVER_URL, token: 'tok-1', user, autoSync: true });
    expect(await loadCloudSyncConfig()).toEqual(config);
    expect(await loadCloudMeta()).toEqual(emptyCloudMeta);
  });

  it('stores nothing when the server refuses, surfacing its message', async () => {
    answerWith({ body: { error: 'Name taken' }, status: 400 });
    await expect(createAccount('Chris')).rejects.toThrow('Name taken');
    expect(createPasskey).not.toHaveBeenCalled();
    expect(await loadCloudSyncConfig()).toBeNull();
  });

  it('stores nothing when the passkey prompt is cancelled', async () => {
    answerWith({ body: { options: {}, challengeId: 'ch-1' } });
    (createPasskey as jest.Mock).mockRejectedValueOnce(new Error('Passkey prompt was cancelled.'));
    await expect(createAccount('Chris')).rejects.toThrow('cancelled');
    expect(calls).toHaveLength(1);
    expect(await loadCloudSyncConfig()).toBeNull();
  });
});

describe('signIn', () => {
  it('asks for login options, uses a passkey, logs in and stores the session with a fresh cursor', async () => {
    await saveCloudMeta({ ...emptyCloudMeta, cursor: 40, fullPush: false });
    answerWith({ body: { options: { challenge: 'xyz' }, challengeId: 'ch-2' } }, { body: { token: 'tok-2', user } });
    const config = await signIn();
    expect(calls.map((c) => [c.method, c.url, c.body])).toEqual([
      ['POST', `${SYNC_SERVER_URL}/auth/login/options`, {}],
      ['POST', `${SYNC_SERVER_URL}/auth/login`, { challengeId: 'ch-2', response: { id: 'used-credential', type: 'public-key' } }],
    ]);
    expect(usePasskey).toHaveBeenCalledWith({ challenge: 'xyz' });
    expect(config.token).toBe('tok-2');
    expect(await loadCloudSyncConfig()).toEqual({ url: SYNC_SERVER_URL, token: 'tok-2', user, autoSync: true });
    expect(await loadCloudMeta()).toEqual(emptyCloudMeta);
  });

  it("reports an unknown passkey as the server's error, signed out", async () => {
    answerWith({ body: { options: {}, challengeId: 'ch-2' } }, { body: { error: 'Unknown passkey' }, status: 401 });
    await expect(signIn()).rejects.toMatchObject({ name: 'CloudError', status: 401 });
    expect(await loadCloudSyncConfig()).toBeNull();
  });
});

describe('addPasskey', () => {
  it('uses the session token, creates a passkey and sends it with the device label', async () => {
    const passkey = { id: 'pk-2', label: 'iPhone', created_at: 'now', last_used_at: null, backed_up: 0 };
    answerWith({ body: { options: { challenge: 'q' }, challengeId: 'ch-3' } }, { body: { passkey } });
    expect(await addPasskey(signedIn)).toEqual(passkey);
    expect(calls.map((c) => [c.method, c.url])).toEqual([
      ['POST', 'https://sync.example/passkeys/options'],
      ['POST', 'https://sync.example/passkeys'],
    ]);
    expect(calls[0].headers.Authorization).toBe('Bearer session-token');
    expect(calls[1].headers.Authorization).toBe('Bearer session-token');
    expect(calls[1].body).toEqual({ challengeId: 'ch-3', response: { id: 'new-credential', type: 'public-key' }, label: 'iPhone' });
  });
});

describe('createLinkCode', () => {
  it('asks the signed-in server for a code and shows it as ABCD-EFGH with its expiry', async () => {
    answerWith({ body: { code: 'abcdefgh', expires_at: '2026-12-18T10:10:00.000Z' } });
    expect(await createLinkCode(signedIn)).toEqual({ code: 'ABCD-EFGH', expiresAt: '2026-12-18T10:10:00.000Z' });
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe('https://sync.example/link/code');
    expect(calls[0].method).toBe('POST');
    expect(calls[0].headers.Authorization).toBe('Bearer session-token');
    expect(calls[0].body).toEqual({});
  });
});

describe('signInWithCode', () => {
  it('normalises the typed code (case, dashes, spaces, O/0 and I/1) and stores the session it gets back', async () => {
    answerWith({ body: { token: 'tok-3', user } });
    const config = await signInWithCode(' abcd-efgh ');
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe(`${SYNC_SERVER_URL}/auth/link`);
    expect(calls[0].method).toBe('POST');
    expect(calls[0].headers.Authorization).toBeUndefined();
    expect(calls[0].body).toEqual({ code: 'ABCDEFGH' });
    expect(config).toEqual({ url: SYNC_SERVER_URL, token: 'tok-3', user, autoSync: true });
    expect(await loadCloudSyncConfig()).toEqual(config);
    expect(await loadCloudMeta()).toEqual(emptyCloudMeta);

    calls = [];
    answerWith({ body: { token: 'tok-4', user } });
    await signInWithCode('oi1l 2abc');
    expect(calls[0].body).toEqual({ code: '01112ABC' });
  });

  it('refuses a code that is not 8 characters without asking the server', async () => {
    answerWith();
    await expect(signInWithCode('ABC')).rejects.toThrow('8 letters and digits');
    await expect(signInWithCode('ABCD-EFGH-X')).rejects.toThrow('8 letters and digits');
    expect(calls).toHaveLength(0);
    expect(await loadCloudSyncConfig()).toBeNull();
  });

  it("passes a used or expired code on as the server's error and stores nothing", async () => {
    answerWith({ body: { error: 'That code has expired.' }, status: 404 });
    await expect(signInWithCode('ABCDEFGH')).rejects.toThrow('That code has expired.');
    await expect(Promise.reject(new CloudError('x', 404))).rejects.toBeInstanceOf(CloudError);
    expect(await loadCloudSyncConfig()).toBeNull();
  });

  it('explains an unreachable server in plain words when the answer is not JSON', async () => {
    (global.fetch as jest.Mock).mockImplementation(async () => new Response('<html>', { status: 502 }));
    await expect(signInWithCode('ABCDEFGH')).rejects.toThrow(/502.*try again/);
  });
});
