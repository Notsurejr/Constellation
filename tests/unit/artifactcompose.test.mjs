// Unit - compose.js artifact wire behavior: the named tail blocks (the bytes and the order of
// the existing blocks are pinned), wire-only collapsing of finished pages, and the fence helpers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import compose from '../../src/js/compose.js';

const F = String.fromCharCode(96);   // a backtick, spelled out so this file stays quote-safe
const fence = (lang, title, code) => F + F + F + lang + (title ? ' ' + title : '') + '\n' + code + '\n' + F + F + F;
const PAGE = '<!doctype html>\n<p>hi</p>';
const baseOpts = { thinking: false, preservedThinking: false, sendAttachments: true };
const SYS = { role: 'system', content: 'base' };
const LIST = [SYS, { role: 'user', content: 'make a page' }, { role: 'assistant', content: 'Here.\n\n' + fence('artifact-html', 'Stall', PAGE) }, { role: 'user', content: 'warmer' }];

test('artifactFences finds finished pages with their titles and skips lookalikes inside other code blocks', () => {
  const text = ['Intro.', '', fence('artifact-html', 'Market stall', PAGE), '', 'After.', '', F + F + F + 'js', 'const s = "' + F + F + F + 'artifact-html nope";', F + F + F, ''].join('\n');
  const f = compose.artifactFences(text);
  assert.equal(f.length, 1);
  assert.equal(f[0].title, 'Market stall');
  assert.equal(f[0].code, PAGE);
  assert.equal(f[0].complete, true);
  assert.equal(f[0].lines, 2);
  assert.equal(text.slice(f[0].charStart, f[0].charEnd), fence('artifact-html', 'Market stall', PAGE) + '\n');
  assert.deepEqual(compose.artifactFences(''), []);
  assert.deepEqual(compose.artifactFences(undefined), []);
});

test('a page still being written is reported incomplete, with no closing fence', () => {
  const p = 'Text.\n\n' + F + F + F + 'artifact-html Ledger\n<html>\n<body>';
  const f = compose.artifactFences(p);
  assert.equal(f.length, 1);
  assert.equal(f[0].complete, false);
  assert.equal(f[0].title, 'Ledger');
  assert.equal(f[0].lines, 2);
  assert.equal(p.slice(f[0].charEnd), '');
});

test('collapseArtifacts replaces finished pages with one line and leaves everything else alone', () => {
  const msg = 'Before.\n\n' + fence('artifact-html', 'Stall', PAGE) + '\n\nAfter.';
  const out = compose.collapseArtifacts(msg);
  assert.ok(out.indexOf('[artifact "Stall" | HTML, 2 lines |') !== -1, out);
  assert.equal(out.indexOf('<p>hi</p>'), -1);
  assert.ok(out.startsWith('Before.\n\n') && out.endsWith('\n\nAfter.'), JSON.stringify(out));
  const plain = 'x\n\n' + F + F + F + 'html\n<p>a</p>\n' + F + F + F;
  assert.equal(compose.collapseArtifacts(plain), plain);
  assert.equal(compose.collapseArtifacts('no fences here'), 'no fences here');
  assert.equal(compose.collapseArtifacts(undefined), undefined);
  const cut = F + F + F + 'artifact-html T\n<html>';
  assert.equal(compose.collapseArtifacts(cut), cut);
  // two pages, replaced back to front so the earlier offsets stay true
  const two = compose.collapseArtifacts(fence('artifact-html', 'A', PAGE) + '\n\nmid\n\n' + fence('artifact-html', 'B', PAGE));
  assert.equal(two.split('\n').length, 5);   // stub, blank, "mid", blank, stub
  assert.ok(two.indexOf('[artifact "A"') < two.indexOf('mid') && two.indexOf('mid') < two.indexOf('[artifact "B"'));
});

test('splitArtifactFences cuts the reply into prose and page segments', () => {
  const segs = compose.splitArtifactFences('A.\n\n' + fence('artifact-html', 'S', PAGE) + '\nB.');
  assert.deepEqual(segs.map((s) => s.type), ['text', 'artifact', 'text']);
  assert.equal(segs[0].text, 'A.\n\n');
  assert.equal(segs[1].title, 'S');
  assert.equal(segs[2].text, 'B.');
  assert.deepEqual(compose.splitArtifactFences('plain'), [{ type: 'text', text: 'plain' }]);
  const live = compose.splitArtifactFences('A.\n' + F + F + F + 'artifact-html S\n<html>');
  assert.equal(live.length, 2);
  assert.equal(live[1].complete, false);
});

test('on the wire a finished page collapses only while artifacts are enabled, and no message is added or removed', () => {
  const off = compose.toApiMessages(Object.assign({}, baseOpts), '', null, LIST);
  const on = compose.toApiMessages(Object.assign({}, baseOpts, { artifactsEnabled: true }), '', null, LIST);
  assert.ok(off[2].content.indexOf('<p>hi</p>') !== -1, 'the feature off must send exactly what it does today');
  assert.equal(on[2].content.indexOf('<p>hi</p>'), -1);
  assert.ok(on[2].content.indexOf('[artifact "Stall"') !== -1);
  assert.ok(on[2].content.startsWith('Here.\n\n'));
  assert.equal(on.length, off.length);
  assert.deepEqual(on.filter((m, i) => i !== 2), off.filter((m, i) => i !== 2));
});

test('caller blocks ride the newest user turn above everything else and change nothing else', () => {
  const lore = { items: [{ label: 'Harbor', text: 'Pier Nine closes at the second bell.', constant: false, depth: 0 }] };
  const o = Object.assign({}, baseOpts, { cacheSafeLore: true });
  const plain = compose.toApiMessages(o, 'PROJECT RULES', lore, LIST);
  const sink = {};
  const extra = [{ name: 'Included code: Stall', text: '<artifact_code>x</artifact_code>' }, { name: 'Artifacts note', text: '<artifacts>n</artifacts>' }];
  const withBlocks = compose.toApiMessages(Object.assign({}, o, { tailBlocks: extra }), 'PROJECT RULES', lore, LIST, sink);
  const newest = withBlocks.length - 1;
  assert.equal(withBlocks[newest].content, '<artifacts>n</artifacts>\n\n<artifact_code>x</artifact_code>\n\n' + plain[newest].content);
  assert.deepEqual(withBlocks.slice(0, newest), plain.slice(0, newest));
  assert.deepEqual(sink.tail.map((b) => b.name), ['Artifacts note', 'Included code: Stall', 'Lore', 'Project instructions']);
  assert.equal(sink.original, 'warmer');
  const c = withBlocks[newest].content;
  assert.ok(c.indexOf('<artifacts>n</artifacts>') < c.indexOf('<artifact_code>x</artifact_code>'));
  assert.ok(c.indexOf('<artifact_code>x</artifact_code>') < c.indexOf('<lore:Harbor>'));
  assert.ok(c.indexOf('<lore:Harbor>') < c.indexOf('<project_instructions>'));
  assert.ok(c.endsWith('warmer'));
});

test('the sink records only what lands on the newest turn, and the wire objects carry nothing extra', () => {
  const sink = {};
  const deep = compose.toApiMessages(Object.assign({}, baseOpts, { projectDepth: 2 }), 'RULES', null, LIST, sink);
  assert.deepEqual(sink.tail, []);
  assert.equal(sink.original, 'warmer');
  assert.ok(deep[1].content.indexOf('<project_instructions>') === 0);
  const bare = {};
  compose.toApiMessages(baseOpts, '', null, LIST, bare);
  assert.deepEqual(bare.tail, []);
  const allKeys = new Set();
  compose.toApiMessages(Object.assign({}, baseOpts, { tailBlocks: [{ name: 'x', text: 'y' }] }), '', null, LIST, {}).forEach((m) => Object.keys(m).forEach((k) => allKeys.add(k)));
  assert.deepEqual(Array.from(allKeys).sort(), ['content', 'role']);
});

test('artifactTailBlocks lists the ticked pages first, then the note', () => {
  const b = compose.artifactTailBlocks([{ title: 'Stall', code: PAGE }, { title: 'bad"<>title', code: '<x>' }, { title: 'empty', code: '   ' }, null, { title: '   ', code: '<y>' }], true);
  assert.deepEqual(b.map((x) => x.name), ['Included code: Stall', 'Included code: bad title', 'Included code: Untitled', 'Artifacts note']);
  assert.ok(b[0].text.indexOf(F + F + F + 'html\n' + PAGE + '\n' + F + F + F) !== -1);
  assert.ok(b[0].text.indexOf('title="Stall"') !== -1);
  assert.equal(b[1].text.indexOf('<'), b[1].text.indexOf('<artifact_code'));
  assert.equal(compose.ARTIFACT_NOTE.startsWith('<artifacts>') && compose.ARTIFACT_NOTE.endsWith('</artifacts>'), true);
  assert.ok(compose.ARTIFACT_NOTE.indexOf('artifact-html') !== -1 && compose.ARTIFACT_NOTE.indexOf('No external scripts') !== -1);
  assert.deepEqual(compose.artifactTailBlocks([], false), []);
  assert.equal(compose.artifactTailBlocks(null, false).length, 0);
});
