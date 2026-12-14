import { decodeText, encodeText } from './base64';

export { backupContentHash } from './backup';

/**
 * Sync the backup JSON to a file in a GitHub repository. GitHub is used purely
 * as storage: one file, one commit per push, plain REST calls with a
 * fine-grained personal access token. No GitHub-specific code runs anywhere
 * else in the app.
 */

export type GitHubSyncConfig = {
  /** "owner/name" */
  repo: string;
  branch: string;
  path: string;
  token: string;
  /** Sync in the background after changes and when the app comes to the foreground. */
  autoSync: boolean;
};

export type SyncMeta = {
  /** Git blob sha of the file as of the last successful push or pull. */
  lastSyncedSha: string | null;
  /** Content hash of the local data as of the last successful push or pull. */
  lastSyncedHash: string | null;
  lastSyncedAt: string | null;
};

export const DEFAULT_BRANCH = 'main';
export const DEFAULT_PATH = 'mtg-deck-history.json';

export type RemoteFile = { sha: string; text: string; size: number };

export function parseRepoSlug(input: string): { owner: string; name: string } | null {
  const trimmed = input
    .trim()
    .replace(/^https?:\/\/github\.com\//i, '')
    .replace(/\/+$/, '')
    .replace(/\.git$/, '');
  const m = /^([A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)\/([A-Za-z0-9._-]+)$/.exec(trimmed);
  return m ? { owner: m[1], name: m[2] } : null;
}

export function normalizePath(input: string): string {
  const p = input.trim().replace(/^\/+/, '').replace(/\/+$/, '');
  return p === '' ? DEFAULT_PATH : p;
}

export class GitHubError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'GitHubError';
    this.status = status;
  }
}

type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

export class GitHubClient {
  private readonly owner: string;
  private readonly name: string;
  private readonly config: GitHubSyncConfig;
  private readonly fetchImpl: FetchLike;

  constructor(config: GitHubSyncConfig, fetchImpl: FetchLike = (url, init) => fetch(url, init)) {
    this.config = config;
    this.fetchImpl = fetchImpl;
    const slug = parseRepoSlug(config.repo);
    if (!slug) throw new Error('Repository must look like owner/name.');
    this.owner = slug.owner;
    this.name = slug.name;
  }

  private get base() {
    return `https://api.github.com/repos/${this.owner}/${this.name}`;
  }

  private get contentsUrl() {
    const encodedPath = this.config.path.split('/').map(encodeURIComponent).join('/');
    return `${this.base}/contents/${encodedPath}`;
  }

  /**
   * GitHub answers reads with `Cache-Control: max-age=60`, so a browser (and
   * iOS's URL cache) would happily hand back the file as it was before our
   * own push for up to a minute. That stale copy carries the old blob sha,
   * the next write is refused with 409, and the sync shows as failed. Every
   * read therefore bypasses caches: `no-store` where fetch honours it, plus a
   * unique query parameter everywhere else.
   */
  private async request<T>(url: string, init: RequestInit = {}): Promise<{ status: number; body: T | null }> {
    const isRead = !init.method || init.method === 'GET';
    const target = isRead ? `${url}${url.includes('?') ? '&' : '?'}nocache=${Date.now()}${Math.floor(Math.random() * 1e6)}` : url;
    const res = await this.fetchImpl(target, {
      ...init,
      cache: 'no-store',
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${this.config.token}`,
        'X-GitHub-Api-Version': '2022-11-28',
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
        ...(init.headers ?? {}),
      },
    });
    const text = await res.text();
    let body: T | null = null;
    if (text) {
      try {
        body = JSON.parse(text) as T;
      } catch {
        body = null;
      }
    }
    return { status: res.status, body };
  }

  private fail(status: number, body: unknown): never {
    const apiMessage = body && typeof body === 'object' && 'message' in body ? String((body as { message: unknown }).message) : '';
    const hint =
      status === 401
        ? 'The token was rejected. Check it has not expired.'
        : status === 403
          ? 'Access denied. The token needs Contents: read and write on this repository.'
          : status === 404
            ? 'Not found. Check the repository name, and that the token has access to it.'
            : status === 409 || status === 422
              ? 'The file changed on GitHub since it was last read; the next sync will merge it.'
              : status >= 500
                ? 'GitHub is having trouble; the next sync will try again.'
                : '';
    throw new GitHubError([`GitHub returned ${status}.`, apiMessage, hint].filter(Boolean).join(' '), status);
  }

  /** Verifies the token can see the repository. Returns its default branch and visibility. */
  async getRepo(): Promise<{ defaultBranch: string; isPrivate: boolean; fullName: string }> {
    const { status, body } = await this.request<{ default_branch: string; private: boolean; full_name: string }>(this.base);
    if (status !== 200 || !body) this.fail(status, body);
    return { defaultBranch: body.default_branch, isPrivate: body.private, fullName: body.full_name };
  }

  /** Reads the synced file, or null when it does not exist yet. */
  async getFile(): Promise<RemoteFile | null> {
    const url = `${this.contentsUrl}?ref=${encodeURIComponent(this.config.branch)}`;
    const { status, body } = await this.request<{ sha: string; size: number; content?: string; encoding?: string }>(url);
    if (status === 404) return null;
    if (status !== 200 || !body) this.fail(status, body);
    let content = body.content ?? '';
    if (content === '' && body.size > 0) {
      // The contents API omits content above 1 MB; fetch the blob directly.
      const blob = await this.request<{ content: string }>(`${this.base}/git/blobs/${body.sha}`);
      if (blob.status !== 200 || !blob.body) this.fail(blob.status, blob.body);
      content = blob.body.content;
    }
    return { sha: body.sha, size: body.size, text: decodeText(content) };
  }

  /**
   * Creates or updates the synced file. `expectedSha` must be the sha of the
   * file as last read (or null to create); GitHub rejects the write with 409
   * or 422 if the file changed in between, which is what prevents one device
   * from silently overwriting another.
   */
  async putFile(text: string, expectedSha: string | null, message: string): Promise<{ sha: string; commitSha: string }> {
    const { status, body } = await this.request<{ content: { sha: string }; commit: { sha: string } }>(this.contentsUrl, {
      method: 'PUT',
      body: JSON.stringify({
        message,
        content: encodeText(text),
        branch: this.config.branch,
        ...(expectedSha ? { sha: expectedSha } : {}),
      }),
    });
    if ((status !== 200 && status !== 201) || !body) this.fail(status, body);
    return { sha: body.content.sha, commitSha: body.commit.sha };
  }
}

export type SyncPlan = 'nothing' | 'push' | 'merge';

/**
 * Decides what a sync run must do from four facts: whether the remote file
 * exists and whether it moved since we last synced, and whether local data
 * changed since then. Pure, so it is unit tested.
 */
export function planSync(args: {
  remoteSha: string | null;
  lastSyncedSha: string | null;
  localHash: string;
  lastSyncedHash: string | null;
}): SyncPlan {
  if (args.remoteSha === null) return 'push';
  if (args.remoteSha === args.lastSyncedSha) return args.localHash === args.lastSyncedHash ? 'nothing' : 'push';
  return 'merge';
}

export function pushCommitMessage(summary: { decks: number; matches: number }, deviceLabel: string): string {
  return `Sync: ${summary.decks} decks, ${summary.matches} matches (${deviceLabel})`;
}

/** After a failed background sync: retry after 30 s, then doubling up to 5 minutes, until a run succeeds. */
export const RETRY_BACKOFF_MS = [30_000, 60_000, 120_000, 300_000];

export function retryDelayFor(failures: number): number {
  return RETRY_BACKOFF_MS[Math.min(Math.max(failures, 1), RETRY_BACKOFF_MS.length) - 1];
}
