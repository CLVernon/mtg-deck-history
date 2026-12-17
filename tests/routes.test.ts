import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, relative } from 'node:path';
import { describe, it } from 'node:test';

/**
 * Expo Router resolves an href against every route copy, preferring the
 * group the user is in. A modal at the root such as deck/[deckId]/version/new
 * can lose to a dynamic page in the tabs group (deck/[deckId]/version/[versionId])
 * when that page is a directory index, which once sent "New version" to a
 * "Version not found" page. This builds the real route tree from app/ and
 * resolves each modal href the way the router does, cold and from inside the tabs.
 */
const require = createRequire(import.meta.url);
const appDir = new URL('../app', import.meta.url).pathname;
const { getRoutes } = require('expo-router/build/getRoutesCore.js');
const { getLinkingConfig } = require('expo-router/build/getLinkingConfig.js');
const { getStateFromPath } = require('expo-router/build/fork/getStateFromPath.js');

const files: string[] = [];
(function walk(dir: string) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, entry.name);
    if (entry.isDirectory()) walk(p);
    else if (/\.tsx?$/.test(entry.name)) files.push('./' + relative(appDir, p));
  }
})(appDir);
const context = Object.assign((_key: string) => ({ default: () => null }), { keys: () => files });
const routes = getRoutes(context, { ignoreEntryPoints: true, ignoreRequireErrors: true, platform: 'web' });
const linking = getLinkingConfig(routes, context, { metaOnly: true });

/** The route names from the root down to the focused screen, joined with " > ". */
function resolve(path: string, from?: string): string {
  const state = getStateFromPath(path, linking.config, from?.split('/'));
  const names: string[] = [];
  let s = state;
  while (s) {
    const r = s.routes[s.index ?? s.routes.length - 1];
    names.push(r.name);
    s = r.state;
  }
  return names.join(' > ');
}

const ORIGINS = ['(tabs)/(decks)/index', '(tabs)/(decks)/deck/[deckId]/index', '(tabs)/(decks)/deck/[deckId]/version/[versionId]', '(tabs)/(events)/events', '(tabs)/(players)/player/[name]'];
const MODALS: [string, string][] = [
  ['/deck/new', '__root > deck/new'],
  ['/deck/1/edit', '__root > deck/[deckId]/edit'],
  ['/deck/1/version/new', '__root > deck/[deckId]/version/new'],
  ['/deck/1/version/2/edit', '__root > deck/[deckId]/version/[versionId]/edit'],
  ['/deck/1/version/2/guide/new', '__root > deck/[deckId]/version/[versionId]/guide/new'],
  ['/deck/1/version/2/guide/3', '__root > deck/[deckId]/version/[versionId]/guide/[entryId]'],
  ['/deck/1/match/new', '__root > deck/[deckId]/match/new'],
];

describe('modal routes', () => {
  for (const [href, expected] of MODALS) {
    it(`${href} opens its modal from anywhere`, () => {
      assert.equal(resolve(href), expected);
      for (const origin of ORIGINS) assert.equal(resolve(href, origin), expected, `from ${origin}`);
    });
  }

  it('dynamic pages in the tabs still match their own ids', () => {
    assert.equal(resolve('/deck/1/version/2', '(tabs)/(decks)/deck/[deckId]/index'), '__root > (tabs) > (decks) > deck/[deckId]/version/[versionId]');
    assert.equal(resolve('/deck/1/match/2', '(tabs)/(decks)/deck/[deckId]/index'), '__root > (tabs) > (decks) > deck/[deckId]/match/[matchId]');
    assert.equal(resolve('/deck/1', '(tabs)/(decks)/index'), '__root > (tabs) > (decks) > deck/[deckId]/index');
  });
});
