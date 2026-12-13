import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { base64Decode, base64Encode, decodeText, encodeText } from '../lib/base64.ts';

describe('base64', () => {
  it('matches the standard alphabet and padding', () => {
    assert.equal(encodeText(''), '');
    assert.equal(encodeText('f'), 'Zg==');
    assert.equal(encodeText('fo'), 'Zm8=');
    assert.equal(encodeText('foo'), 'Zm9v');
    assert.equal(encodeText('foobar'), 'Zm9vYmFy');
    assert.equal(encodeText('{"a":1}'), Buffer.from('{"a":1}').toString('base64'));
  });

  it('round-trips unicode card names and emoji', () => {
    const text = 'Æther Vial · Wear // Tear · Jötun Grunt · 🃏 · 日本語';
    assert.equal(encodeText(text), Buffer.from(text, 'utf8').toString('base64'));
    assert.equal(decodeText(encodeText(text)), text);
  });

  it('ignores the newlines GitHub inserts into content', () => {
    const b64 = Buffer.from('hello world, this is long enough to wrap').toString('base64');
    const wrapped = b64.replace(/(.{10})/g, '$1\n');
    assert.equal(decodeText(wrapped), 'hello world, this is long enough to wrap');
  });

  it('round-trips arbitrary bytes', () => {
    const bytes = Uint8Array.from({ length: 256 }, (_, i) => i);
    assert.deepEqual([...base64Decode(base64Encode(bytes))], [...bytes]);
  });
});
