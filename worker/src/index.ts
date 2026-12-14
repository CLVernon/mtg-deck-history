/**
 * Sync hub for the app: a tiny JSON API over a D1 (SQLite) database.
 *
 *   GET  /health            → { ok, rows, seq }
 *   GET  /pull?since=&device=&limit=
 *                           → rows written after `since` by other devices, oldest first
 *   POST /push  { device, rows }
 *                           → upserts rows, newest `updated_at` wins
 *   GET  /snapshot          → every row (for "replace this device with the cloud")
 *   POST /replace { device, rows }
 *                           → wipes the database and stores exactly these rows
 *
 * Every request needs `Authorization: Bearer <SYNC_TOKEN>`. Rows carry the
 * app's backup-format payload as JSON; the Worker never looks inside it.
 */
export interface Env {
  DB: D1Database;
  SYNC_TOKEN: string;
}

export type SyncRow = {
  kind: 'deck' | 'version' | 'guide' | 'match';
  uid: string;
  updated_at: string;
  deleted: 0 | 1;
  payload: string;
};

const KINDS = new Set(['deck', 'version', 'guide', 'match']);
const MAX_PAGE = 1000;
const DEFAULT_PAGE = 500;
/** Statements per D1 batch; each upsert binds 6 values. */
const CHUNK = 50;

const UPSERT = `
INSERT INTO rows (kind, uid, updated_at, deleted, payload, seq, device)
VALUES (?1, ?2, ?3, ?4, ?5, (SELECT COALESCE(MAX(seq), 0) + 1 FROM rows), ?6)
ON CONFLICT (kind, uid) DO UPDATE SET
  updated_at = excluded.updated_at,
  deleted = excluded.deleted,
  payload = excluded.payload,
  seq = excluded.seq,
  device = excluded.device
WHERE excluded.updated_at > rows.updated_at
   OR (excluded.deleted = 1 AND rows.deleted = 0 AND excluded.updated_at >= rows.updated_at)`;

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method === 'OPTIONS') return withCors(new Response(null, { status: 204 }));
    if (!(await authorized(request, env))) return withCors(json({ error: 'Unauthorized' }, 401));
    const url = new URL(request.url);
    try {
      if (request.method === 'GET' && url.pathname === '/health') return withCors(await health(env));
      if (request.method === 'GET' && url.pathname === '/pull') return withCors(await pull(env, url));
      if (request.method === 'POST' && url.pathname === '/push') return withCors(await push(env, request, false));
      if (request.method === 'POST' && url.pathname === '/replace') return withCors(await push(env, request, true));
      if (request.method === 'GET' && url.pathname === '/snapshot') return withCors(await snapshot(env));
      return withCors(json({ error: 'Not found' }, 404));
    } catch (e) {
      return withCors(json({ error: e instanceof Error ? e.message : String(e) }, 500));
    }
  },
};

async function authorized(request: Request, env: Env): Promise<boolean> {
  const header = request.headers.get('Authorization') ?? '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!env.SYNC_TOKEN || token === '') return false;
  const a = new TextEncoder().encode(token);
  const b = new TextEncoder().encode(env.SYNC_TOKEN);
  if (a.byteLength !== b.byteLength) return false;
  return crypto.subtle.timingSafeEqual(a, b);
}

async function maxSeq(env: Env): Promise<number> {
  const row = await env.DB.prepare('SELECT COALESCE(MAX(seq), 0) AS seq FROM rows').first<{ seq: number }>();
  return row?.seq ?? 0;
}

async function health(env: Env): Promise<Response> {
  const row = await env.DB.prepare('SELECT COUNT(*) AS n, COALESCE(MAX(seq), 0) AS seq FROM rows WHERE deleted = 0').first<{ n: number; seq: number }>();
  return json({ ok: true, rows: row?.n ?? 0, seq: await maxSeq(env) });
}

async function pull(env: Env, url: URL): Promise<Response> {
  const since = Math.max(0, Number(url.searchParams.get('since') ?? 0) || 0);
  const device = url.searchParams.get('device') ?? '';
  const limit = Math.min(MAX_PAGE, Math.max(1, Number(url.searchParams.get('limit') ?? DEFAULT_PAGE) || DEFAULT_PAGE));
  const { results } = await env.DB.prepare(
    'SELECT kind, uid, updated_at, deleted, payload, seq FROM rows WHERE seq > ?1 AND device <> ?2 ORDER BY seq LIMIT ?3'
  )
    .bind(since, device, limit + 1)
    .all<SyncRow & { seq: number }>();
  const more = results.length > limit;
  const page = more ? results.slice(0, limit) : results;
  // With nothing left, move the cursor past this device's own rows too.
  const next = more ? page[page.length - 1].seq : await maxSeq(env);
  return json({ rows: page.map(({ seq: _seq, ...row }) => row), next, more });
}

async function push(env: Env, request: Request, replace: boolean): Promise<Response> {
  const body = (await request.json().catch(() => null)) as { device?: unknown; rows?: unknown } | null;
  const device = typeof body?.device === 'string' ? body.device.slice(0, 64) : '';
  const rows = Array.isArray(body?.rows) ? body.rows.filter(isSyncRow) : null;
  if (!rows || (Array.isArray(body?.rows) && rows.length !== body.rows.length)) return json({ error: 'Bad rows' }, 400);
  if (replace) await env.DB.prepare('DELETE FROM rows').run();
  for (let i = 0; i < rows.length; i += CHUNK) {
    const statements = rows
      .slice(i, i + CHUNK)
      .map((r) => env.DB.prepare(UPSERT).bind(r.kind, r.uid, r.updated_at, r.deleted, r.payload, device));
    if (statements.length > 0) await env.DB.batch(statements);
  }
  return json({ accepted: rows.length, seq: await maxSeq(env) });
}

async function snapshot(env: Env): Promise<Response> {
  const { results } = await env.DB.prepare('SELECT kind, uid, updated_at, deleted, payload FROM rows ORDER BY seq').all<SyncRow>();
  return json({ rows: results, seq: await maxSeq(env) });
}

function isSyncRow(value: unknown): value is SyncRow {
  if (!value || typeof value !== 'object') return false;
  const r = value as Record<string, unknown>;
  return (
    typeof r.kind === 'string' &&
    KINDS.has(r.kind) &&
    typeof r.uid === 'string' &&
    r.uid !== '' &&
    typeof r.updated_at === 'string' &&
    (r.deleted === 0 || r.deleted === 1) &&
    typeof r.payload === 'string'
  );
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
}

function withCors(res: Response): Response {
  const headers = new Headers(res.headers);
  headers.set('Access-Control-Allow-Origin', '*');
  headers.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  headers.set('Access-Control-Allow-Headers', 'Authorization, Content-Type');
  headers.set('Access-Control-Max-Age', '86400');
  return new Response(res.body, { status: res.status, headers });
}
