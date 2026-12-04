// Unit - tests/bench.mjs: the two pure pieces of a workbench failure report (where two values
// part, and the window of two strings shown around that place). Importing the workbench starts
// nothing.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { firstDiff, around } from '../bench.mjs';

test('firstDiff names the exact place two values part', () => {
  assert.equal(firstDiff({ a: [1, 2] }, { a: [1, 2] }, 'v'), null);
  assert.deepEqual(firstDiff({ a: [1, { b: 'x' }] }, { a: [1, { b: 'y' }] }, 'v'), { path: 'v.a[1].b', exp: 'x', act: 'y' });
  assert.deepEqual(firstDiff([1, 2], [1, 2, 3], 'v'), { path: 'v.length', exp: 2, act: 3 });
  assert.deepEqual(firstDiff({ a: 1, b: 2 }, { a: 1 }, 'v'), { path: 'v.b', exp: 2, act: '(missing in actual)' });
  assert.deepEqual(firstDiff({ a: 1 }, { a: 1, c: 3 }, 'v'), { path: 'v.c', exp: '(not expected)', act: 3 });
  assert.deepEqual(firstDiff('abc', 'abd', 'v'), { path: 'v', exp: 'abc', act: 'abd' });
  assert.deepEqual(firstDiff(undefined, 0, 'v'), { path: 'v', exp: undefined, act: 0 });
  assert.deepEqual(firstDiff([1], { 0: 1 }, 'v'), { path: 'v', exp: [1], act: { 0: 1 } });
});

test('around shows the same window of two strings, centred on the place they part', () => {
  assert.deepEqual(around('the quick brown fox', 'the quick brown fix'), { exp: 'the quick brown fox', act: 'the quick brown fix' });
  assert.deepEqual(around('abc', 'abcdef'), { exp: 'abc', act: 'abcdef' });
  const exp = 'x'.repeat(100) + 'abc' + 'y'.repeat(100);
  const act = 'x'.repeat(100) + 'abd' + 'y'.repeat(100);
  const w = around(exp, act);
  assert.equal(w.exp.length, 126);
  assert.ok(w.exp.startsWith('...') && w.exp.endsWith('...'));
  assert.ok(w.exp.indexOf('abc') !== -1 && w.act.indexOf('abd') !== -1);
  // they part at index 102 ("abc" against "abd"), so the window opens at 52: exactly 48 of the 100 x's
  assert.ok(w.exp.indexOf('x'.repeat(48)) !== -1 && w.exp.indexOf('x'.repeat(49)) === -1, 'the common run before the difference is cut to 50 characters');
});
