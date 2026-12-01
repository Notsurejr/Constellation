// Unit - artifact-sandbox.js: the policy a model-written artifact runs under (no network, no
// storage, inline code only), the transient preview pool, and the hooks that keep the app page
// as strict as before while admitting exactly one new kind of frame.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import A from '../../src/js/artifact-sandbox.js';

const ROOT = new URL('../../', import.meta.url);
const read = (rel) => fs.readFileSync(new URL(rel, ROOT), 'utf8');
const directive = (csp, name) => (csp.split(';').map((d) => d.trim()).find((d) => d.split(' ')[0] === name) || '');

test('the artifact policy allows inline scripts and styles and data:/blob: images, nothing else', () => {
  assert.equal(directive(A.ARTIFACT_CSP, 'default-src'), "default-src 'none'");
  assert.equal(directive(A.ARTIFACT_CSP, 'script-src'), "script-src 'unsafe-inline'");
  assert.equal(directive(A.ARTIFACT_CSP, 'style-src'), "style-src 'unsafe-inline'");
  assert.equal(directive(A.ARTIFACT_CSP, 'img-src'), 'img-src data: blob:');
  assert.equal(directive(A.ARTIFACT_CSP, 'connect-src'), "connect-src 'none'");
  assert.equal(directive(A.ARTIFACT_CSP, 'form-action'), "form-action 'none'");
  assert.equal(directive(A.ARTIFACT_CSP, 'base-uri'), "base-uri 'none'");
});

test('the artifact policy grants no eval, no remote source, no frames and no workers', () => {
  assert.equal(A.ARTIFACT_CSP.indexOf('unsafe-eval'), -1);
  assert.equal(A.ARTIFACT_CSP.indexOf('https:'), -1);
  assert.equal(A.ARTIFACT_CSP.indexOf('http:'), -1);
  // None of these may be listed: each would loosen default-src 'none'.
  for (const name of ['frame-src', 'child-src', 'worker-src', 'media-src', 'font-src', 'object-src']) {
    assert.equal(directive(A.ARTIFACT_CSP, name), '', name + ' would loosen default-src none');
  }
  // The app embeds the preview itself, so frame-ancestors must stay out of the document policy.
  assert.equal(directive(A.ARTIFACT_CSP, 'frame-ancestors'), '');
});

test('the app page gains exactly one directive and its script rule is untouched', () => {
  const html = read('src/index.html');
  const tag = html.match(/http-equiv="Content-Security-Policy" content="([^"]*)"/);
  assert.ok(tag, 'the page has a CSP meta tag');
  const parts = tag[1].split(';').map((x) => x.trim());
  assert.equal(parts.filter((x) => x === A.PAGE_CSP_DIRECTIVE).length, 1, 'the page lists the artifact frame rule once');
  assert.equal(directive(tag[1], 'script-src'), "script-src 'self'");
  assert.equal(directive(tag[1], 'default-src'), "default-src 'self'");
});

test('the scheme is registered before the app is ready, served after, and the guards are in place', () => {
  const main = read('main.js');
  const reg = main.indexOf('protocol.registerSchemesAsPrivileged([{ scheme: artifacts.SCHEME');
  const ready = main.indexOf('app.whenReady().then(');
  const handle = main.indexOf('protocol.handle(artifacts.SCHEME');
  assert.ok(reg !== -1 && ready !== -1 && handle !== -1, 'the artifact scheme is wired');
  assert.ok(reg < ready, 'registerSchemesAsPrivileged must precede whenReady');
  assert.ok(handle > ready, 'protocol.handle must follow whenReady');
  assert.ok(main.indexOf('session.defaultSession.setPermissionRequestHandler((_wc, _permission, callback) => callback(false))') !== -1, 'permission requests are denied');
  assert.ok(main.indexOf('session.defaultSession.setPermissionCheckHandler(() => false)') !== -1, 'permission checks are denied');
  assert.ok(main.indexOf("win.webContents.on('will-frame-navigate'") !== -1, 'frames are navigation-guarded');
});

test('the bridge exposes put and release only', () => {
  const preload = read('preload.js');
  assert.ok(preload.indexOf("artifactPut: (html) => ipcRenderer.invoke('artifacts:put', { html })") !== -1);
  assert.ok(preload.indexOf("artifactRelease: (id) => ipcRenderer.invoke('artifacts:release', { id })") !== -1);
  assert.equal(preload.split('artifacts:').length - 1, 3, 'put, release and save are the only artifact channels');
});

test('put validates its input and returns an exact artifact URL', () => {
  assert.equal(A.put(null).ok, false);
  assert.equal(A.put({}).ok, false);
  assert.equal(A.put({ html: '   ' }).ok, false);
  assert.equal(A.put({ html: 42 }).ok, false);
  assert.equal(A.put({ html: 'x'.repeat(A.MAX_CHARS + 1) }).ok, false);
  assert.equal(A.poolSize(), 0, 'rejected input is never pooled');
  const r = A.put({ html: '<!doctype html><p>hi</p>' });
  assert.equal(r.ok, true);
  assert.match(r.id, /^[a-f0-9]{32}$/);
  assert.equal(r.url, 'artifact://doc/' + r.id);
  A.release({ id: r.id });
  assert.equal(A.poolSize(), 0);
});

test('the pool is bounded and drops its oldest document first', () => {
  const ids = [];
  for (let i = 0; i < A.POOL_MAX; i++) ids.push(A.put({ html: '<p>' + i + '</p>' }).id);
  assert.equal(A.poolSize(), A.POOL_MAX);
  const extra = A.put({ html: '<p>one too many</p>' });
  ids.push(extra.id);
  assert.equal(A.poolSize(), A.POOL_MAX, 'the pool never grows past its cap');
  assert.equal(A.respond({ url: 'artifact://doc/' + ids[0] }).status, 404, 'the oldest document was dropped');
  assert.equal(A.respond({ url: extra.url }).status, 200, 'the newest document is served');
  for (const id of ids) A.release({ id });
  assert.equal(A.poolSize(), 0);
});

test('the scheme serves only exact artifact URLs, each under the artifact policy', async () => {
  const html = '<!doctype html><p>doc</p>';
  const r = A.put({ html });
  const res = A.respond({ url: r.url });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('content-security-policy'), A.ARTIFACT_CSP);
  assert.match(res.headers.get('content-type') || '', /^text\/html/);
  assert.equal(await res.text(), html);
  const notHex = 'artifact://doc/' + 'A'.repeat(32);
  for (const bad of [r.url + '/x', r.url + '?x=1', notHex, 'artifact://doc/../' + r.id, 'artifact://doc/../../etc', 'artifact://other/' + r.id, 'https://example.com/' + r.id, 'artifact://doc/', '', undefined]) {
    assert.equal(A.respond({ url: bad }).status, 404, 'served ' + bad);
  }
  A.release({ id: r.id });
  assert.equal(A.respond({ url: r.url }).status, 404, 'a released document is gone');
});

test('while an artifact frame is mounted, no address is handed to the browser', () => {
  const artifact = 'artifact://doc/' + 'a'.repeat(32);
  assert.equal(A.mayOpenExternal('https://example.com/page', []), true, 'without an artifact the hand-off is unchanged');
  assert.equal(A.mayOpenExternal('https://example.com/page', ['about:blank']), true);
  assert.equal(A.mayOpenExternal('https://example.com/page', [artifact]), false, 'an artifact window must silence the hand-off');
  assert.equal(A.mayOpenExternal('https://example.com/page', ['about:blank', artifact]), false);
  for (const u of ['file:///C:/Windows/win.ini', 'javascript:alert(1)', 'mailto:a@b.c', 'ftp://x/', '', undefined]) {
    assert.equal(A.mayOpenExternal(u, []), false, 'handed over ' + u);
  }
  assert.deepEqual(A.frameUrls(null), ['artifact:'], 'an unreadable frame tree fails closed');
  assert.deepEqual(A.frameUrls({ mainFrame: { frames: [{ url: 'about:blank' }, { url: artifact }] } }), ['about:blank', artifact]);
});

test('the app has exactly one way out to the browser, and it is the guarded one', () => {
  const main = read('main.js');
  assert.equal(main.split('shell.openExternal(').length - 1, 1, 'openExternal must keep a single call site');
  assert.ok(main.indexOf('artifacts.mayOpenExternal(url, artifacts.frameUrls(win.webContents)) && !process.env.CONSTELLATION_NO_EXTERNAL) shell.openExternal(url)') !== -1, 'the call site must sit behind the artifact guard and the test switch');
});

test('a frame may load an artifact document or the app page, nothing else', () => {
  const good = 'a'.repeat(32);
  assert.equal(A.mayFrameNavigate('artifact://doc/' + good), true);
  assert.equal(A.mayFrameNavigate('file:///C:/app/src/index.html'), true);
  for (const u of ['https://example.com/', 'http://127.0.0.1:8188/', 'artifact://doc/not-an-id', 'artifact://doc/' + good + '/x', 'javascript:alert(1)', 'about:blank', 'about:srcdoc', 'blob:file:///x', '', undefined, null]) {
    assert.equal(A.mayFrameNavigate(u), false, 'allowed ' + u);
  }
});
