import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { encodeText } from '../lib/base64.ts';
import { GitHubClient, GitHubError, normalizePath, parseRepoSlug, planSync, retryDelayFor } from '../lib/githubSync.ts';

const config = { repo: 'alice/mtg-deck-history', branch: 'main', path: 'data/mtg deck.json', token: 'github_pat_x', autoSync: true };

type Call = { url: string; init: RequestInit | undefined };

function fakeFetch(routes: Record<string, { status: number; body?: unknown }>, calls: Call[]) {
  return async (rawUrl: string, init?: RequestInit) => {
    calls.push({ url: rawUrl, init });
    // Reads carry a unique cache-busting parameter; routes are keyed without it.
    const url = rawUrl.replace(/[?&]nocache=\d+$/, '');
    const key = `${init?.method ?? 'GET'} ${url}`;
    const route = routes[key] ?? routes[url];
    if (!route) throw new Error(`unexpected request ${key}`);
    return new Response(route.body === undefined ? '' : JSON.stringify(route.body), { status: route.status });
  };
}

describe('parseRepoSlug', () => {
  it('accepts owner/name and full URLs', () => {
    assert.deepEqual(parseRepoSlug('alice/mtg-deck-history'), { owner: 'alice', name: 'mtg-deck-history' });
    assert.deepEqual(parseRepoSlug(' https://github.com/alice/mtg.git/ '), { owner: 'alice', name: 'mtg' });
    assert.equal(parseRepoSlug('alice'), null);
    assert.equal(parseRepoSlug('alice/x/y'), null);
  });

  it('normalizes file paths', () => {
    assert.equal(normalizePath('  /data/file.json/ '), 'data/file.json');
    assert.equal(normalizePath(''), 'mtg-deck-history.json');
  });
});

describe('GitHubClient', () => {
  it('reads a file, decoding wrapped base64, and returns null when missing', async () => {
    const calls: Call[] = [];
    const content = encodeText('{"app":"mtg-deck-history"}').replace(/(.{8})/g, '$1\n');
    const client = new GitHubClient(
      config,
      fakeFetch(
        {
          'GET https://api.github.com/repos/alice/mtg-deck-history/contents/data/mtg%20deck.json?ref=main': {
            status: 200,
            body: { sha: 'abc', size: 26, content, encoding: 'base64' },
          },
        },
        calls
      )
    );
    const file = await client.getFile();
    assert.deepEqual(file, { sha: 'abc', size: 26, text: '{"app":"mtg-deck-history"}' });
    const headers = calls[0].init?.headers as Record<string, string>;
    assert.equal(headers.Authorization, 'Bearer github_pat_x');
    assert.equal(headers['X-GitHub-Api-Version'], '2022-11-28');
    // Reads must never come from a cache: GitHub's max-age=60 would hand back the pre-push file and its old sha.
    assert.match(calls[0].url, /[?&]nocache=\d+$/);
    assert.equal(calls[0].init?.cache, 'no-store');

    const missing = new GitHubClient(config, fakeFetch({ 'GET https://api.github.com/repos/alice/mtg-deck-history/contents/data/mtg%20deck.json?ref=main': { status: 404, body: { message: 'Not Found' } } }, []));
    assert.equal(await missing.getFile(), null);
  });

  it('falls back to the blob API for large files', async () => {
    const client = new GitHubClient(
      config,
      fakeFetch(
        {
          'GET https://api.github.com/repos/alice/mtg-deck-history/contents/data/mtg%20deck.json?ref=main': {
            status: 200,
            body: { sha: 'big', size: 2_000_000, content: '', encoding: 'none' },
          },
          'GET https://api.github.com/repos/alice/mtg-deck-history/git/blobs/big': { status: 200, body: { content: encodeText('large') } },
        },
        []
      )
    );
    assert.equal((await client.getFile())?.text, 'large');
  });

  it('writes with the expected sha and branch', async () => {
    const calls: Call[] = [];
    const client = new GitHubClient(
      config,
      fakeFetch(
        { 'PUT https://api.github.com/repos/alice/mtg-deck-history/contents/data/mtg%20deck.json': { status: 200, body: { content: { sha: 'new' }, commit: { sha: 'c1' } } } },
        calls
      )
    );
    const result = await client.putFile('{"x":1}', 'old', 'Sync');
    assert.deepEqual(result, { sha: 'new', commitSha: 'c1' });
    const sent = JSON.parse(String(calls[0].init?.body));
    assert.deepEqual(sent, { message: 'Sync', content: encodeText('{"x":1}'), branch: 'main', sha: 'old' });

    const create = new GitHubClient(config, fakeFetch({ 'PUT https://api.github.com/repos/alice/mtg-deck-history/contents/data/mtg%20deck.json': { status: 201, body: { content: { sha: 'n' }, commit: { sha: 'c' } } } }, calls));
    await create.putFile('{}', null, 'Create');
    assert.equal('sha' in JSON.parse(String(calls[1].init?.body)), false);
  });

  it('explains auth and conflict failures', async () => {
    const unauthorized = new GitHubClient(config, fakeFetch({ 'GET https://api.github.com/repos/alice/mtg-deck-history': { status: 401, body: { message: 'Bad credentials' } } }, []));
    await assert.rejects(unauthorized.getRepo(), (e: unknown) => e instanceof GitHubError && e.status === 401 && /Bad credentials/.test(e.message) && /expired/.test(e.message));

    const conflict = new GitHubClient(config, fakeFetch({ 'PUT https://api.github.com/repos/alice/mtg-deck-history/contents/data/mtg%20deck.json': { status: 409, body: { message: 'is at x but expected y' } } }, []));
    await assert.rejects(conflict.putFile('{}', 'y', 'Sync'), (e: unknown) => e instanceof GitHubError && e.status === 409);
  });

  it('rejects a malformed repo slug up front', () => {
    assert.throws(() => new GitHubClient({ ...config, repo: 'nope' }), /owner\/name/);
  });
});


describe('planSync', () => {
  it('pushes when there is no remote file', () => {
    assert.equal(planSync({ remoteSha: null, lastSyncedSha: null, localHash: 'h', lastSyncedHash: null }), 'push');
  });
  it('does nothing when neither side changed', () => {
    assert.equal(planSync({ remoteSha: 's1', lastSyncedSha: 's1', localHash: 'h', lastSyncedHash: 'h' }), 'nothing');
  });
  it('pushes when only this device changed', () => {
    assert.equal(planSync({ remoteSha: 's1', lastSyncedSha: 's1', localHash: 'h2', lastSyncedHash: 'h' }), 'push');
  });
  it('merges when the remote moved, including on a first sync', () => {
    assert.equal(planSync({ remoteSha: 's2', lastSyncedSha: 's1', localHash: 'h', lastSyncedHash: 'h' }), 'merge');
    assert.equal(planSync({ remoteSha: 's1', lastSyncedSha: null, localHash: 'h', lastSyncedHash: null }), 'merge');
  });
});

describe('retry backoff', () => {
  it('waits longer after each failure, capped', () => {
    assert.equal(retryDelayFor(1), 30_000);
    assert.equal(retryDelayFor(2), 60_000);
    assert.equal(retryDelayFor(3), 120_000);
    assert.equal(retryDelayFor(4), 300_000);
    assert.equal(retryDelayFor(9), 300_000);
    assert.equal(retryDelayFor(0), 30_000);
  });
});
