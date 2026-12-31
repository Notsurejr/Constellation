// Workbench: the real app, kept running, for checks that are still being written.
//
// The full suite (npm run test:all) is the release gate. It boots the app and runs everything,
// which makes it an expensive place to learn that a new check has a wrong id or a miscounted
// number. The workbench is where a check is written first:
//
//   node tests/bench.mjs up                     boot the app and leave it running
//   node tests/bench.mjs run <script.mjs>...    run scratch scripts against it (seconds)
//   node tests/bench.mjs eval "<expression>"    ask the running app one question
//   node tests/bench.mjs status / down
//
// A scratch script PRINTS what it sees; the expected values of the real check are copied from
// that print, never from a reading of the code. A failed check prints the comparison and the
// line it failed on, saves a screenshot, and the app stays up for a follow-up question.
//
// Its own ports (CDP 9236, CLI 7336, mock 7394) and a throwaway profile in the temp folder:
// never the installed app, a lab window, or the e2e/chaos profiles. It stops only processes
// it started itself, matched by those ports. The app restarts by itself when the app's code
// changes, so a run never reads stale files.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import http from 'node:http';
import crypto from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { inspect, isDeepStrictEqual } from 'node:util';
import assert from 'node:assert/strict';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HOME = path.join(os.tmpdir(), 'constellation-bench');
const STATE_FILE = path.join(HOME, 'state.json');
const PROFILE = path.join(HOME, 'profile');
const SHOTS = path.join(HOME, 'shots');
const SCRATCH = path.join(HOME, 'scratch');
const MOCK_SERVER = path.join(REPO, '..', 'lab', 'mock-server.mjs');
const CDP_PORT = 9236;    // this tool's own (lab probes 9231, e2e 9233, chaos 9234)
const CLI_PORT = 7336;    // (lab 7332, e2e 7333, chaos 7334)
const MOCK_PORT = 7394;   // (lab 7390, e2e 7391, chaos 7392)
const APP_MARK = '--remote-debugging-port=' + CDP_PORT;   // only this tool's app carries this
const MOCK_MARK = '--workbench-mock=' + MOCK_PORT;        // only this tool's mock carries this
// Applied on every attach and never changed while a session runs: a live change of the emulated
// size or density crashes the page process in Electron 31 (see the Workbench section of tests/README.md).
const VIEWPORT = { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false };

const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const note = (text) => console.error(text);   // the workbench's own voice; results go to stdout
const SHOW = { depth: null, maxArrayLength: null, maxStringLength: null, breakLength: 140, compact: true };
const show = (value) => inspect(value, SHOW);
const slug = (text) => String(text).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'check';
const ago = (ts) => { const s = Math.round((Date.now() - ts) / 1000); return s < 90 ? s + ' s' : Math.round(s / 60) + ' min'; };

// ---- what the app's code looks like right now (changes when any app file is edited) ----
function fingerprint() {
  const h = crypto.createHash('sha1');
  const walk = (rel) => {
    let st;
    try { st = fs.statSync(path.join(REPO, rel)); } catch (e) { return; }
    if (st.isDirectory()) fs.readdirSync(path.join(REPO, rel)).sort().forEach((name) => walk(path.join(rel, name)));
    else h.update(rel + '|' + st.size + '|' + Math.floor(st.mtimeMs) + '\n');
  };
  ['main.js', 'preload.js', 'mdexport.js', 'src'].forEach(walk);
  return h.digest('hex').slice(0, 12);
}

// ---- the two pure pieces of a failure report ----
// Where two values part: the path of the first differing leaf.
export function firstDiff(exp, act, at) {
  if (isDeepStrictEqual(exp, act)) return null;
  const plain = (v) => v !== null && typeof v === 'object' && (Object.getPrototypeOf(v) === Object.prototype || Object.getPrototypeOf(v) === null);
  if (Array.isArray(exp) && Array.isArray(act)) {
    if (exp.length !== act.length) return { path: at + '.length', exp: exp.length, act: act.length };
    for (let i = 0; i < exp.length; i++) if (!isDeepStrictEqual(exp[i], act[i])) return firstDiff(exp[i], act[i], at + '[' + i + ']');
  } else if (plain(exp) && plain(act)) {
    const ek = Object.keys(exp), ak = Object.keys(act);
    for (const k of ek) if (!Object.prototype.hasOwnProperty.call(act, k)) return { path: at + '.' + k, exp: exp[k], act: '(missing in actual)' };
    for (const k of ak) if (!Object.prototype.hasOwnProperty.call(exp, k)) return { path: at + '.' + k, exp: '(not expected)', act: act[k] };
    for (const k of ek) if (!isDeepStrictEqual(exp[k], act[k])) return firstDiff(exp[k], act[k], at + '.' + k);
  }
  return { path: at, exp, act };
}
// The same window of two strings, centred on the character where they part.
export function around(exp, act) {
  let i = 0;
  const n = Math.min(exp.length, act.length);
  while (i < n && exp[i] === act[i]) i++;
  const from = Math.max(0, i - 50), to = i + 70;
  const cut = (s) => (from > 0 ? '...' : '') + s.slice(from, to) + (s.length > to ? '...' : '');
  return { exp: cut(exp), act: cut(act) };
}

// ---- ports and processes ----
function portFree(port) {
  return new Promise((ok) => {
    const s = net.createServer();
    s.once('error', () => ok(false));
    s.listen(port, '127.0.0.1', () => s.close(() => ok(true)));
  });
}
const allPortsFree = async () => (await portFree(CDP_PORT)) && (await portFree(CLI_PORT)) && (await portFree(MOCK_PORT));
const portsBusy = () => 'a workbench port (' + [CDP_PORT, CLI_PORT, MOCK_PORT].join('/') + ') is in use by something that is not the workbench. Nothing was started and nothing was stopped.';

// Plain http with the agent off: no keep-alive socket is left to hold a command open.
function httpAsk(url, { method = 'GET', headers = {}, body = null } = {}) {
  return new Promise((ok, no) => {
    const req = http.request(url, { agent: false, method, headers, timeout: 1500 }, (res) => {
      let text = '';
      res.setEncoding('utf8');
      res.on('data', (c) => { text += c; });
      res.on('end', () => ok({ status: res.statusCode, body: text }));
    });
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', no);
    if (body) req.write(body);
    req.end();
  });
}
async function pageTarget() {
  try {
    const r = await httpAsk('http://127.0.0.1:' + CDP_PORT + '/json/list');
    const list = JSON.parse(r.body);
    return (Array.isArray(list) ? list : []).find((t) => t.type === 'page' && String(t.url || '').startsWith('file://')) || null;
  } catch (e) { return null; }   // nothing answers: not running
}

const psq = (text) => "'" + String(text).replace(/'/g, "''") + "'";
function powershell(script) {
  const r = spawnSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', script], { encoding: 'utf8', timeout: 40000 });
  return r.status === 0 ? String(r.stdout || '').trim() : '';
}
// Stops this tool's app and nothing else: only processes whose command line carries this
// tool's debug port match (the installed app, a lab window and the test suites do not). The
// roots of those process trees are stopped whole, so the renderer children go with them.
function stopApp() {
  const out = powershell([
    '$mark = ' + psq(APP_MARK),
    "$names = @('electron.exe', 'cmd.exe', 'node.exe')",
    '$hit = @(Get-CimInstance Win32_Process | Where-Object { $names -contains $_.Name -and $_.CommandLine -and $_.CommandLine.Contains($mark) })',
    '$ids = @($hit | ForEach-Object { $_.ProcessId })',
    '$roots = @($hit | Where-Object { $ids -notcontains $_.ParentProcessId })',
    'foreach ($p in $roots) { & taskkill.exe /pid $p.ProcessId /T /F 2>&1 | Out-Null }',
    'Write-Output $hit.Count',
  ].join('\n'));
  return Number(out) || 0;
}
function stopMock(pid) {
  if (!pid) return;
  powershell([
    '$p = Get-CimInstance Win32_Process -Filter "ProcessId = ' + Number(pid) + '"',
    'if ($p -and $p.CommandLine -and $p.CommandLine.Contains(' + psq(MOCK_MARK) + ')) { Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue }',
  ].join('\n'));
}
async function stopAll() {
  const state = readState();
  const stopped = stopApp();
  if (state) stopMock(state.mockPid);
  // Only wait for ports when something of this tool's was stopped; a port held by something
  // else never frees up, and the caller refuses at once instead.
  if (stopped || state) for (let i = 0; i < 60 && !(await allPortsFree()); i++) await sleep(250);
  fs.rmSync(STATE_FILE, { force: true });
  return stopped;
}

// ---- state ----
function readState() {
  try { return JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')); } catch (e) { return null; }
}

// ---- starting and attaching ----
async function freshProfile() {
  fs.mkdirSync(HOME, { recursive: true });
  for (let i = 0; i < 6; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; }   // a profile is always staged anew: runs stay repeatable
    catch (e) { if (i === 5) throw new Error('the old profile is still locked by a running app (' + e.message + ')'); await sleep(700); }
  }
  fs.mkdirSync(PROFILE, { recursive: true });
}
// A start that does not finish says why: the page's state and what it threw.
async function whyNotHealthy(app) {
  let page;
  try { page = await app.ev('({ ready: document.readyState, modules: Object.keys(window.Constellation || {}).join(","), send: !!document.getElementById("send") })'); } catch (e) { page = 'the page is not answering: ' + e.message; }
  const thrown = app.events.filter((m) => m.method === 'Runtime.exceptionThrown' || (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') || (m.method === 'Log.entryAdded' && m.params.entry && m.params.entry.level === 'error')).slice(0, 5)
    .map((m) => m.method === 'Runtime.exceptionThrown' ? String(((m.params.exceptionDetails || {}).exception || {}).description || (m.params.exceptionDetails || {}).text || '').split('\n')[0] : (m.method === 'Log.entryAdded' ? m.params.entry.text : (m.params.args || []).map((a) => (a && a.value != null) ? a.value : (a && a.description)).join(' ')));
  return '\n  page: ' + show(page) + (thrown.length ? '\n  errors during start:\n    ' + thrown.join('\n    ') : '\n  no errors during start');
}
async function waitHealthy(app, limitMs) {
  const started = Date.now();
  for (;;) {
    let ready = false;
    try { ready = await app.ev('!!(window.Constellation && Constellation.chat && Constellation.md && Constellation.sessions && document.getElementById("send"))'); } catch (e) { /* the page is still loading */ }
    if (ready) return;
    if (Date.now() - started > limitMs) throw new Error('the app did not finish starting within ' + Math.round(limitMs / 1000) + ' s' + (await whyNotHealthy(app)));
    await sleep(250);
  }
}
async function boot() {
  await freshProfile();
  const fixtures = await import(pathToFileURL(path.join(REPO, 'tests', 'helpers', 'fixtures.mjs')).href);
  fixtures.stageProfile(PROFILE);   // the same staging the e2e suite uses: the mock endpoint, no real key
  fixtures.stageSmallChat(PROFILE);
  fs.mkdirSync(SHOTS, { recursive: true });
  fs.mkdirSync(SCRATCH, { recursive: true });

  const mock = spawn(process.execPath, [MOCK_SERVER, MOCK_MARK], { env: Object.assign({}, process.env, { MOCK_PORT: String(MOCK_PORT) }), stdio: 'ignore', windowsHide: true, detached: true });   // outlives this command, like the app
  mock.unref();
  let mockUp = false;
  for (let i = 0; i < 40 && !mockUp; i++) {
    try {
      // Any answer proves the mock is up. It must not be asked for a reply and cut off half-way:
      // the mock has no listener for a dropped reply, and it dies on one.
      await httpAsk('http://127.0.0.1:' + MOCK_PORT + '/workbench-health');
      mockUp = true;
    } catch (e) { /* not up yet */ }
    if (!mockUp) await sleep(150);
  }
  if (!mockUp) { stopMock(mock.pid); throw new Error('the mock endpoint never answered on port ' + MOCK_PORT + ' (lab/mock-server.mjs, beside the repo)'); }

  const electronExe = (await import('node:module')).createRequire(path.join(REPO, 'package.json'))('electron');
  const env = Object.assign({}, process.env, { CONSTELLATION_USER_DATA: PROFILE, CONSTELLATION_PORT: String(CLI_PORT), CONSTELLATION_NO_EXTERNAL: '1' });
  delete env.ELECTRON_RUN_AS_NODE;   // set by Electron-based hosts: it would start plain Node instead of the app
  // detached + unref: the app outlives this command. `down` (or the next start) stops it by its port.
  // The last switch: a window another window covers completely counts as hidden and draws no frames,
  // so a check that waits for a frame hung whenever the user worked in front of the workbench.
  const child = spawn(electronExe, ['.', '--remote-debugging-port=' + CDP_PORT, '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--disable-features=CalculateNativeWinOcclusion'], { cwd: REPO, env, stdio: 'ignore', detached: true });
  let spawnError = null;
  child.on('error', (e) => { spawnError = e; });
  child.unref();
  let target = null;
  for (let i = 0; i < 100 && !target && !spawnError; i++) { target = await pageTarget(); if (!target) await sleep(300); }
  if (!target) { await stopAll(); throw new Error('the app never opened its debug port' + (spawnError ? ': ' + spawnError.message : '')); }
  const app = await connect(target.webSocketDebuggerUrl);
  try {
    await app.call('Runtime.enable');   // so that whatever the page throws during start is seen
    await app.call('Log.enable');
    await app.call('Page.bringToFront').catch(() => {});
    await waitHealthy(app, 30000);
    // The staged profile's mock connection has no key stored (the app refuses to send without
    // one, even for a keyless mock) and points at the e2e port. Give it this tool's mock and a
    // dummy key, then load the page again so the app picks the connection up - as the suite does.
    await app.ev(`window.api.saveConnections({ active: 'c_mock', list: [{ id: 'c_mock', name: 'Workbench Mock', baseUrl: 'http://127.0.0.1:${MOCK_PORT}/v1', models: [{ id: 'mock-1', label: 'Mock Streamer' }], activeModel: 'mock-1' }], keyUpdates: [{ connId: 'c_mock', key: 'workbench-dummy-key' }] })`);
    const origin = await app.ev('performance.timeOrigin');
    await app.call('Page.reload', { ignoreCache: true });
    await sleep(800);
    for (let i = 0; i < 80; i++) {
      let fresh = false;
      try { fresh = (await app.ev('performance.timeOrigin')) !== origin; } catch (e) { /* between two documents */ }
      if (fresh) break;
      await sleep(250);
    }
    await waitHealthy(app, 30000);
  } catch (e) { await app.close(); await stopAll(); throw e; }
  await app.close();
  const state = { appPid: child.pid, mockPid: mock.pid, startedAt: Date.now(), fingerprint: fingerprint() };
  fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 1));
  return state;
}
// The running workbench, started if need be and restarted when the app's code changed.
async function ensure() {
  let state = readState();
  if (state && !(await pageTarget())) { note('workbench: it was recorded as running, but it is gone'); state = null; }
  if (!state || fingerprint() !== state.fingerprint) {
    if (state) note('workbench: the app code changed since it started - restarting it');
    await stopAll();
    if (!(await allPortsFree())) throw new Error(portsBusy());
    state = await boot();
  }
  return state;
}
function connect(wsUrl) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    let seq = 0;
    const pending = new Map();
    const handle = {
      events: [],
      onEvent: null,
      call(method, params = {}) {
        return new Promise((ok, no) => {
          const id = ++seq;
          const timer = setTimeout(() => { pending.delete(id); no(new Error('the app stopped answering (' + method + ')')); }, 30000);
          pending.set(id, (m) => { clearTimeout(timer); if (m.error) no(new Error(method + ': ' + m.error.message)); else ok(m.result || {}); });   // callers get the answer's result
          ws.send(JSON.stringify({ id, method, params }));
        });
      },
      async ev(expression, awaitPromise = true) {
        // A Runtime.evaluate answer is { result: <remote object>, exceptionDetails? }; the value sits one level in.
        const r = await handle.call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise });
        const d = r.exceptionDetails;
        if (d) throw new Error('page error: ' + String(((d.exception || {}).description || (d.exception || {}).value) || d.text || 'unknown').trim());
        return r.result ? r.result.value : undefined;
      },
      close() {   // resolved once the connection is really gone, so nothing is left closing when the command ends
        return new Promise((resolve) => {
          if (ws.readyState === 3) { resolve(); return; }
          const timer = setTimeout(resolve, 1500);
          ws.addEventListener('close', () => { clearTimeout(timer); resolve(); }, { once: true });
          try { ws.close(); } catch (e) { clearTimeout(timer); resolve(); }
        });
      },
    };
    ws.addEventListener('message', (ev) => {
      const m = JSON.parse(ev.data);
      if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); return; }   // the whole envelope: an error answer has no result
      if (m.method) { handle.events.push(m); if (handle.onEvent) handle.onEvent(m); }
    });
    ws.addEventListener('open', () => resolve(handle));
    ws.addEventListener('error', () => reject(new Error('could not attach to the running app')));
  });
}
async function attach() {
  const target = await pageTarget();
  if (!target) throw new Error('the workbench app is not running');
  const app = await connect(target.webSocketDebuggerUrl);
  await app.call('Runtime.enable');
  await app.call('Log.enable');
  await app.call('Page.enable');
  await app.call('Emulation.setDeviceMetricsOverride', VIEWPORT);   // the same viewport on every attach, so layout never depends on the window
  return app;
}

// ---- what a scratch script receives ----
function makeBench(app, file) {
  const errors = [];        // page errors as they happen
  const claimed = new Set();   // the ones a check already reported
  let count = 0;
  const failed = [];
  app.onEvent = (m) => {
    const p = m.params || {};
    if (m.method === 'Runtime.exceptionThrown') { const d = p.exceptionDetails || {}; errors.push('exception: ' + String((d.exception && (d.exception.description || d.exception.value)) || d.text || '').split('\n')[0].slice(0, 300)); }
    else if (m.method === 'Runtime.consoleAPICalled' && p.type === 'error') errors.push('console.error: ' + (p.args || []).map((a) => (a && a.value != null) ? a.value : ((a && a.description) || '')).join(' ').slice(0, 300));
    else if (m.method === 'Log.entryAdded' && p.entry && p.entry.level === 'error') errors.push('log: ' + String(p.entry.text || '').slice(0, 300));
  };
  // The line of the scratch script a failure points at.
  function where(e) {
    if (!e || !e.stack) return null;
    const want = pathToFileURL(file).href;
    for (const line of String(e.stack).split('\n')) {
      const m = /(file:\/\/\S+?):(\d+):(\d+)/.exec(line);
      if (!m || m[1].split('?')[0] !== want) continue;
      const no = Number(m[2]);
      return { no, text: (fs.readFileSync(file, 'utf8').split(/\r?\n/)[no - 1] || '').trim() };
    }
    return null;
  }
  class Mismatch extends Error {}
  function is(actual, expected, noteText) {
    if (isDeepStrictEqual(actual, expected)) return true;
    const diff = firstDiff(expected, actual, 'value') || { path: 'value', exp: expected, act: actual };
    const err = new Mismatch(noteText || 'the value is not what was expected');
    err.diff = diff; err.exp = expected; err.act = actual;
    throw err;
  }
  function truthy(value, noteText) { if (!value) throw new Error((noteText || 'expected a value that is not empty') + ' - got ' + show(value)); }
  function describe(e, lead) {
    if (lead) note('  ' + lead);
    const at = where(e);
    if (e && e.diff) {
      note('    ' + e.message + ' - first difference at ' + e.diff.path);
      if (typeof e.diff.exp === 'string' && typeof e.diff.act === 'string') {
        const w = around(e.diff.exp, e.diff.act);
        note('      expected: ' + JSON.stringify(w.exp) + '  (' + e.diff.exp.length + ' chars)');
        note('      actual:   ' + JSON.stringify(w.act) + '  (' + e.diff.act.length + ' chars)');
      } else {
        note('      expected: ' + show(e.diff.exp));
        note('      actual:   ' + show(e.diff.act));
      }
      const wholeExp = show(e.exp), wholeAct = show(e.act);
      if (wholeExp.length <= 2000 && wholeAct.length <= 2000) { note('    whole expected value: ' + wholeExp); note('    whole actual value:   ' + wholeAct); }
      else note('    the whole values are long (' + wholeExp.length + ' and ' + wholeAct.length + ' chars): ask for the part you need - node tests/bench.mjs eval "<expression>"');
    } else {
      String((e && e.stack) || e).split('\n').slice(0, 5).forEach((l, i) => note((i === 0 ? '    ' : '        ') + l));
    }
    if (at) note('    at line ' + at.no + ' of ' + path.basename(file) + ': ' + at.text);
  }
  async function shot(name) {
    fs.mkdirSync(SHOTS, { recursive: true });
    const r = await app.call('Page.captureScreenshot', { format: 'png' });
    const out = path.join(SHOTS, Date.now() + '-' + slug(name) + '.png');
    fs.writeFileSync(out, Buffer.from(r.data || '', 'base64'));
    return out;
  }
  async function t(name, fn) {
    const from = errors.length;
    const started = Date.now();
    count++;
    try { await fn(); console.log('  ok   ' + name + '  (' + (Date.now() - started) + ' ms)'); }
    catch (e) {
      failed.push(name);
      note('  FAIL ' + name + '  (' + (Date.now() - started) + ' ms)');
      describe(e);
      const mine = errors.slice(from);
      for (let i = from; i < errors.length; i++) claimed.add(i);
      if (mine.length) { note('    page errors during this check (' + mine.length + '):'); mine.slice(0, 8).forEach((x) => note('      ' + x)); }
      try { note('    screenshot: ' + (await shot('fail-' + count + '-' + name))); } catch (e2) { /* the app may have gone */ }
      note('    the app is still running: node tests/bench.mjs eval "<expression>"');
    }
  }
  // One send through the mock, waited to the end of the reply. A send that is refused or
  // fails is thrown (with the app's own reason), never returned as if it had worked.
  async function sendAndWait(text) {
    // The prompt box is cleared the moment a send is accepted, so that is the proof it was.
    const accepted = await app.ev(`(function () { document.getElementById('input').value = ${JSON.stringify(String(text))}; document.getElementById('send').click(); return document.getElementById('input').value === ''; })()`);
    if (!accepted) throw new Error('the message was not sent: the prompt box kept it (the app is busy, or the message was empty)');
    // A quick reply can start and end between two looks, so the stop state is not required.
    for (let i = 0; i < 500; i++) { if (await app.ev(`!document.getElementById('send').classList.contains('stop')`)) break; await sleep(100); }
    let last = -1;
    for (let i = 0; i < 150; i++) {
      const n = await app.ev(`(function () { var b = document.querySelector('#messages .msg:last-child .body'); return b && !b.classList.contains('caret') ? b.textContent.length : -1; })()`);
      if (n >= 0 && n === last) break;
      last = n;
      await sleep(100);
    }
    await sleep(300);
    const end = await app.ev(`(function () { var s = document.getElementById('status'); var b = document.querySelector('#messages .msg:last-child .body'); return { failed: s.classList.contains('err'), why: s.title || s.textContent, messages: document.querySelectorAll('#messages .msg').length, replyChars: b ? b.textContent.length : 0 }; })()`);
    if (end.failed) throw new Error('the send failed: ' + end.why);
    return end;
  }
  // A fresh page in the same app: renderer state is cleared, the app is not restarted.
  async function reload() {
    const before = await app.ev('performance.timeOrigin');
    await app.call('Page.reload', { ignoreCache: true });
    await sleep(800);
    for (let i = 0; i < 80; i++) {
      let fresh = false;
      try { fresh = (await app.ev('performance.timeOrigin')) !== before && (await app.ev('!!(window.Constellation && Constellation.chat && document.getElementById("send"))')); } catch (e) { /* between two documents */ }
      if (fresh) break;
      await sleep(250);
    }
    await sleep(300);
  }
  return {
    b: {
      app: { ev: app.ev, call: app.call, events: app.events, cdpPort: CDP_PORT },
      sleep, assert, t, is, truthy, shot, sendAndWait, reload, errors,
      repo: REPO, profile: PROFILE, scratchDir: SCRATCH, shotsDir: SHOTS,
    },
    failed,
    report: (e) => describe(e, 'the script threw outside a check:'),
    summary(ms) {
      const rest = errors.map((x, i) => (claimed.has(i) ? null : x)).filter(Boolean);
      rest.slice(0, 8).forEach((x) => note('  page error outside a check: ' + x));
      const tail = ' (' + (ms / 1000).toFixed(1) + ' s; the app is still running)';
      return failed.length ? failed.length + ' of ' + count + ' checks failed' + tail : count + ' checks passed' + tail;
    },
  };
}

const HELP = [
  'Workbench: the real app, kept running, for checks that are still being written.',
  '',
  '  node tests/bench.mjs up                     boot the app and leave it running (--fresh restarts it)',
  '  node tests/bench.mjs run <script.mjs>...    run scratch scripts against it (seconds)',
  '  node tests/bench.mjs eval "<expression>"    ask the running app one question (or: eval -f file.js)',
  '  node tests/bench.mjs status                 running or not, and whether the app code changed',
  '  node tests/bench.mjs down',
  '',
  'A script is any .mjs file with a default export. It prints what it sees, and the expected',
  'values of the real check are copied from that print:',
  '',
  '  export default async function (b) {',
  "    const { app, t, is } = b;",
  "    const n = await app.ev(`document.querySelectorAll('#messages .msg').length`);",
  "    console.log('messages: ' + n);      // look first: this is what the real check will assert",
  "    await t('a short name', async () => { is(n, 0); });",
  '  }',
  '',
  'b offers: app.ev / app.call, sleep, t, is(actual, expected, note), truthy(value, note),',
  'assert, shot(name), sendAndWait(text), reload(), errors.',
  '',
  'A failed check prints the comparison and the line it failed on, saves a screenshot, and the',
  'app stays up. When the app code changes, the next command restarts the app.',
  '',
  'Ports are this tool\'s own (CDP ' + CDP_PORT + ', CLI ' + CLI_PORT + ', mock ' + MOCK_PORT + '); the profile is a',
  'throwaway one in the temp folder. Only processes started by this tool are ever stopped.',
].join('\n') + '\n';

async function main() {
  const [cmd, ...args] = process.argv.slice(2);
  if (!cmd || cmd === 'help' || cmd === '-h' || cmd === '--help') { process.stdout.write(HELP); return 0; }

  if (cmd === 'up') {
    let state = readState();
    if (state && !(await pageTarget())) { note('workbench: it was recorded as running, but it is gone'); state = null; }
    if (state && !args.includes('--fresh')) { note('workbench: already running (' + ago(state.startedAt) + ')'); return 0; }
    if (state) note('workbench: restarting');
    await stopAll();
    if (!(await allPortsFree())) throw new Error(portsBusy());
    const started = Date.now();
    state = await boot();
    note('workbench up: app on CDP ' + CDP_PORT + ' (CLI ' + CLI_PORT + '), mock on ' + MOCK_PORT + ', ready in ' + ((Date.now() - started) / 1000).toFixed(1) + ' s');
    note('  app code ' + state.fingerprint + ': it restarts by itself when main.js, preload.js or src/ changes');
    note('  scripts: ' + SCRATCH);
    note('  screenshots: ' + SHOTS);
    return 0;
  }
  if (cmd === 'status') {
    const state = readState();
    if (!state || !(await pageTarget())) { note('workbench: not running'); return 1; }
    const same = fingerprint() === state.fingerprint;
    note('workbench: running (' + ago(state.startedAt) + ', CDP ' + CDP_PORT + ', app code ' + (same ? 'unchanged' : 'CHANGED: the next run restarts it') + ')');
    return 0;
  }
  if (cmd === 'down') {
    const stopped = await stopAll();
    note('workbench down: ' + (stopped ? stopped + ' app process tree(s) stopped' : 'nothing was running'));
    return 0;
  }
  if (cmd === 'run') {
    if (!args.length) throw new Error('run needs at least one script file');
    const started = Date.now();
    await ensure();
    const app = await attach();
    try {
      for (const arg of args) {
        const file = path.resolve(arg);
        if (!fs.existsSync(file)) throw new Error('no script at ' + file);
        const made = makeBench(app, file);
        console.log('== ' + path.basename(file));
        let mod;
        try { mod = await import(pathToFileURL(file).href + '?t=' + Date.now()); }   // never a cached copy: scripts change between runs
        catch (e) {
          // A script that does not parse says where, with the caret, instead of a bare message.
          if (!(e instanceof SyntaxError)) throw e;
          const check = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
          throw new Error(path.basename(file) + ' does not parse:\n' + String((check && check.stderr) || '').split('\n').slice(0, 4).join('\n'));
        }
        if (typeof mod.default !== 'function') throw new Error(path.basename(file) + ' has no default export: write `export default async function (b) { ... }`');
        try { await mod.default(made.b); }
        catch (e) { made.failed.push('(the script threw)'); made.report(e); }
        console.log(made.summary(Date.now() - started));
        if (made.failed.length) return 1;
      }
    } finally { await app.close(); }
    return 0;
  }
  if (cmd === 'eval') {
    if (!args.length) throw new Error('eval needs an expression, or: eval -f file.js');
    const expression = args[0] === '-f' ? fs.readFileSync(path.resolve(args[1]), 'utf8') : args.join(' ');
    await ensure();
    const app = await attach();
    try { console.log(show(await app.ev(expression))); } finally { await app.close(); }
    return 0;
  }
  throw new Error('unknown command "' + cmd + '" - node tests/bench.mjs help');
}

// Runs as a command only when it is the script Node was asked for; importing it (the unit
// suite does, for its two pure functions) starts nothing.
const isEntryPoint = process.argv[1] && path.resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase();
if (isEntryPoint) {
  // The process ends by itself once its connections are closed; process.exit() can trip a
  // libuv assertion on Windows while a connection is still closing.
  main().then((code) => { process.exitCode = code || 0; }, (e) => { note('workbench: ' + ((e && e.message) || e)); process.exitCode = 1; });
}
