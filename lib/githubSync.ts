import { decodeText, encodeText } from './base64';
import type { Backup } from './backup';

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

/** FNV-1a 32-bit hash of the canonical data, ignoring `exported_at`. */
export function backupContentHash(b: Backup): string {
  const canonical = JSON.stringify({
    decks: b.decks,
    deck_versions: b.deck_versions,
    sideboard_guide_entries: b.sideboard_guide_entries,
    matches: b.matches,
  });
  let h = 0x811c9dc5;
  for (let i = 0; i < canonical.length; i++) {
    h ^= canonical.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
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

  private async request<T>(url: string, init: RequestInit = {}): Promise<{ status: number; body: T | null }> {
    const res = await this.fetchImpl(url, {
      ...init,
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
            : status === 409
              ? 'The file changed on GitHub since it was last read. Try again.'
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

export function pushCommitMessage(summary: { decks: number; matches: number }, deviceLabel: string): string {
  return `Sync: ${summary.decks} decks, ${summary.matches} matches (${deviceLabel})`;
}
