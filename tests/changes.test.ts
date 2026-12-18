import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { emitChange, subscribeChanges, type ChangeKind } from '../lib/changes';

describe('change bus', () => {
  it('delivers each emitted kind to a subscriber', () => {
    const got: ChangeKind[] = [];
    const stop = subscribeChanges((k) => got.push(k));
    emitChange('local');
    emitChange('replaced');
    stop();
    assert.deepEqual(got, ['local', 'replaced']);
  });

  it('stops delivering after unsubscribe', () => {
    const got: ChangeKind[] = [];
    const stop = subscribeChanges((k) => got.push(k));
    emitChange('local');
    stop();
    emitChange('local');
    assert.deepEqual(got, ['local']);
  });

  it('delivers to every subscriber, and unsubscribing one leaves the others', () => {
    const a: ChangeKind[] = [];
    const b: ChangeKind[] = [];
    const stopA = subscribeChanges((k) => a.push(k));
    const stopB = subscribeChanges((k) => b.push(k));
    emitChange('local');
    stopA();
    emitChange('replaced');
    stopB();
    assert.deepEqual(a, ['local']);
    assert.deepEqual(b, ['local', 'replaced']);
  });

  it('calling unsubscribe twice is harmless', () => {
    const stop = subscribeChanges(() => undefined);
    stop();
    assert.doesNotThrow(() => stop());
  });

  it('emits to nobody without error', () => {
    assert.doesNotThrow(() => emitChange('local'));
  });

  it('a listener that unsubscribes itself (or another) during an emit does not break the round', () => {
    const got: string[] = [];
    let stopB = () => undefined as void;
    const stopA = subscribeChanges((k) => {
      got.push(`a:${k}`);
      stopB();
    });
    stopB = subscribeChanges((k) => got.push(`b:${k}`));
    emitChange('local');
    stopA();
    assert.deepEqual(got, ['a:local', 'b:local']);
  });

  it('a listener subscribed during an emit is not called for that emit', () => {
    const got: string[] = [];
    let stopLate = () => undefined as void;
    const stop = subscribeChanges((k) => {
      got.push(`first:${k}`);
      stopLate = subscribeChanges((k2) => got.push(`late:${k2}`));
    });
    emitChange('replaced');
    stop();
    stopLate();
    assert.deepEqual(got, ['first:replaced']);
  });
});
