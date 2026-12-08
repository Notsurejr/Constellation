// Unit - compose.ghostTurn: the request of a Black hole turn. The story rides first exactly as it
// was last sent, followed by plain user/assistant messages with no added note, wrapper, or prefill.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import compose from '../../src/js/compose.js';

const ghost = compose.ghostTurn;
const STORY = [
  { role: 'system', content: 'base' },
  { role: 'user', content: 'make a page' },
  { role: 'assistant', content: 'Here.', reasoning_content: 'thought' },
];

test('the story rides first, untouched, and the ghost line goes out verbatim', () => {
  const out = ghost(STORY, [], 'What if the pier burns?');
  assert.deepEqual(out.slice(0, 3), STORY);
  assert.equal(out.length, 4);
  assert.deepEqual(out[3], { role: 'user', content: 'What if the pier burns?' });
  assert.equal(out[3].reasoning_content, undefined);
});

test('multi-turn ghost threads alternate cleanly with zero injected text', () => {
  const thread = [{ text: 'First idea?', reply: 'It could work.' }, { text: 'And this?', reply: 'Also.' }];
  const out = ghost(STORY, thread, 'Third');
  assert.deepEqual(out.slice(3), [
    { role: 'user', content: 'First idea?' },
    { role: 'assistant', content: 'It could work.' },
    { role: 'user', content: 'And this?' },
    { role: 'assistant', content: 'Also.' },
    { role: 'user', content: 'Third' },
  ]);
  assert.equal(compose.GHOST_NOTE, undefined);
});

test('a story that ended on a user turn gets no synthetic assistant line', () => {
  const out = ghost([{ role: 'system', content: 'base' }, { role: 'user', content: 'unanswered' }], [], 'Hello?');
  assert.deepEqual(out, [
    { role: 'system', content: 'base' },
    { role: 'user', content: 'unanswered' },
    { role: 'user', content: 'Hello?' },
  ]);
});

test('a ghost turn that got no reply is continued rather than doubled', () => {
  const out = ghost(STORY, [{ text: 'First idea?', reply: '' }], 'Follow-up');
  assert.deepEqual(out.slice(3), [{ role: 'user', content: 'First idea?\n\nFollow-up' }]);
});

test('no story yet is fine, and nothing odd comes through', () => {
  const out = ghost(null, null, 'Just spitballing');
  assert.deepEqual(out, [{ role: 'user', content: 'Just spitballing' }]);
  const shaped = ghost([], [{ text: '' }, null, { text: 'x' }], 'y');
  assert.deepEqual(shaped, [{ role: 'user', content: 'x\n\ny' }]);
  const frozen = Object.freeze([{ role: 'user', content: 'a' }]);
  assert.doesNotThrow(() => ghost(frozen, [], 'b'));
});
