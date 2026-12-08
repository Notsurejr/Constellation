// Unit - attachmentRail.layout: where the stars of the attachment rail sit along the scroll bar.
// Pure: nothing here touches the page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import rail from '../../src/js/attachmentrail.js';

const layout = rail.layout;

test('no stars, or a rail without height, gives nothing', () => {
  assert.deepEqual(layout([], 500), []);
  assert.deepEqual(layout(null, 500), []);
  assert.deepEqual(layout([10], 0), []);
});

test('a star sits where its message is', () => {
  assert.deepEqual(layout([100, 300, 450], 500), [100, 300, 450]);
  assert.equal(rail.marks().length, 0, 'nothing was placed yet');
});

test('the ends of the rail are kept clear', () => {
  assert.deepEqual(layout([0, 500], 500), [11, 489]);
  assert.deepEqual(layout([-40, 900], 500), [11, 489]);
  assert.deepEqual(layout([5, 490], 500, 14, 20), [20, 480]);
});

test('stars whose messages are close together are eased apart, and the cluster keeps its place', () => {
  const out = layout([100, 104, 108, 112], 500);
  assert.deepEqual(out, [85, 99, 113, 127]);
  assert.equal(out.reduce((s, y) => s + y, 0) / 4, 106, 'the centre of the cluster is the centre of its messages');
});

test('a cluster near an end is pushed back inside, and never turns around', () => {
  const out = layout([11, 13, 15], 500);
  assert.ok(out.every((y, i) => y >= 11 && (i === 0 || y > out[i - 1])), JSON.stringify(out));
  assert.ok(out[2] <= 43, JSON.stringify(out));
});

test('more stars than the rail can hold stay inside it, in order', () => {
  const wanted = Array.from({ length: 30 }, (_, i) => 200 + i);
  const out = layout(wanted, 300);
  assert.equal(out.length, 30);
  assert.ok(out.every((y, i) => y >= 11 && y <= 289 && (i === 0 || y >= out[i - 1])), JSON.stringify(out));
});

test('a gap and an edge of your own are honoured', () => {
  assert.deepEqual(layout([10, 20], 100, 30, 5), [5, 30]);
});
