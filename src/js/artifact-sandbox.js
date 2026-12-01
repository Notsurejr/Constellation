// Artifact sandbox: the pieces that need no Electron, so the unit suite can load them.
//
// Model-written HTML never runs inside the app's own page. A preview is served from its own
// scheme, so the document carries ITS OWN policy instead of inheriting the app's: no network
// at all (no CDN, no localhost), no storage, no nested frames, no form posts - only inline
// scripts and styles and data:/blob: images. The frame that shows it is sandboxed with
// allow-scripts alone (an opaque origin: no reach into the app's DOM, no preload, no IPC).
//
// A srcdoc, blob: or data: frame cannot do this job: local-scheme documents inherit the app's
// CSP, whose script-src 'self' refuses every inline script (probe-verified 2026-11-30).
'use strict';

const crypto = require('crypto');

const SCHEME = 'artifact';

// connect-src is spelled out although default-src already covers it: the no-network rule is
// the point of this policy and should read at a glance. form-action and base-uri are NOT
// covered by default-src; without them a form post would still be a network request.
// No frame-ancestors here: it would refuse the app's own embedding of the preview.
const ARTIFACT_CSP = [
  "default-src 'none'",
  "script-src 'unsafe-inline'",   // the artifact's own code only: no external scripts, no eval
  "style-src 'unsafe-inline'",
  "img-src data: blob:",
  "connect-src 'none'",
  "form-action 'none'",
  "base-uri 'none'",
].join('; ');

// The one line the app page's own policy gains: frames may come from the artifact scheme and
// nothing else. The page's script rules stay exactly as strict as they are.
const PAGE_CSP_DIRECTIVE = 'frame-src artifact:';

// Size and count caps keep a pathological artifact, or a long session full of them, from
// growing the main process without bound. Previews are transient; the chat is the real home.
const MAX_CHARS = 600000;
const POOL_MAX = 40;

const pool = new Map();   // id -> { html, at }; insertion order is age (oldest first)

function idFromUrl(url) {
  const m = /^artifact:\/\/doc\/([a-f0-9]{32})$/.exec(String(url || ''));
  return m ? m[1] : null;
}

// The UI hands over model-written HTML and gets back the URL a sandboxed frame may load.
function put(payload) {
  const html = payload && typeof payload.html === 'string' ? payload.html : '';
  if (!html.trim()) return { ok: false, message: 'The artifact is empty.' };
  if (html.length > MAX_CHARS) {
    return { ok: false, message: 'This artifact is too large to preview (over ' + Math.round(MAX_CHARS / 1000) + 'k characters).' };
  }
  if (pool.size >= POOL_MAX) pool.delete(pool.keys().next().value);   // full: the oldest preview goes
  const id = crypto.randomBytes(16).toString('hex');
  pool.set(id, { html, at: Date.now() });
  return { ok: true, id, url: 'artifact://doc/' + id };
}

// A closed preview releases its document.
function release(payload) {
  pool.delete(payload && typeof payload.id === 'string' ? payload.id : '');
  return { ok: true };
}

// protocol.handle('artifact', ...): serve a pooled document under its own policy. Anything
// that is not an exact artifact URL is a 404 - the scheme serves nothing else.
function respond(request) {
  const id = idFromUrl(request && request.url);
  const doc = id ? pool.get(id) : null;
  if (!doc) return new Response('Not found', { status: 404 });
  return new Response(doc.html, {
    status: 200,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'content-security-policy': ARTIFACT_CSP,
      'cache-control': 'no-store',
    },
  });
}

// will-frame-navigate: a frame in the app window may load an artifact document or the app's
// own page, nothing else - a sandboxed artifact must not be able to leave by navigating
// itself somewhere on the network. (file: is exempt so the window's initial load is never
// blocked; the top frame is already covered by the will-navigate guard.)
function mayFrameNavigate(url) {
  const u = String(url || '');
  return /^file:/i.test(u) || idFromUrl(u) !== null;
}

// setWindowOpenHandler: the app's own page may hand an http(s) link to the user's browser (a
// Ctrl- or middle-clicked link in the prose). Electron 31's open handler cannot say WHICH frame
// asked, and a sandboxed artifact's window.open() does reach it: the sandbox stops the window,
// but only after the handler has run. So while an artifact frame is mounted in the window, no
// address leaves the app at all. (Known cost: a modified click on a prose link does nothing for
// as long as an artifact preview is open.)
function mayOpenExternal(url, frameUrls) {
  if (!/^https?:\/\//i.test(String(url || ''))) return false;
  return !(frameUrls || []).some((u) => /^artifact:\/\//.test(String(u || '')));
}

// The URLs of the window's direct child frames. An unreadable tree counts as "artifact present",
// so the hand-off fails closed.
function frameUrls(webContents) {
  try { return webContents.mainFrame.frames.map((f) => f.url); } catch (e) { return ['artifact:']; }
}

module.exports = {
  SCHEME, ARTIFACT_CSP, PAGE_CSP_DIRECTIVE, MAX_CHARS, POOL_MAX,
  put, release, respond, idFromUrl, mayFrameNavigate, mayOpenExternal, frameUrls,
  poolSize: () => pool.size,
};
