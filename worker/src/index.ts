/**
 * Sync server for the app: one Worker and one D1 (SQLite) database shared
 * by every user. Users sign in with a passkey; every row belongs to a user.
 *
 * Accounts (public, the request's Origin must be one of ORIGINS):
 *   POST /auth/register/options { name }        → { options, challengeId }
 *   POST /auth/register { challengeId, response, label? }
 *                                               → { token, user }
 *   POST /auth/login/options                    → { options, challengeId }
 *   POST /auth/login { challengeId, response }  → { token, user }
 *   POST /auth/link { code }                    → { token, user }   (any origin; no passkey needed)
 *
 * Signed in (`Authorization: Bearer <token>` from the calls above):
 *   GET    /me                                  → { user, passkeys, rows, cap, seq }
 *   POST   /sync { device, cursor, push, limit, force? }
 *          Stores `push` (newest `updated_at` wins), then returns rows other
 *          devices wrote after `cursor`: { rows, next, more, accepted }.
 *          One request and one database round trip per sync. A push whose
 *          deletions, with the device's deletions of the last 15 minutes,
 *          would remove most of the account is refused with 409 unless
 *          `force` is true (see WIPE_MIN_ROWS).
 *   POST   /restore { device }                  → { restored, seq }: undeletes what this device
 *                                                 deleted in the last 15 minutes, re-stamped now
 *   GET    /snapshot                            → every row of the user
 *   POST   /replace { device, rows }            → wipe the user's rows, store these
 *                                                 (minus tombstones older than 90 days)
 *   POST   /link/code                           → { code, expires_at }: a one-time code
 *                                                 another device signs in with for 10 minutes
 *   POST   /passkeys/options                    → { options, challengeId }
 *   POST   /passkeys { challengeId, response, label? }
 *   DELETE /passkeys/<id>
 *   DELETE /account                             → removes the user and every row
 *
 * Session tokens are signed with SESSION_SECRET and checked without touching
 * the database, so a sync that finds nothing new costs a single index probe.
 * Rows carry the app's backup-format payload as JSON; the Worker never looks
 * inside it.
 */
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type RegistrationResponseJSON,
  type WebAuthnCredential,
} from '@simplewebauthn/server';
import { isoBase64URL } from '@simplewebauthn/server/helpers';

export interface Env {
  DB: D1Database;
  /** Signs session tokens. `npx wrangler secret put SESSION_SECRET` */
  SESSION_SECRET: string;
  /** Comma-separated origins the app is served from; passkeys are bound to their hostnames. */
  ORIGINS: string;
  APP_NAME?: string;
  /** Rows (live and tombstones) one account may hold; default DEFAULT_MAX_ROWS. */
  MAX_ROWS?: string;
}

export type SyncRow = {
  kind: 'deck' | 'version' | 'guide' | 'match';
  uid: string;
  updated_at: string;
  deleted: 0 | 1;
  payload: string;
};

type User = { id: string; name: string; created_at: string; row_count: number };
type PasskeyRow = {
  id: string;
  user_id: string;
  public_key: string;
  counter: number;
  transports: string;
  backed_up: number;
  label: string;
  created_at: string;
  last_used_at: string | null;
};
type ChallengeRow = { id: string; kind: string; challenge: string; user_id: string | null; name: string | null; expires_at: string };

const KINDS = new Set(['deck', 'version', 'guide', 'match']);
const MAX_PAGE = 1000;
const DEFAULT_PAGE = 500;
/** Rows one request may push; a backup of a busy player is a few thousand rows. */
const MAX_PUSH = 5000;
const MAX_PAYLOAD = 32 * 1024;
const MAX_PASSKEYS = 10;
/**
 * Rows per account, tombstones included, so one account cannot fill the
 * database. A match is one row; 25,000 is a long playing career. Deleting
 * leaves a tombstone, so a full account shrinks through /replace, which
 * drops tombstones older than TOMBSTONE_KEEP_DAYS.
 */
const DEFAULT_MAX_ROWS = 25_000;
const TOMBSTONE_KEEP_DAYS = 90;
/**
 * A push is refused (409) when its deletions, together with what the same
 * device deleted in the last WIPE_WINDOW_MS, would remove at least
 * WIPE_MIN_ROWS of the account's live rows and at least WIPE_FRACTION of
 * them, unless the request says `force`. A device that holds stale copies
 * and deletes them, or one whose user deletes decks they meant to keep,
 * would otherwise wipe every device on the next sync; the window catches
 * decks deleted one after another, which reach the server as separate
 * pushes. Deleting one deck with its matches stays under the bar for
 * anyone with a few decks. /restore undoes the window's deletions.
 */
const WIPE_MIN_ROWS = 5;
const WIPE_FRACTION = 0.5;
const WIPE_WINDOW_MS = 15 * 60 * 1000;
const MAX_NAME = 60;
/** Statements per D1 batch; each upsert binds 7 values. */
const CHUNK = 50;
const CHALLENGE_TTL_MS = 5 * 60 * 1000;
const LINK_CODE_TTL_MS = 10 * 60 * 1000;
const LINK_CODE_LENGTH = 8;
/** No 0/O or 1/I, so a code read out loud or typed from a screen is unambiguous. */
const LINK_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const SESSION_DAYS = 365;

/**
 * Newest `updated_at` wins; a deletion also wins a tie. A deletion keeps the
 * row's last payload (devices are sent '{}' for it, see ROW_COLUMNS) so a
 * mistaken wipe can be undone on the server. The row's `seq` is the user's
 * next sequence number (one probe of rows_user_seq). The insert is skipped
 * when the user no longer exists, so a stale token cannot recreate a
 * deleted account's data, and when the account is at its row cap unless the
 * row already exists (an update adds nothing). ?8 is the cap.
 */
const UPSERT = `
INSERT INTO rows (user_id, kind, uid, updated_at, deleted, payload, seq, device)
SELECT ?1, ?2, ?3, ?4, ?5, ?6, (SELECT COALESCE(MAX(seq), 0) + 1 FROM rows WHERE user_id = ?1), ?7
WHERE EXISTS (
  SELECT 1 FROM users WHERE id = ?1
    AND (row_count < ?8 OR EXISTS (SELECT 1 FROM rows WHERE user_id = ?1 AND kind = ?2 AND uid = ?3))
)
ON CONFLICT (user_id, kind, uid) DO UPDATE SET
  updated_at = excluded.updated_at,
  deleted = excluded.deleted,
  payload = CASE WHEN excluded.deleted = 1 THEN rows.payload ELSE excluded.payload END,
  seq = excluded.seq,
  device = excluded.device
WHERE excluded.updated_at > rows.updated_at
   OR (excluded.deleted = 1 AND rows.deleted = 0 AND excluded.updated_at >= rows.updated_at)`;

/** A row as devices see it: a deleted row's kept payload stays on the server. */
const ROW_COLUMNS = "kind, uid, updated_at, deleted, CASE WHEN deleted = 1 THEN '{}' ELSE payload END AS payload";
const PULL = `SELECT ${ROW_COLUMNS}, seq FROM rows WHERE user_id = ?1 AND seq > ?2 AND device <> ?3 ORDER BY seq LIMIT ?4`;
const MAX_SEQ = 'SELECT COALESCE(MAX(seq), 0) AS seq FROM rows WHERE user_id = ?1';
const LIVE_STAMP = 'SELECT updated_at FROM rows WHERE user_id = ?1 AND kind = ?2 AND uid = ?3 AND deleted = 0';
const RECENT_DELETIONS = 'SELECT COUNT(*) AS n FROM rows WHERE user_id = ?1 AND deleted = 1 AND updated_at >= ?2 AND device = ?3';
/** Brings a device's recent deletions back, stamped now so every device adopts them, past every cursor, from no device so all pull them. */
const RESTORABLE = "user_id = ?1 AND deleted = 1 AND updated_at >= ?2 AND device = ?3 AND payload <> '{}'";
const RESTORE = `UPDATE rows SET deleted = 0, updated_at = ?4, payload = json_set(payload, '$.updated_at', ?4),
  seq = seq + (SELECT COALESCE(MAX(seq), 0) FROM rows WHERE user_id = ?1), device = ''
  WHERE ${RESTORABLE}`;

class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method === 'OPTIONS') return withCors(new Response(null, { status: 204 }));
    const url = new URL(request.url);
    const route = `${request.method} ${url.pathname}`;
    try {
      if (!env.SESSION_SECRET) throw new HttpError(500, 'SESSION_SECRET is not set on the Worker.');
      switch (route) {
        case 'GET /health':
          return withCors(json({ ok: true }));
        case 'POST /auth/register/options':
          return withCors(await registerOptions(env, request));
        case 'POST /auth/register':
          return withCors(await register(env, request));
        case 'POST /auth/login/options':
          return withCors(await loginOptions(env, request));
        case 'POST /auth/login':
          return withCors(await login(env, request));
        case 'POST /auth/link':
          return withCors(await linkDevice(env, request));
      }
      const user = await authenticate(request, env);
      if (route === 'GET /me') return withCors(await me(env, user));
      if (route === 'POST /sync') return withCors(await sync(env, user, request));
      if (route === 'GET /snapshot') return withCors(await snapshot(env, user));
      if (route === 'POST /replace') return withCors(await replace(env, user, request));
      if (route === 'POST /restore') return withCors(await restore(env, user, request));
      if (route === 'POST /link/code') return withCors(await createLinkCode(env, user));
      if (route === 'POST /passkeys/options') return withCors(await addPasskeyOptions(env, user, request));
      if (route === 'POST /passkeys') return withCors(await addPasskey(env, user, request));
      if (request.method === 'DELETE' && url.pathname.startsWith('/passkeys/')) {
        return withCors(await removePasskey(env, user, decodeURIComponent(url.pathname.slice('/passkeys/'.length))));
      }
      if (route === 'DELETE /account') return withCors(await deleteAccount(env, user));
      return withCors(json({ error: 'Not found' }, 404));
    } catch (e) {
      if (e instanceof HttpError) return withCors(json({ error: e.message }, e.status));
      return withCors(json({ error: e instanceof Error ? e.message : String(e) }, 500));
    }
  },
};

// ---------------------------------------------------------------------------
// Origins and sessions
// ---------------------------------------------------------------------------

function maxRows(env: Env): number {
  const n = Number(env.MAX_ROWS);
  return Number.isInteger(n) && n > 0 ? n : DEFAULT_MAX_ROWS;
}

function fullMessage(env: Env): string {
  return `Your account is full: it holds ${maxRows(env).toLocaleString('en-US')} rows, the most one account can keep. Delete decks or matches you no longer need on this device, then use “Replace the account with this device”.`;
}

function allowedOrigins(env: Env): string[] {
  return (env.ORIGINS ?? '')
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean);
}

/** The request's Origin, which must be one the app is served from, and the passkey RP ID derived from it. */
function requireOrigin(env: Env, request: Request): { origin: string; rpID: string } {
  const origin = (request.headers.get('Origin') ?? '').replace(/\/+$/, '');
  if (origin === '' || !allowedOrigins(env).includes(origin)) {
    throw new HttpError(403, `Passkeys only work from the app's own address${origin ? ` (not ${origin})` : ''}.`);
  }
  return { origin, rpID: new URL(origin).hostname };
}

async function hmacKey(env: Env): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', new TextEncoder().encode(env.SESSION_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

async function issueToken(env: Env, userId: string): Promise<string> {
  const now = Date.now();
  const payload = isoBase64URL.fromUTF8String(JSON.stringify({ u: userId, iat: now, exp: now + SESSION_DAYS * 86_400_000 }));
  const sig = await crypto.subtle.sign('HMAC', await hmacKey(env), new TextEncoder().encode(payload));
  return `v1.${payload}.${isoBase64URL.fromBuffer(new Uint8Array(sig))}`;
}

async function authenticate(request: Request, env: Env): Promise<{ id: string }> {
  const header = request.headers.get('Authorization') ?? '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  const [version, payload, sig] = token.split('.');
  if (version !== 'v1' || !payload || !sig || !isoBase64URL.isBase64URL(sig)) throw new HttpError(401, 'Not signed in.');
  const ok = await crypto.subtle.verify('HMAC', await hmacKey(env), isoBase64URL.toBuffer(sig), new TextEncoder().encode(payload));
  if (!ok) throw new HttpError(401, 'Not signed in.');
  let claims: { u?: unknown; exp?: unknown };
  try {
    claims = JSON.parse(isoBase64URL.toUTF8String(payload)) as { u?: unknown; exp?: unknown };
  } catch {
    throw new HttpError(401, 'Not signed in.');
  }
  if (typeof claims.u !== 'string' || typeof claims.exp !== 'number') throw new HttpError(401, 'Not signed in.');
  if (claims.exp < Date.now()) throw new HttpError(401, 'Your sign-in expired. Sign in again with your passkey.');
  return { id: claims.u };
}

// ---------------------------------------------------------------------------
// Passkeys
// ---------------------------------------------------------------------------

async function readBody<T extends Record<string, unknown>>(request: Request): Promise<T> {
  const body = (await request.json().catch(() => null)) as T | null;
  if (!body || typeof body !== 'object') throw new HttpError(400, 'Bad request body.');
  return body;
}

async function storeChallenge(env: Env, kind: string, challenge: string, userId: string | null, name: string | null): Promise<string> {
  const id = randomId();
  const now = Date.now();
  await env.DB.batch([
    env.DB.prepare('DELETE FROM challenges WHERE expires_at < ?1').bind(new Date(now).toISOString()),
    env.DB.prepare('INSERT INTO challenges (id, kind, challenge, user_id, name, expires_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)').bind(
      id,
      kind,
      challenge,
      userId,
      name,
      new Date(now + CHALLENGE_TTL_MS).toISOString()
    ),
  ]);
  return id;
}

/** Fetches and deletes a challenge; it can be used once. */
async function takeChallenge(env: Env, id: unknown, kind: string): Promise<ChallengeRow> {
  if (typeof id !== 'string' || id === '') throw new HttpError(400, 'Missing challenge.');
  const row = await env.DB.prepare('SELECT * FROM challenges WHERE id = ?1 AND kind = ?2').bind(id, kind).first<ChallengeRow>();
  if (row) await env.DB.prepare('DELETE FROM challenges WHERE id = ?1').bind(id).run();
  if (!row || row.expires_at < new Date().toISOString()) throw new HttpError(400, 'That sign-in attempt timed out. Try again.');
  return row;
}

function cleanName(value: unknown): string {
  const name = typeof value === 'string' ? value.trim().replace(/\s+/g, ' ').slice(0, MAX_NAME) : '';
  if (name === '') throw new HttpError(400, 'Enter a name for the account.');
  return name;
}

function cleanLabel(value: unknown): string {
  return typeof value === 'string' ? value.trim().slice(0, MAX_NAME) : '';
}

async function registerOptions(env: Env, request: Request): Promise<Response> {
  const { rpID } = requireOrigin(env, request);
  const body = await readBody<{ name?: unknown }>(request);
  const name = cleanName(body.name);
  const userId = randomId();
  const options = await generateRegistrationOptions({
    rpName: env.APP_NAME || 'Deck History',
    rpID,
    userName: name,
    userDisplayName: name,
    userID: utf8(userId),
    attestationType: 'none',
    authenticatorSelection: { residentKey: 'required', userVerification: 'preferred' },
  });
  const challengeId = await storeChallenge(env, 'register', options.challenge, userId, name);
  return json({ options, challengeId });
}

async function register(env: Env, request: Request): Promise<Response> {
  const { origin, rpID } = requireOrigin(env, request);
  const body = await readBody<{ challengeId?: unknown; response?: unknown; label?: unknown }>(request);
  const challenge = await takeChallenge(env, body.challengeId, 'register');
  const verification = await verifyRegistration(body.response, challenge.challenge, origin, rpID);
  const userId = challenge.user_id ?? randomId();
  const name = challenge.name ?? 'Player';
  const now = new Date().toISOString();
  const { credential, credentialBackedUp } = verification;
  await env.DB.batch([
    env.DB.prepare('INSERT INTO users (id, name, created_at) VALUES (?1, ?2, ?3)').bind(userId, name, now),
    insertPasskey(env, userId, credential, credentialBackedUp, cleanLabel(body.label), now),
  ]);
  return json({ token: await issueToken(env, userId), user: { id: userId, name, created_at: now } });
}

async function loginOptions(env: Env, request: Request): Promise<Response> {
  const { rpID } = requireOrigin(env, request);
  // No allowCredentials: the browser offers the passkeys it holds for this site.
  const options = await generateAuthenticationOptions({ rpID, userVerification: 'preferred' });
  const challengeId = await storeChallenge(env, 'login', options.challenge, null, null);
  return json({ options, challengeId });
}

async function login(env: Env, request: Request): Promise<Response> {
  const { origin, rpID } = requireOrigin(env, request);
  const body = await readBody<{ challengeId?: unknown; response?: unknown }>(request);
  const challenge = await takeChallenge(env, body.challengeId, 'login');
  const response = body.response as AuthenticationResponseJSON | undefined;
  if (!response || typeof response !== 'object' || typeof response.id !== 'string') throw new HttpError(400, 'Bad passkey response.');
  const passkey = await env.DB.prepare('SELECT * FROM passkeys WHERE id = ?1').bind(response.id).first<PasskeyRow>();
  if (!passkey) throw new HttpError(404, 'That passkey is not registered here. It may belong to a deleted account.');
  let verification;
  try {
    verification = await verifyAuthenticationResponse({
      response,
      expectedChallenge: challenge.challenge,
      expectedOrigin: origin,
      expectedRPID: rpID,
      requireUserVerification: false,
      credential: {
        id: passkey.id,
        publicKey: isoBase64URL.toBuffer(passkey.public_key),
        counter: passkey.counter,
        transports: parseTransports(passkey.transports),
      },
    });
  } catch (e) {
    throw new HttpError(400, `Passkey check failed: ${e instanceof Error ? e.message : String(e)}`);
  }
  if (!verification.verified) throw new HttpError(400, 'Passkey check failed.');
  const now = new Date().toISOString();
  const [, userResult] = await env.DB.batch([
    env.DB.prepare('UPDATE passkeys SET counter = ?2, last_used_at = ?3, backed_up = ?4 WHERE id = ?1').bind(
      passkey.id,
      verification.authenticationInfo.newCounter,
      now,
      verification.authenticationInfo.credentialBackedUp ? 1 : 0
    ),
    env.DB.prepare('SELECT * FROM users WHERE id = ?1').bind(passkey.user_id),
  ]);
  const user = (userResult.results as User[])[0];
  if (!user) throw new HttpError(404, 'That account no longer exists.');
  return json({ token: await issueToken(env, user.id), user });
}

async function addPasskeyOptions(env: Env, user: { id: string }, request: Request): Promise<Response> {
  const { rpID } = requireOrigin(env, request);
  const [account, existing] = await Promise.all([
    env.DB.prepare('SELECT * FROM users WHERE id = ?1').bind(user.id).first<User>(),
    env.DB.prepare('SELECT id, transports FROM passkeys WHERE user_id = ?1').bind(user.id).all<Pick<PasskeyRow, 'id' | 'transports'>>(),
  ]);
  if (!account) throw new HttpError(404, 'That account no longer exists.');
  if (existing.results.length >= MAX_PASSKEYS) throw new HttpError(400, `An account can hold ${MAX_PASSKEYS} passkeys. Remove one first.`);
  const options = await generateRegistrationOptions({
    rpName: env.APP_NAME || 'Deck History',
    rpID,
    userName: account.name,
    userDisplayName: account.name,
    userID: utf8(account.id),
    attestationType: 'none',
    authenticatorSelection: { residentKey: 'required', userVerification: 'preferred' },
    excludeCredentials: existing.results.map((p) => ({ id: p.id, transports: parseTransports(p.transports) })),
  });
  const challengeId = await storeChallenge(env, 'add', options.challenge, user.id, null);
  return json({ options, challengeId });
}

async function addPasskey(env: Env, user: { id: string }, request: Request): Promise<Response> {
  const { origin, rpID } = requireOrigin(env, request);
  const body = await readBody<{ challengeId?: unknown; response?: unknown; label?: unknown }>(request);
  const challenge = await takeChallenge(env, body.challengeId, 'add');
  if (challenge.user_id !== user.id) throw new HttpError(400, 'That passkey request belongs to another sign-in.');
  const { credential, credentialBackedUp } = await verifyRegistration(body.response, challenge.challenge, origin, rpID);
  const now = new Date().toISOString();
  await insertPasskey(env, user.id, credential, credentialBackedUp, cleanLabel(body.label), now).run();
  return json({ passkey: { id: credential.id, label: cleanLabel(body.label), created_at: now, last_used_at: null, backed_up: credentialBackedUp ? 1 : 0 } });
}

async function removePasskey(env: Env, user: { id: string }, id: string): Promise<Response> {
  const { results } = await env.DB.prepare('SELECT id FROM passkeys WHERE user_id = ?1').bind(user.id).all<{ id: string }>();
  if (!results.some((p) => p.id === id)) throw new HttpError(404, 'No such passkey on this account.');
  if (results.length <= 1) throw new HttpError(400, 'An account needs at least one passkey. Add another first, or delete the account.');
  await env.DB.prepare('DELETE FROM passkeys WHERE id = ?1 AND user_id = ?2').bind(id, user.id).run();
  return json({ ok: true });
}

async function verifyRegistration(response: unknown, expectedChallenge: string, origin: string, rpID: string) {
  if (!response || typeof response !== 'object') throw new HttpError(400, 'Bad passkey response.');
  let verification;
  try {
    verification = await verifyRegistrationResponse({
      response: response as RegistrationResponseJSON,
      expectedChallenge,
      expectedOrigin: origin,
      expectedRPID: rpID,
      requireUserVerification: false,
    });
  } catch (e) {
    throw new HttpError(400, `Passkey check failed: ${e instanceof Error ? e.message : String(e)}`);
  }
  if (!verification.verified) throw new HttpError(400, 'Passkey check failed.');
  return verification.registrationInfo;
}

function insertPasskey(
  env: Env,
  userId: string,
  credential: WebAuthnCredential,
  backedUp: boolean,
  label: string,
  now: string
): D1PreparedStatement {
  return env.DB.prepare(
    'INSERT INTO passkeys (id, user_id, public_key, counter, transports, backed_up, label, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)'
  ).bind(credential.id, userId, isoBase64URL.fromBuffer(credential.publicKey), credential.counter, JSON.stringify(credential.transports ?? []), backedUp ? 1 : 0, label, now);
}

function parseTransports(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? parsed.filter((t): t is string => typeof t === 'string') : [];
  } catch {
    return [];
  }
}

// ---------------------------------------------------------------------------
// Device link codes
// ---------------------------------------------------------------------------

function randomLinkCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(LINK_CODE_LENGTH));
  return [...bytes].map((b) => LINK_CODE_ALPHABET[b % LINK_CODE_ALPHABET.length]).join('');
}

/** Uppercases and strips anything but letters and digits; the app does the same before sending. */
function normalizeLinkCode(value: unknown): string {
  return typeof value === 'string' ? value.toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1') : '';
}

async function createLinkCode(env: Env, user: { id: string }): Promise<Response> {
  const account = await env.DB.prepare('SELECT id FROM users WHERE id = ?1').bind(user.id).first<{ id: string }>();
  if (!account) throw new HttpError(404, 'That account no longer exists.');
  const code = randomLinkCode();
  const expiresAt = new Date(Date.now() + LINK_CODE_TTL_MS).toISOString();
  // One live code per account: a new one replaces the last.
  await env.DB.batch([
    env.DB.prepare("DELETE FROM challenges WHERE kind = 'link' AND (user_id = ?1 OR expires_at < ?2)").bind(user.id, new Date().toISOString()),
    env.DB.prepare("INSERT INTO challenges (id, kind, challenge, user_id, name, expires_at) VALUES (?1, 'link', ?2, ?3, NULL, ?4)").bind(randomId(), code, user.id, expiresAt),
  ]);
  return json({ code, expires_at: expiresAt });
}

async function linkDevice(env: Env, request: Request): Promise<Response> {
  const body = await readBody<{ code?: unknown }>(request);
  const code = normalizeLinkCode(body.code);
  if (code.length !== LINK_CODE_LENGTH) throw new HttpError(400, `A link code has ${LINK_CODE_LENGTH} letters and digits.`);
  const row = await env.DB.prepare("SELECT * FROM challenges WHERE kind = 'link' AND challenge = ?1").bind(code).first<ChallengeRow>();
  if (row) await env.DB.prepare('DELETE FROM challenges WHERE id = ?1').bind(row.id).run();
  if (!row || row.expires_at < new Date().toISOString() || !row.user_id) {
    throw new HttpError(400, 'That link code is wrong or has expired. Codes last 10 minutes; show a new one on the signed-in device.');
  }
  const user = await env.DB.prepare('SELECT * FROM users WHERE id = ?1').bind(row.user_id).first<User>();
  if (!user) throw new HttpError(404, 'That account no longer exists.');
  const { row_count, ...publicUser } = user;
  return json({ token: await issueToken(env, user.id), user: publicUser });
}

// ---------------------------------------------------------------------------
// Account and rows
// ---------------------------------------------------------------------------

async function me(env: Env, user: { id: string }): Promise<Response> {
  const [account, passkeys, seq] = await env.DB.batch([
    env.DB.prepare('SELECT * FROM users WHERE id = ?1').bind(user.id),
    env.DB.prepare('SELECT id, label, created_at, last_used_at, backed_up FROM passkeys WHERE user_id = ?1 ORDER BY created_at').bind(user.id),
    env.DB.prepare(MAX_SEQ).bind(user.id),
  ]);
  const row = (account.results as User[])[0];
  if (!row) throw new HttpError(404, 'That account no longer exists.');
  const { row_count, ...publicUser } = row;
  return json({ user: publicUser, passkeys: passkeys.results, rows: row_count, cap: maxRows(env), seq: (seq.results as { seq: number }[])[0]?.seq ?? 0 });
}

function readRows(value: unknown, max: number): SyncRow[] {
  if (!Array.isArray(value)) throw new HttpError(400, 'Bad rows.');
  if (value.length > max) throw new HttpError(400, `At most ${max} rows per request.`);
  const rows = value.filter(isSyncRow);
  if (rows.length !== value.length) throw new HttpError(400, 'Bad rows.');
  return rows;
}

/**
 * Refuses a push whose tombstones, with the device's deletions of the last
 * WIPE_WINDOW_MS, would delete most of the account (see WIPE_MIN_ROWS).
 * Only a push with tombstones pays for the check: one primary-key read per
 * tombstone, in batches, one indexed count of the device's recent
 * deletions and one primary-key read of the live count. Tombstones that
 * match no live row (already applied, or older than the server's copy, as
 * in a full re-push) do not count.
 */
async function refuseWipe(env: Env, userId: string, device: string, push: SyncRow[]): Promise<void> {
  const tombstones = push.filter((r) => r.deleted === 1);
  if (tombstones.length === 0) return;
  const stamps: { updated_at: string }[][] = [];
  for (let i = 0; i < tombstones.length; i += CHUNK) {
    const results = await env.DB.batch(tombstones.slice(i, i + CHUNK).map((t) => env.DB.prepare(LIVE_STAMP).bind(userId, t.kind, t.uid)));
    for (const r of results) stamps.push(r.results as { updated_at: string }[]);
  }
  const wiping = tombstones.filter((t, i) => stamps[i].some((row) => t.updated_at >= row.updated_at)).length;
  if (wiping === 0) return;
  const [recentRow, account] = await env.DB.batch([
    env.DB.prepare(RECENT_DELETIONS).bind(userId, windowStart(), device),
    env.DB.prepare('SELECT live_count FROM users WHERE id = ?1').bind(userId),
  ]);
  const recent = (recentRow.results as { n: number }[])[0]?.n ?? 0;
  const live = (account.results as { live_count: number }[])[0]?.live_count ?? 0;
  if (wouldWipe(wiping + recent, live + recent)) throw new HttpError(409, wipeMessage(wiping + recent, live + recent));
}

function windowStart(): string {
  return new Date(Date.now() - WIPE_WINDOW_MS).toISOString();
}

function wouldWipe(deleting: number, had: number): boolean {
  return deleting >= WIPE_MIN_ROWS && deleting >= had * WIPE_FRACTION;
}

function wipeMessage(deleting: number, had: number): string {
  return `Sync paused: this device would delete ${deleting} of the ${had} items in your account.`;
}

/** Undoes what this device deleted in the last WIPE_WINDOW_MS (the way out of a refused wipe). */
async function restore(env: Env, user: { id: string }, request: Request): Promise<Response> {
  const body = await readBody<{ device?: unknown }>(request);
  const device = typeof body.device === 'string' ? body.device.slice(0, 64) : '';
  const now = new Date().toISOString();
  const since = windowStart();
  const [count, , seq] = await env.DB.batch([
    env.DB.prepare(`SELECT COUNT(*) AS n FROM rows WHERE ${RESTORABLE}`).bind(user.id, since, device),
    env.DB.prepare(RESTORE).bind(user.id, since, device, now),
    env.DB.prepare(MAX_SEQ).bind(user.id),
  ]);
  return json({ restored: (count.results as { n: number }[])[0]?.n ?? 0, seq: (seq.results as { seq: number }[])[0]?.seq ?? 0 });
}

async function sync(env: Env, user: { id: string }, request: Request): Promise<Response> {
  const body = await readBody<{ device?: unknown; cursor?: unknown; push?: unknown; limit?: unknown; force?: unknown }>(request);
  const device = typeof body.device === 'string' ? body.device.slice(0, 64) : '';
  const cursor = Math.max(0, Number(body.cursor ?? 0) || 0);
  const limit = Math.min(MAX_PAGE, Math.max(1, Number(body.limit ?? DEFAULT_PAGE) || DEFAULT_PAGE));
  const push = body.push === undefined ? [] : readRows(body.push, MAX_PUSH);
  if (body.force !== true) await refuseWipe(env, user.id, device, push);

  // Writes first, then the read, all in one transaction and one round trip
  // when the push is small. The pull leaves out this device's own rows.
  const cap = maxRows(env);
  const upserts = push.map((r) => env.DB.prepare(UPSERT).bind(user.id, r.kind, r.uid, r.updated_at, r.deleted, r.payload, device, cap));
  const tailStart = upserts.length <= CHUNK ? 0 : upserts.length - (upserts.length % CHUNK || CHUNK);
  let skipped = 0;
  for (let i = 0; i < tailStart; i += CHUNK) {
    for (const r of await env.DB.batch(upserts.slice(i, i + CHUNK))) if (r.meta.changes === 0) skipped += 1;
  }
  const tail = upserts.slice(tailStart);
  const results = await env.DB.batch([
    ...tail,
    env.DB.prepare(PULL).bind(user.id, cursor, device, limit + 1),
    env.DB.prepare(MAX_SEQ).bind(user.id),
    env.DB.prepare('SELECT row_count FROM users WHERE id = ?1').bind(user.id),
  ]);
  for (const r of results.slice(0, tail.length)) if (r.meta.changes === 0) skipped += 1;
  const account = (results[results.length - 1].results as { row_count: number }[])[0];
  if (!account) throw new HttpError(404, 'That account no longer exists.');
  // A row the upsert left alone while the account sits at its cap was most likely refused
  // (it could also just be older than the server's copy): tell the device rather than let it believe the row synced.
  if (skipped > 0 && account.row_count >= cap) throw new HttpError(413, fullMessage(env));
  const pulled = results[results.length - 3].results as (SyncRow & { seq: number })[];
  const maxSeq = (results[results.length - 2].results as { seq: number }[])[0]?.seq ?? 0;
  const more = pulled.length > limit;
  const page = more ? pulled.slice(0, limit) : pulled;
  // With nothing left, move the cursor past this device's own rows too.
  const next = more ? page[page.length - 1].seq : maxSeq;
  return json({ rows: page.map(({ seq: _seq, ...row }) => row), next, more, accepted: push.length });
}

async function replace(env: Env, user: { id: string }, request: Request): Promise<Response> {
  const body = await readBody<{ device?: unknown; rows?: unknown }>(request);
  const device = typeof body.device === 'string' ? body.device.slice(0, 64) : '';
  const keepFrom = new Date(Date.now() - TOMBSTONE_KEEP_DAYS * 86_400_000).toISOString();
  const rows = readRows(body.rows, MAX_PUSH).filter((r) => r.deleted === 0 || r.updated_at >= keepFrom);
  const cap = maxRows(env);
  if (rows.length > cap) throw new HttpError(413, fullMessage(env));
  await env.DB.prepare('DELETE FROM rows WHERE user_id = ?1').bind(user.id).run();
  for (let i = 0; i < rows.length; i += CHUNK) {
    const statements = rows.slice(i, i + CHUNK).map((r) => env.DB.prepare(UPSERT).bind(user.id, r.kind, r.uid, r.updated_at, r.deleted, r.payload, device, cap));
    if (statements.length > 0) await env.DB.batch(statements);
  }
  const seq = await env.DB.prepare(MAX_SEQ).bind(user.id).first<{ seq: number }>();
  return json({ accepted: rows.length, seq: seq?.seq ?? 0 });
}

async function snapshot(env: Env, user: { id: string }): Promise<Response> {
  const [rows, seq] = await env.DB.batch([
    env.DB.prepare(`SELECT ${ROW_COLUMNS} FROM rows WHERE user_id = ?1 ORDER BY seq`).bind(user.id),
    env.DB.prepare(MAX_SEQ).bind(user.id),
  ]);
  return json({ rows: rows.results, seq: (seq.results as { seq: number }[])[0]?.seq ?? 0 });
}

async function deleteAccount(env: Env, user: { id: string }): Promise<Response> {
  await env.DB.batch([
    env.DB.prepare('DELETE FROM rows WHERE user_id = ?1').bind(user.id),
    env.DB.prepare('DELETE FROM passkeys WHERE user_id = ?1').bind(user.id),
    env.DB.prepare('DELETE FROM challenges WHERE user_id = ?1').bind(user.id),
    env.DB.prepare('DELETE FROM users WHERE id = ?1').bind(user.id),
  ]);
  return json({ ok: true });
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function isSyncRow(value: unknown): value is SyncRow {
  if (!value || typeof value !== 'object') return false;
  const r = value as Record<string, unknown>;
  return (
    typeof r.kind === 'string' &&
    KINDS.has(r.kind) &&
    typeof r.uid === 'string' &&
    r.uid !== '' &&
    r.uid.length <= 128 &&
    typeof r.updated_at === 'string' &&
    r.updated_at.length <= 40 &&
    (r.deleted === 0 || r.deleted === 1) &&
    typeof r.payload === 'string' &&
    r.payload.length <= MAX_PAYLOAD
  );
}

function utf8(text: string): Uint8Array<ArrayBuffer> {
  return new TextEncoder().encode(text) as Uint8Array<ArrayBuffer>;
}

function randomId(): string {
  return isoBase64URL.fromBuffer(crypto.getRandomValues(new Uint8Array(16)));
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
}

function withCors(res: Response): Response {
  const headers = new Headers(res.headers);
  headers.set('Access-Control-Allow-Origin', '*');
  headers.set('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
  headers.set('Access-Control-Allow-Headers', 'Authorization, Content-Type');
  headers.set('Access-Control-Max-Age', '86400');
  return new Response(res.body, { status: res.status, headers });
}
