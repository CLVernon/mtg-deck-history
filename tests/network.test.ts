import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { isNetworkError } from '../lib/network.ts';

describe('isNetworkError', () => {
  it('recognises fetch failures from each engine', () => {
    assert.equal(isNetworkError(new TypeError('Failed to fetch')), true);
    assert.equal(isNetworkError(new TypeError('Network request failed')), true);
    assert.equal(isNetworkError(new Error('The network connection was lost.')), true);
  });

  it('leaves server responses and other errors alone', () => {
    assert.equal(isNetworkError(new Error('GitHub returned 401: bad credentials')), false);
    assert.equal(isNetworkError('nope'), false);
    assert.equal(isNetworkError(null), false);
  });
});
