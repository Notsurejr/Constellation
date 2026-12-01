// Artifacts: pages the model writes inside a reply, shown as the page itself (or a compact
// card) and opened in a sealed preview. This module owns what the READER sees for them and
// what rides the wire for them. The sandbox itself lives in the main process
// (src/js/artifact-sandbox.js); the text rules (fence parsing, collapsing, the note) live in
// compose.js; the full preview lives in artifact-viewer.js.
//   - Off by default. With the master switch off nothing here runs: the model is never told,
//     and an artifact-html block stays an ordinary code pane.
//   - The model is told by a note that rides the newest user turn, never the system prompt.
//   - A page is drawn live only while it is on screen; every live page is a frame of its own.
//   - Nothing a page contains is ever parsed as markup in the app's own page.
var Constellation = window.Constellation || (window.Constellation = {});

Constellation.artifacts = (function () {
  const GLYPH = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="4.5" width="17" height="15" rx="2"/><path d="M3.5 9h17"/><path d="M7 6.8h.01M9.4 6.8h.01"/></svg>';
  const EXPAND_GLYPH = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7"/></svg>';
  const DOT = String.fromCharCode(183);
  const APPROX = String.fromCharCode(8776);
  const TIMES = String.fromCharCode(215);
  const UNMOUNT_DELAY = 15000;   // a page that scrolled far away keeps running this long, then sleeps

  const armed = new Map();       // ticked pages: key -> the page ({ title, code, m, ... }); they ride the next request only
  const live = new Map();        // key -> { a, view, want, pending }: the pages placed in the reply
  const timers = new Map();
  let oneShot = false;           // the one-shot switch, armed for the next send (never stored)
  let observer = null;
  let lastOptions = null;

  // ---- options ----
  function opts() { return (Constellation.chat && Constellation.chat.getOptions()) || {}; }
  function enabled() { return opts().artifactsEnabled === true; }
  function look() { return opts().artifactLook === 'card' ? 'card' : 'render'; }
  function noteOn() { return enabled() && (opts().artifactSwitch === 'oneshot' ? oneShot : opts().artifacts === true); }

  // ---- small helpers ----
  function $(id) { return document.getElementById(id); }
  function el(tag, cls, html) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html != null) e.innerHTML = html;   // only for this module's own constant markup, never for a page's text
    return e;
  }
  function pack(key, title, code, lines) {
    const tokens = Math.ceil(code.length / 4);
    return { key, title, code, lines, m: { tokens, label: tokens >= 1000 ? (tokens / 1000).toFixed(1) + 'k' : String(tokens) } };
  }
  // The page a clicked element belongs to, read back from the reply's STORED text, never from
  // the rendered page. key = "<conversation index of the reply>:<ordinal of the page in it>".
  function artifactOf(node) {
    const slot = node.closest('.artifact-slot');
    if (!slot) return null;
    const key = slot.dataset.key || '';
    const msgEl = slot.closest('.msg');
    const ordinal = parseInt(key.slice(key.indexOf(':') + 1), 10) || 0;
    const raw = msgEl && typeof msgEl.__raw === 'string' ? msgEl.__raw : '';
    const f = Constellation.compose.artifactFences(raw).filter((x) => x.complete)[ordinal];
    return pack(key, f && f.title ? f.title : (slot.dataset.title || 'Untitled'), f ? f.code : '', f ? f.lines : 0);
  }
  // Every page in this chat that carries the same title, in story order.
  function versionsOf(a) {
    const out = [];
    const msgs = (Constellation.chat && Constellation.chat.recentMessages) ? Constellation.chat.recentMessages(1000000) : [];
    msgs.forEach((m, i) => {
      if (m.role !== 'assistant') return;
      Constellation.compose.artifactFences(m.content).forEach((f, n) => {
        if (f.complete && (f.title || 'Untitled') === a.title) out.push(pack((i + 1) + ':' + n, a.title, f.code, f.lines));
      });
    });
    return out.length ? out : [a];
  }

  // ---- the slot that replaces a page's code block in the reply ----
  function slotFor(bodyEl, ordinal) {
    prune();
    const msgEl = bodyEl.closest('.msg');
    const raw = msgEl && typeof msgEl.__raw === 'string' ? msgEl.__raw : '';
    const f = Constellation.compose.artifactFences(raw).filter((x) => x.complete)[ordinal] || null;
    const idx = (Constellation.sculpt && Constellation.sculpt.convIndexForEl && msgEl) ? Constellation.sculpt.convIndexForEl(msgEl) : -1;
    const key = idx + ':' + ordinal;
    const a = pack(key, f && f.title ? f.title : 'Untitled', f ? f.code : '', f ? f.lines : 0);
    const slot = el('div', 'artifact-slot');
    slot.dataset.key = key;
    slot.dataset.title = a.title;
    if (look() === 'card') {
      slot.appendChild(card(a));
    } else {
      slot.appendChild(livePage(a));
      slot.appendChild(includeRow(a, true));
    }
    return slot;
  }
  function metaText(a) {
    return 'HTML ' + DOT + ' ' + a.lines + ' lines ' + DOT + ' kept in this chat';
  }
  function card(a) {
    const c = el('div', 'artifact-card');
    c.dataset.key = a.key;
    const row = el('div', 'artifact-row');
    row.appendChild(el('span', 'artifact-glyph', GLYPH));
    const main = el('div', 'artifact-main');
    main.appendChild(el('div', 'artifact-title')).textContent = a.title;
    main.appendChild(el('div', 'artifact-meta')).textContent = metaText(a);
    row.appendChild(main);
    const btns = el('div', 'artifact-btns');
    const open = el('button', 'artifact-btn primary'); open.type = 'button'; open.textContent = 'Open'; open.dataset.tab = 'preview';
    const code = el('button', 'artifact-btn'); code.type = 'button'; code.textContent = 'Code'; code.dataset.tab = 'code';
    btns.appendChild(open); btns.appendChild(code);
    row.appendChild(btns);
    c.appendChild(row);
    c.appendChild(includeRow(a, false));
    return c;
  }
  function includeRow(a, standalone) {
    const lab = el('label', 'artifact-include' + (standalone ? ' standalone' : ''));
    lab.dataset.key = a.key;
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.checked = armed.has(a.key);
    lab.appendChild(box);
    lab.appendChild(el('span')).textContent = 'Include code in my next message';
    lab.appendChild(el('em', 'artifact-tokens')).textContent = APPROX + ' ' + a.m.label + ' tokens';
    lab.classList.toggle('on', box.checked);
    lab.title = "Sends this page's code with your next message, so you can ask for changes. It is not sent again after that.";
    return lab;
  }
  function livePage(a) {
    if (live.has(a.key)) retire(live.get(a.key));   // the reply was drawn again: the old frame must not outlive it
    const wrap = el('div', 'artifact-render');
    wrap.dataset.key = a.key;
    wrap.tabIndex = 0;
    wrap.setAttribute('role', 'button');
    wrap.setAttribute('aria-label', 'Open the page ' + a.title);
    const cap = el('div', 'artifact-render-cap');
    cap.appendChild(el('span', 'artifact-glyph', GLYPH));
    cap.appendChild(el('b', 'artifact-title')).textContent = a.title;
    cap.appendChild(el('span', 'artifact-meta')).textContent = 'HTML ' + DOT + ' ' + a.lines + ' lines ' + DOT + ' click to open';
    wrap.appendChild(cap);
    const view = el('div', 'artifact-render-view');
    view.appendChild(el('div', 'artifact-render-fade'));
    const hint = el('span', 'artifact-render-hint', EXPAND_GLYPH);
    hint.appendChild(document.createTextNode('Open'));
    view.appendChild(hint);
    wrap.appendChild(view);
    const entry = { a, view, want: false, pending: false };
    live.set(a.key, entry);
    watch(entry);
    return wrap;
  }

  // ---- a page is drawn live only while it is on screen ----
  // The inline look is a window onto the top of the page, so the copy drawn inline carries no
  // scrollbar of its own. The full preview shows the page exactly as written.
  function inlineSource(code) {
    const hide = '<style>html,body{overflow:hidden!important}::-webkit-scrollbar{width:0!important;height:0!important;display:none!important}</style>';
    return code.indexOf('</body>') !== -1 ? code.replace('</body>', hide + '</body>') : code + hide;
  }
  function watch(entry) {
    if (typeof IntersectionObserver !== 'function') { mount(entry); return; }   // no observer: draw it and leave it
    if (!observer) {
      observer = new IntersectionObserver((list) => {
        list.forEach((en) => {
          const e = en.target.__entry;
          if (!e) return;
          if (en.isIntersecting) mount(e); else scheduleUnmount(e);
        });
      }, { root: $('messages'), rootMargin: '600px 0px' });
    }
    entry.view.__entry = entry;
    observer.observe(entry.view);
  }
  function frameFor(entry, r) {
    const f = document.createElement('iframe');
    f.setAttribute('sandbox', 'allow-scripts');   // scripts and nothing else: an opaque origin with no reach into the app
    f.setAttribute('referrerpolicy', 'no-referrer');
    f.tabIndex = -1;
    f.setAttribute('aria-hidden', 'true');
    f.title = entry.a.title;
    f.__id = r.id;
    f.src = r.url;
    return f;
  }
  function mount(entry) {
    entry.want = true;
    const t = timers.get(entry.a.key);
    if (t) { clearTimeout(t); timers.delete(entry.a.key); }
    if (entry.view.querySelector('iframe') || entry.pending) return;
    if (!entry.view.isConnected) return;
    entry.pending = true;
    window.api.artifactPut(inlineSource(entry.a.code)).then((r) => {
      entry.pending = false;
      if (!r || !r.ok) return;
      if (!entry.want || !entry.view.isConnected) { window.api.artifactRelease({ id: r.id }); return; }
      entry.view.insertBefore(frameFor(entry, r), entry.view.firstChild);
    }).catch(() => { entry.pending = false; });
  }
  function unmount(entry) {
    entry.want = false;
    const f = entry.view.querySelector('iframe');
    if (!f) return;
    f.remove();
    if (f.__id && window.api && window.api.artifactRelease) window.api.artifactRelease({ id: f.__id });
  }
  function scheduleUnmount(entry) {
    entry.want = false;
    if (timers.has(entry.a.key)) return;
    timers.set(entry.a.key, setTimeout(() => {
      timers.delete(entry.a.key);
      if (!entry.want) unmount(entry);
    }, UNMOUNT_DELAY));
  }
  function retire(entry) {
    const t = timers.get(entry.a.key);
    if (t) clearTimeout(t);
    timers.delete(entry.a.key);
    unmount(entry);
    if (observer) observer.unobserve(entry.view);
    live.delete(entry.a.key);
  }
  // Replies that were edited away or cut must not leave pages running off-screen.
  function prune() {
    Array.from(live.values()).forEach((entry) => { if (!entry.view.isConnected) retire(entry); });
  }
  function sleepAll() {
    Array.from(live.values()).forEach(retire);
    timers.clear();
  }

  // ---- "Include code in my next message" ----
  function syncBoxes() {
    document.querySelectorAll('.artifact-include input').forEach((box) => {
      const on = armed.has(box.parentElement.dataset.key);
      box.checked = on;
      box.parentElement.classList.toggle('on', on);
    });
  }
  function renderArmed() {
    const row = $('armRow');
    if (!row) return;
    row.replaceChildren();
    const items = Array.from(armed.values());
    row.hidden = items.length === 0;
    if (!items.length) return;
    row.appendChild(el('span', 'arm-lead')).textContent = 'Sent with your next message:';
    items.forEach((a) => {
      const chip = el('span', 'arm-chip');
      chip.appendChild(el('span')).textContent = a.title;
      chip.appendChild(el('em')).textContent = APPROX + ' ' + a.m.label + ' tokens';
      const x = el('button', 'arm-x', TIMES);
      x.type = 'button';
      x.title = 'Do not send this code';
      x.dataset.key = a.key;
      chip.appendChild(x);
      row.appendChild(chip);
    });
  }

  // ---- the switch in the top bar ----
  function renderSwitch() {
    const b = $('artifactBtn');
    if (!b) return;
    const o = opts();
    const on = enabled();
    const one = o.artifactSwitch === 'oneshot' && oneShot;
    const chatOn = o.artifactSwitch !== 'oneshot' && o.artifacts === true;
    b.hidden = !on;
    b.classList.toggle('on', on && chatOn);
    b.classList.toggle('armed', on && one);
    b.setAttribute('aria-pressed', String(on && (chatOn || one)));
    b.title = !on ? 'Artifacts are off (Settings, Generation tab).'
      : o.artifactSwitch === 'oneshot'
        ? (one ? 'Artifacts ride with your NEXT message only. Click to cancel.' : 'Tell the model about artifacts for your next message only. Click to arm.')
        : (chatOn ? 'Artifacts are on for this chat: the model may write a page when you ask. Click to turn off.' : 'Artifacts are off for this chat: the model is never told they exist. Click to turn on.');
  }
  function toggle() {
    if (!enabled()) return;
    if (opts().artifactSwitch === 'oneshot') { oneShot = !oneShot; renderSwitch(); return; }
    Constellation.chat.setOptions({ artifacts: opts().artifacts !== true });   // the per-chat switch lives with the chat (gen.artifacts)
    Constellation.chat.persist();
    renderSwitch();
  }
  // Called whenever the chat's options change (Constellation.chat.setOptions).
  function optionsChanged() {
    const now = { enabled: enabled(), look: look() };
    renderSwitch();
    if (lastOptions && (lastOptions.enabled !== now.enabled || lastOptions.look !== now.look)) {
      sleepAll();
      Constellation.chat.rerenderAllBodies();   // every page changes its look, or turns back into plain code
    }
    lastOptions = now;
  }

  // ---- the wire ----
  // The blocks for this send: the ticked pages first (lowest on the wire), then the note.
  function tailBlocks() { return Constellation.compose.artifactTailBlocks(Array.from(armed.values()), noteOn()); }
  // The request is built: what rode it is spent.
  function sent() {
    armed.clear();
    oneShot = false;
    syncBoxes();
    renderArmed();
    renderSwitch();
    prune();
  }

  // ---- hooks for the chat and stream modules ----
  // While the model is still writing a page: a quiet card with a live line count, never the code.
  function writingHTML(seg) {
    const title = seg.title ? Constellation.md.escape(seg.title) : 'Untitled page';
    return '<div class="artifact-writing"><div class="artifact-row"><span class="artifact-glyph">' + GLYPH + '</span><div class="artifact-main"><div class="artifact-title">' + title + '</div><div class="artifact-meta">Writing the page ' + DOT + ' ' + seg.lines + ' lines so far ' + DOT + ' it is drawn here the moment it is finished</div></div></div><div class="artifact-progress"></div></div>';
  }
  function open(a, srcEl, tab) {
    if (!a || !a.code) { if (window.Constellation.toast) window.Constellation.toast('This page has no code to show.'); return; }
    const fn = Constellation.artifacts.openDrawer;
    if (typeof fn === 'function') fn(a, srcEl, tab);
  }
  // "Open automatically": the last page a finished reply brought opens at once.
  function replyFinished(body) {
    prune();
    if (!enabled() || opts().artifactAutoOpen !== true || !body) return;
    const slots = body.querySelectorAll('.artifact-slot');
    if (slots.length) open(artifactOf(slots[slots.length - 1]), null, 'preview');
  }
  // A different chat (or a fresh one): nothing carries over.
  function sweep() {
    armed.clear();
    oneShot = false;
    sleepAll();
    syncBoxes();
    renderArmed();
    renderSwitch();
  }
  function onMessagesClick(e) {
    const btn = e.target.closest('.artifact-btn');
    if (btn) { open(artifactOf(btn), btn.closest('.artifact-card'), btn.dataset.tab); return; }
    const liveEl = e.target.closest('.artifact-render');
    if (liveEl) open(artifactOf(liveEl), liveEl, 'preview');
  }
  function init() {
    const b = $('artifactBtn');
    if (b) b.addEventListener('click', toggle);
    const row = $('armRow');
    if (row) row.addEventListener('click', (e) => {
      const x = e.target.closest('.arm-x');
      if (!x) return;
      armed.delete(x.dataset.key);
      syncBoxes();
      renderArmed();
    });
    const m = $('messages');
    if (m) {
      m.addEventListener('click', onMessagesClick);
      m.addEventListener('change', (e) => {
        const box = e.target.closest('.artifact-include input');
        if (!box) return;
        const a = artifactOf(box);
        if (!a) return;
        if (box.checked) armed.set(a.key, a); else armed.delete(a.key);
        box.parentElement.classList.toggle('on', box.checked);
        renderArmed();
      });
      m.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        const liveEl = e.target.closest('.artifact-render');
        if (!liveEl) return;
        e.preventDefault();
        open(artifactOf(liveEl), liveEl, 'preview');
      });
    }
    if (Constellation.artifactViewer) Constellation.artifactViewer.init();
    optionsChanged();
  }

  return { init, enabled, noteOn, look, writingHTML, slotFor, artifactOf, versionsOf, tailBlocks, sent, replyFinished, optionsChanged, sweep, openDrawer: null };
})();
