// Unit - compose.ghostTurn: the request of a Black hole turn. The story rides exactly as it was
// last sent, the note that tells the model what this is appears once, and the alternation the
// providers expect is kept whatever came before.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import compose from '../../src/js/compose.js';

const ghost = compose.ghostTurn;
const STORY = [
  { role: 'system', content: 'base' },
  { role: 'user', content: 'make a page' },
  { role: 'assistant', content: 'Here.', reasoning_content: 'thought' },
];

test('the story rides first, untouched, with its reasoning as it was sent', () => {
  const out = ghost(STORY, [], 'What if the pier burns?');
  assert.deepEqual(out.slice(0, 3), STORY);
  assert.equal(out.length, 4);
  assert.equal(out[3].role, 'user');
  assert.ok(out[3].content.startsWith('<blackhole>\n'));
  assert.ok(out[3].content.endsWith('\n</blackhole>\n\nAUTHOR: What if the pier burns?'));
  assert.equal(out[3].reasoning_content, undefined);
});

test('the note appears on the first ghost turn only; later turns alternate', () => {
  const thread = [{ text: 'First idea?', reply: 'It could work.' }, { text: 'And this?', reply: 'Also.' }];
  const out = ghost(STORY, thread, 'Third');
  assert.deepEqual(out.slice(3).map((m) => m.role), ['user', 'assistant', 'user', 'assistant', 'user']);
  assert.equal(out.filter((m) => String(m.content).includes('<blackhole>')).length, 1);
  assert.deepEqual(out.slice(3).map((m) => m.content), [
    out[3].content,
    'It could work.',
    'AUTHOR: And this?',
    'Also.',
    'AUTHOR: Third',
  ]);
});

test('a story that paused on a user turn gets a stand-in so the turns still alternate', () => {
  const out = ghost([{ role: 'system', content: 'base' }, { role: 'user', content: 'unanswered' }], [], 'Hello?');
  assert.deepEqual(out.map((m) => m.role), ['system', 'user', 'assistant', 'user']);
  assert.equal(out[2].role, 'assistant');
  assert.notEqual(out[2].content, '');
});

test('a turn that got no reply is continued rather than doubled', () => {
  const out = ghost(STORY, [{ text: 'First idea?', reply: '' }], 'Follow-up');
  assert.deepEqual(out.slice(3).map((m) => m.role), ['user']);
  assert.ok(out[3].content.endsWith('AUTHOR: First idea?\n\nAUTHOR: Follow-up'));
});

test('no story yet is fine, and nothing odd comes through', () => {
  const out = ghost(null, null, 'Just spitballing');
  assert.equal(out.length, 1);
  assert.ok(out[0].content.includes('AUTHOR: Just spitballing'));
  const shaped = ghost([], [{ text: '' }, null, { text: 'x' }], 'y');
  assert.equal(shaped.length, 1, 'empty entries are skipped and the unreplied turn is continued');
  assert.ok(shaped[0].content.endsWith('AUTHOR: x\n\nAUTHOR: y'));
  assert.equal(compose.GHOST_NOTE.startsWith('The story above is for reference only.'), true);
  const frozen = Object.freeze([{ role: 'user', content: 'a' }]);
  assert.doesNotThrow(() => ghost(frozen, [], 'b'));
});
