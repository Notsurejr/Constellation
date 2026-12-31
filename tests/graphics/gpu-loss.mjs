// What does the app do when it loses its graphics process? Not part of the suite: it stops a
// process, so it is run by hand. A lab instance of the app is started (CDP port 9231, the lab's
// port for probes; a throwaway profile; a big window). The graphics process of THAT instance and
// no other is stopped, and the page is watched: which graphics it then has, how long a frame
// takes, and what the app itself has recorded. The installed app is never touched: its process
// is not named electron.exe, and only children of the instance started here are matched.
//
// Before the fix in main.js the engine gave up on the card at the third stop and a frame cost
// three times more for the rest of the run. With the fix the frame cost does not change.
//   node tests/graphics/gpu-loss.mjs [how many times to stop it, default 4]
import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { rmSync, mkdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const [TIMES = '4'] = process.argv.slice(2);
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const PORT = 9231;                       // the lab's port for probes (see lab/PROTOCOL.md); the CLI takes 7332
const PROFILE = path.join(tmpdir(), 'constellation-graphics-profile');
const PS = path.join(path.dirname(fileURLToPath(import.meta.url)), 'gpu-children.ps1');
const free = (port) => new Promise((ok) => { const s = createServer(); s.once('error', () => ok(false)); s.listen(port, '127.0.0.1', () => s.close(() => ok(true))); });
if (!(await free(PORT))) throw new Error('lab port 9231 is in use: nothing was started');

const electronExe = createRequire(path.join(REPO, 'package.json'))('electron');   // fetches the engine the first time
rmSync(PROFILE, { recursive: true, force: true });
mkdirSync(PROFILE, { recursive: true });
writeFileSync(path.join(PROFILE, 'window-state.json'), JSON.stringify({ width: 2560, height: 1400 }), 'utf8');   // the app opens at the size it last had
const child = spawn(electronExe, ['.', '--remote-debugging-port=' + PORT, '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--disable-features=CalculateNativeWinOcclusion'], {
  cwd: REPO, env: Object.assign({}, process.env, { CONSTELLATION_USER_DATA: PROFILE, CONSTELLATION_PORT: '7332', CONSTELLATION_NO_EXTERNAL: '1' }), stdio: 'ignore', detached: true,
});
const gpuPids = (kill) => {
  const r = spawnSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', PS, '-Parent', String(child.pid)].concat(kill ? ['-Kill'] : []), { encoding: 'utf8' });
  return (r.stdout || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
};
const stamp = () => new Date().toISOString().slice(11, 19);
let ws = null, seq = 0;
const pending = new Map();
const send = (method, params, ms) => new Promise((ok, no) => {
  const id = ++seq;
  const timer = setTimeout(() => { pending.delete(id); no(new Error(method + ' did not answer')); }, ms || 15000);
  pending.set(id, (m) => { clearTimeout(timer); ok(m); });
  ws.send(JSON.stringify({ id, method, params: params || {} }));
});
const ev = async (expr, ms) => {
  const m = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }, ms);   // awaitPromise must be explicit
  if (m.error) throw new Error(m.error.message);
  if (m.result.exceptionDetails) throw new Error('page error: ' + (m.result.exceptionDetails.exception && m.result.exceptionDetails.exception.description));
  return m.result.result.value;   // the value sits two levels down
};
const RENDERER = `(function () { try { var c = document.createElement('canvas'); var gl = c.getContext('webgl2') || c.getContext('webgl'); if (!gl) return 'no webgl'; var e = gl.getExtension('WEBGL_debug_renderer_info'); var s = e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER); var lose = gl.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext(); return String(s).slice(0, 90); } catch (err) { return 'error ' + err.message; } })()`;
const STATUS = `(async function () { var g = await window.api.graphicsStatus(); return JSON.stringify({ crashLimitOff: g.crashLimitOff, compositing: g.compositing, deaths: g.deaths }); })()`;
const FRAMES = `new Promise(function (ok) { var d = [], prev = performance.now(), n = 0; function f(t) { d.push(t - prev); prev = t; if (++n < 120) { requestAnimationFrame(f); return; } d.shift(); d.sort(function (a, b) { return a - b; }); ok(Math.round(d[Math.floor(d.length / 2)] * 10) / 10); } requestAnimationFrame(f); })`;

try {
  let target = null;
  for (let i = 0; i < 240 && !target; i++) {
    try { const list = await (await fetch('http://127.0.0.1:' + PORT + '/json/list')).json(); target = list.find((t) => t.type === 'page') || null; } catch (e) { /* not up yet */ }
    if (!target) await sleep(250);
  }
  if (!target) throw new Error('the app never showed a page');
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((ok, no) => { ws.addEventListener('open', ok); ws.addEventListener('error', no); });
  ws.addEventListener('message', (evm) => { const m = JSON.parse(evm.data); const done = pending.get(m.id); if (done) { pending.delete(m.id); done(m); } });
  for (let i = 0; i < 120; i++) { if (await ev(`!!(window.Constellation && Constellation.chat)`).catch(() => false)) break; await sleep(250); }
  await sleep(2500);
  console.log(stamp() + ' start | graphics: ' + await ev(RENDERER) + ' | graphics processes: ' + gpuPids(false).length + ' | frame ' + await ev(FRAMES, 30000) + ' ms | the app says: ' + await ev(STATUS, 10000));

  for (let k = 1; k <= Number(TIMES); k++) {
    const stopped = gpuPids(true);
    console.log(stamp() + ' stop ' + k + ': ' + (stopped.join(', ') || 'no graphics process to stop'));
    const t0 = Date.now();
    let seen = '';
    for (let s = 1; s <= 20; s++) {
      await sleep(1000);
      let line = 'no answer';
      try { line = await ev(RENDERER, 8000); } catch (e) { /* the page is busy or gone */ }
      const row = line + ' | processes ' + gpuPids(false).length;
      if (row !== seen) { console.log('   +' + Math.round((Date.now() - t0) / 1000) + 's ' + row); seen = row; }
    }
    console.log('   after ' + Math.round((Date.now() - t0) / 1000) + 's: frame ' + (await ev(FRAMES, 30000).catch((e) => 'no answer: ' + e.message)) + ' ms | the app says: ' + await ev(STATUS, 10000).catch((e) => 'no answer: ' + e.message));
  }
} catch (e) {
  console.log('ERROR ' + String((e && e.message) || e));
} finally {
  try { if (ws) ws.close(); } catch (e) { /* already closed */ }
  spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' });   // only the instance started here
  for (let i = 0; i < 60 && !(await free(PORT)); i++) await sleep(250);
  for (let i = 0; i < 8; i++) { try { rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) { await sleep(700); } }
}
