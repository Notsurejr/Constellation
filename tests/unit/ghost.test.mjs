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

// ---- the story a Black hole turn carries ----
// It ends on a reply of the model's that has words in it: a line of the author's that got no
// reply, and a reply that stopped before its first word, are left out.
const story = compose.ghostStory;
const SYS = { role: 'system', content: 'instructions' };
const REPLY = { role: 'assistant', content: 'The gulls wake first.', reasoning_content: 'thought' };

test('the story is what was last sent, plus the reply that came back after it', () => {
  const sent = [SYS, { role: 'user', content: 'Take me to the pier.' }];
  assert.deepEqual(story(sent, sent.concat([REPLY])), [SYS, sent[1], REPLY]);
});

test('a reply stopped before its first word is left out: the story ends on the last reply with words', () => {
  const sent = [SYS, { role: 'user', content: 'first' }, REPLY, { role: 'user', content: 'stopped line' }];
  const live = sent.concat([{ role: 'assistant', content: '' }]);
  assert.deepEqual(story(sent, live), [SYS, sent[1], REPLY]);
  assert.deepEqual(story(live, live), [SYS, sent[1], REPLY], 'the same when nothing new came back');
});

test('a line that got no reply (a send that failed) is left out', () => {
  const sent = [SYS, { role: 'user', content: 'first' }, REPLY, { role: 'user', content: 'failed line' }];
  assert.deepEqual(story(sent, sent), [SYS, sent[1], REPLY]);
});

test('with no reply that has words, only the opening instructions remain', () => {
  assert.deepEqual(story([SYS, { role: 'user', content: 'first' }, { role: 'assistant', content: '' }], null), [SYS]);
  assert.deepEqual(story([{ role: 'user', content: 'first' }], null), []);
});

test('after a restart there is no last request: the story is what a send would carry, cut the same way', () => {
  const live = [SYS, { role: 'user', content: 'first' }, REPLY, { role: 'user', content: 'stopped' }, { role: 'assistant', content: '' }];
  assert.deepEqual(story(null, live), [SYS, live[1], REPLY]);
  assert.deepEqual(story(undefined, undefined), []);
});

test('the inputs are never changed', () => {
  const sent = Object.freeze([SYS, Object.freeze({ role: 'user', content: 'first' })]);
  const live = Object.freeze([SYS, { role: 'user', content: 'first' }, Object.freeze(REPLY)]);
  const out = story(sent, live);
  assert.deepEqual(out, [SYS, live[1], REPLY]);
  assert.equal(sent.length, 2);
  assert.notEqual(out[2], REPLY);
});

test('a line after such a story always follows a reply of the model, or the instructions alone', () => {
  const sent = [SYS, { role: 'user', content: 'first' }, REPLY, { role: 'user', content: 'stopped line' }];
  const live = sent.concat([{ role: 'assistant', content: '' }]);
  assert.deepEqual(ghost(story(sent, live), [], 'Hello?'), [SYS, sent[1], REPLY, { role: 'user', content: 'Hello?' }]);
  const failed = [SYS, { role: 'user', content: 'first' }];
  assert.deepEqual(ghost(story(failed, failed), [], 'Hello?'), [SYS, { role: 'user', content: 'Hello?' }]);
});
