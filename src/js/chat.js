// Cosmic chat that streams GLM replies, steered by the roleplay prompt + project instructions.
// Smoothly buffers streamed text, shows the model's "thinking" in a collapsible block,
// renders markdown in finished messages, supports editing your messages (and resending)
// and regenerating GLM's replies, and lets you attach markdown/text files as extra context.
var Constellation = window.Constellation || (window.Constellation = {});

Constellation.chat = (function () {
  const messagesEl = document.getElementById('messages');
  const inputEl = document.getElementById('input');
  const sendBtn = document.getElementById('send');
  const statusEl = document.getElementById('status');
  const jumpBtn = document.getElementById('jumpBottom');
  const ctxMeter = document.getElementById('ctxMeter');
  const topModel = document.getElementById('topModel');
  const topThinking = document.getElementById('topThinking');
  const compose = Constellation.compose;   // src/js/compose.js — pure request assembly (system, macros, fence, lore, trim)
  const sculpt = Constellation.sculpt;   // src/js/sculpt.js — per-message editing: edit/sculpt/think-edit/variants/fork
  const stream = Constellation.stream;     // src/js/stream.js — send→wire→reveal pipeline     // src/js/sculpt.js — per-message editing: edit/sculpt/think-edit/variants/fork

  let roleplayPrompt = '';
  let projectInstructions = '';
  let conversation = [];   // { role, content, files? } — conversation[0] is always the system message
  let busy = false;
  let currentCharacter = null;   // cast chats carry their card; macros fire ONLY in these chats
  let currentRequest = null;   // active stream id, so the Stop button can cancel it
  let sessionGen = 0;          // bumped on every session switch/reset — superseded streams check it
  let lastRequest = null;      // the exact payload of the most recent send (for the ◐ inspector)
  let activePrefill = '';      // reasoning seed for THIS send only ("lead its thinking" drawer)
  let contextExact = null;     // exact token count from the GLM tokenizer (null = estimate shown)
  let bulkScroll = false;      // suppress per-message auto-scroll while bulk-rendering a chat
  let usage = { tokens: 0, requests: 0 };   // cumulative estimated tokens for the current chat
  let lastUsageCache = null;   // the provider's accounting for the LAST send (cached_tokens et al.) — the ◐ meter reads it
  let pendingFiles = [];   // [{ name, size, text }] queued attachments for the next send
  let opts = { model: 'glm-5.2', provider: '', chronicleModel: '', chronicleProvider: '', temperature: 0.8, topP: 0.95, maxTokens: 0, thinking: false, reasoningEffort: 'max', streamCps: 0, contextWindow: 0, teachEdits: false, preservedThinking: true, immersion: false, sendAttachments: true, cacheSafeLore: false, enableMacros: false, paneTeach: true, loreBudget: 8000 };
  let activeLore = [];   // lorebooks enabled for the current chat (each { entries, semantic }); sessions applies this
  let phraseBanRules = [];   // [{ re, replace }] tidied out of GLM's replies AFTER generation (the model never sees these)
  let systemFiles = [];   // [{name,text}] .md/.txt attached to this chat's system instructions (inlined into the system prompt)
  let projectFiles = [];  // [{name,text}] attached to this chat's project instructions

  function setStatus(text, cls, detail) {
    statusEl.textContent = text;
    statusEl.className = 'status' + (cls ? ' ' + cls : '');
    statusEl.classList.toggle('breathe', /^connected\b/.test(String(text)));   // gentle idle pulse
    // Errors stay visible after the toast fades: hover the pill to re-read what happened.
    statusEl.title = (cls === 'err' && detail) ? detail : '';
  }

  // Only auto-follow the stream when the reader is already near the bottom; if they've
  // scrolled up to read, leave their place alone and show a "jump to latest" button.
  function atBottom() {
    return messagesEl.scrollHeight - messagesEl.scrollTop - messagesEl.clientHeight < 120;
  }
  function scrollToBottom() { messagesEl.scrollTop = messagesEl.scrollHeight; }
  // Follow-the-stream with a hands-off guard. The 120px window must survive BOTH the native
  // ~21px keystroke nudge AND the ~100px of reveal between renders — so distance alone can't
  // tell "content grew under a stationary reader" (follow) from "reader scrolled up" (hands
  // off, immediately and permanently until they return to the bottom). The reader's own
  // scrollTop moving DOWN is the tell: growth leaves scrollTop untouched.
  let followTop = 0;
  function maybeScroll() {
    const dist = messagesEl.scrollHeight - messagesEl.scrollTop - messagesEl.clientHeight;
    if (dist < 28) { scrollToBottom(); followTop = messagesEl.scrollTop; return; }   // truly at the bottom — follow
    if (messagesEl.scrollTop < followTop - 8) return;   // the reader pulled away mid-stream — hands off
    if (dist < 120) { scrollToBottom(); followTop = messagesEl.scrollTop; }
  }
  function updateJumpBtn() { if (jumpBtn) jumpBtn.hidden = atBottom(); }

  // Follow the stream by EXACT height delta — the streaming render's only scroll writer.
  // maybeScroll() re-pins with an absolute scrollToBottom, which fights the browser's clamp
  // whenever a partial-markdown re-parse makes the height dip (captured as a constant ~79px
  // scrollTop ping-pong in the diag reports). Tracking the delta — dips included — keeps the
  // bottom edge pinned with ONE write per render and nothing to fight. Readers outside the
  // follow window are untouched.
  function followStreamDelta(oldH, oldTop) {
    if (oldH - oldTop - messagesEl.clientHeight > 120) return;   // wasn't following before the swap
    messagesEl.scrollTop = oldTop + (messagesEl.scrollHeight - oldH);
  }

  // (lastUserIndex now lives in Constellation.compose — one shared rule for composer + meter.)

  // --- Scroll preservation across a reply's finish ---
  // Finishing mutates layout (final markdown re-render, code-block toolbars, the thinking fold),
  // which yanks the viewport. captureScrollAnchor() records the tightest block straddling the
  // viewport's top edge; restoreScrollAnchor() puts it back where it was. Survives the streaming
  // body's innerHTML replacement via a text-match fallback — normalized, because the settled
  // final parse drops markup characters the streaming parse showed (a partial `*bold` keeps its
  // asterisks; the closed one doesn't). The fallback looks inside the block's own message and
  // takes the match nearest to where the block was: a chat that repeats a block (a status box at
  // the top of every reply) has the same opening words further up, and the first match from the
  // top used to throw the page there.
  const ANCHOR_BLOCKS = '.role, .think-block, .think-body, .body p, .body li, .body pre, .body h1, .body h2, .body h3, .body h4, .msg-meta, .body';
  const anchorKey = (s) => s.replace(/[*_~`]/g, '').replace(/\s+/g, ' ').trim();
  function captureScrollAnchor(preferOutside) {
    const viewTop = messagesEl.getBoundingClientRect().top + 2;
    let best = null, bestStable = null;
    for (const b of messagesEl.querySelectorAll(ANCHOR_BLOCKS)) {
      const r = b.getBoundingClientRect();
      if (r.height === 0) continue;
      if (r.bottom < viewTop || r.top > viewTop) continue;   // must straddle the viewport's top edge
      const entry = { el: b, h: r.height, text: (b.textContent || '').trim().slice(0, 80), off: r.top - viewTop, home: b.closest('.msg') };
      if (!best || r.height < best.h) best = entry;
      if (preferOutside && preferOutside.contains(b)) continue;   // the streaming body's blocks die at the final re-parse — stable blocks win
      if (!bestStable || r.height < bestStable.h) bestStable = entry;
    }
    return bestStable || best;
  }
  function restoreScrollAnchor(a) {
    if (!a) return;
    const viewTop = messagesEl.getBoundingClientRect().top + 2;
    let target = (a.el && a.el.isConnected) ? a.el : null;
    if (!target) {
      const key = anchorKey(a.text || '');
      const scope = (a.home && a.home.isConnected) ? a.home : messagesEl;   // the message outlives the redraw of its reply
      let bestDist = Infinity;
      for (const b of scope.querySelectorAll(ANCHOR_BLOCKS)) {
        if (anchorKey((b.textContent || '').trim().slice(0, 80)) !== key) continue;
        const r = b.getBoundingClientRect();
        if (r.height <= 0) continue;
        const dist = Math.abs((r.top - viewTop) - a.off);
        if (dist < bestDist) { target = b; bestDist = dist; }
      }
    }
    if (target) messagesEl.scrollTop += (target.getBoundingClientRect().top - viewTop) - a.off;
  }

  // Reading-progress hairline down the right edge: how far through the chat you've scrolled.
  function updateReadProgress() {
    const rp = document.getElementById('readProgress');
    if (!rp) return;
    const max = messagesEl.scrollHeight - messagesEl.clientHeight;
    if (max <= 0) { rp.style.setProperty('--rp', '0%'); rp.style.opacity = '0'; return; }
    rp.style.setProperty('--rp', (messagesEl.scrollTop / max) * 100 + '%');
    rp.style.opacity = '';
  }

  // Word/char count for a message footer, from its visible text — plus, when known, the model
  // that generated the reply (stamped at generation time; pre-tracking replies show nothing).
  function updateMeta(metaEl, text, edited, model) {
    if (!metaEl) return;
    const t = String(text || '').trim();
    const words = t ? t.split(/\s+/).filter(Boolean).length : 0;
    metaEl.replaceChildren();
    metaEl.textContent = words + ' words · ' + t.length + ' chars';
    if (model) {
      const mt = document.createElement('span');
      mt.className = 'model-tag';
      mt.textContent = ' · ' + model;
      mt.title = 'Generated by ' + model + ' — click for this chat\u2019s model usage';
      metaEl.appendChild(mt);
    }
    if (edited) {
      const b = document.createElement('span');
      b.className = 'sculpted-tag';
      b.textContent = ' · ✎ sculpted';
      b.title = 'You edited this reply — the model\u2019s original is kept with the message';
      metaEl.appendChild(b);
    }
  }

  // Rough context-size estimate (chars/4 ≈ tokens) across the whole conversation.
  // Follows the send rules: excluded files never count, and when "send attachments" is off
  // only the newest user message's files do.
  function updateContextMeter() {
    if (!ctxMeter) return;
    const bhMeter = window.Constellation.blackhole && window.Constellation.blackhole.on() ? window.Constellation.blackhole.estimate() : 0;
    if (bhMeter) {   // the Black hole is on: the meter shows what it will send
      ctxMeter.hidden = false;
      ctxMeter.textContent = '\u25D0 \u2248' + (bhMeter >= 1000 ? (bhMeter / 1000).toFixed(1) + 'k' : String(bhMeter));
      ctxMeter.title = 'What the Black hole sends: the story as it was last sent, plus what is written in it';
      return;
    }
    const _diagT0 = performance.now();
    try {
    let lastUserIdx = -1;
    if (opts.sendAttachments === false) lastUserIdx = compose.lastUserIndex(conversation);
    let chars = 0;
    for (const m of conversation) {
      chars += (m.content || '').length;   // includes the system message (your instructions)
      if (m.files) {
        const i = conversation.indexOf(m);
        const suppressed = opts.sendAttachments === false && i !== lastUserIdx;
        if (!suppressed) for (const f of m.files) { if (!f.excluded) chars += (f.text || '').length; }
      }
      if (opts.thinking && m.reasoning) chars += (m.reasoning || '').length;   // preserved thinking
    }
    const total = Math.max(0, Math.round(chars / 4));
    const win = Number(opts.contextWindow) || 0;
    const trimming = win > 0 && total > win;
    const sent = trimming ? win : total;
    ctxMeter.hidden = false;
    ctxMeter.classList.remove('warm', 'hot');
    const warmAt = win > 0 ? Math.round(win * 0.5) : 30000;
    const hotAt = win > 0 ? Math.round(win * 0.9) : 100000;
    if (total >= hotAt) ctxMeter.classList.add('hot');
    else if (total >= warmAt) ctxMeter.classList.add('warm');
    const fmt = (t) => t >= 1000 ? (t / 1000).toFixed(1) + 'k' : String(t);
    // Provider cache accounting from the last send (OpenRouter: prompt_tokens_details.cached_tokens;
    // z.ai direct: prompt_cache_hit_tokens / prompt_cache_miss_tokens). Surfaced as a hover read.
    const cacheInfo = lastUsageCache && (
      (lastUsageCache.prompt_tokens_details && lastUsageCache.prompt_tokens_details.cached_tokens != null)
        ? { cached: lastUsageCache.prompt_tokens_details.cached_tokens, prompt: lastUsageCache.prompt_tokens }
        : (lastUsageCache.prompt_cache_hit_tokens != null)
          ? { cached: lastUsageCache.prompt_cache_hit_tokens, prompt: (lastUsageCache.prompt_cache_hit_tokens || 0) + (lastUsageCache.prompt_cache_miss_tokens || 0) }
          : null
    );
    const cacheNote = (cacheInfo && cacheInfo.prompt > 0)
      ? ' — last send: ' + Math.round((cacheInfo.cached / cacheInfo.prompt) * 100) + '% read from the provider cache'
      : '';
    if (contextExact != null) {
      ctxMeter.textContent = '◐ ' + contextExact.toLocaleString();
      ctxMeter.title = 'Exact context size (GLM tokenizer)' + cacheNote + ' — click to see exactly what was sent';
      return;
    }
    ctxMeter.textContent = trimming ? ('◐ ≈' + fmt(sent) + ' / ≈' + fmt(total)) : ('◐ ≈' + fmt(total));
    ctxMeter.title = (trimming ? ('Sending last ≈' + fmt(sent) + ' of ≈' + fmt(total) + ' tokens (context window on)') : ('Estimated conversation size (≈ until the tokenizer answers after a send)'))
                   + cacheNote + ' — click to see exactly what was sent';
    } finally {
      if (window.Constellation && window.Constellation.diag) window.Constellation.diag.span('context-meter', performance.now() - _diagT0);
    }
  }

  // Export this chat as Obsidian-readable Markdown. A small popover gathers the
  // options first — thinking blocks default from Settings, system prompt off by default.
  let exportPop = null;
  function closeExportPop() { if (exportPop) { exportPop.remove(); exportPop = null; } }
  async function exportChat() {
    const turns = conversation.filter((m) => m.role !== 'system');
    if (!turns.length) { if (window.Constellation && window.Constellation.toast) window.Constellation.toast('Nothing to export yet'); return; }
    if (exportPop) { closeExportPop(); return; }
    let mdThinking = true;
    try { const cfg = await window.api.loadConfig(); mdThinking = cfg.mdThinking !== false; } catch (e) { console.warn('[constellation]', e && e.message || e); }
    // the chat's REAL (renamable) title wins; the first prompt is only the fallback for a
    // never-named chat — same rule the bookmarks overlay now uses
    const sessTitle = (Constellation.sessions && Constellation.sessions.chatTitle && Constellation.sessions.chatTitle()) || '';
    const firstUser = turns.find((m) => m.role === 'user');
    const title = (sessTitle || (firstUser ? firstUser.content : '') || 'chat').replace(/\s+/g, ' ').trim().slice(0, 60) || 'chat';

    exportPop = document.createElement('div');
    exportPop.className = 'sigil-pop export-pop';
    const h = document.createElement('div'); h.className = 'export-pop-title'; h.textContent = 'Export as Markdown';
    exportPop.appendChild(h);

    const mkRow = (label, checked, hint) => {
      const row = document.createElement('label'); row.className = 'export-pop-row';
      const box = document.createElement('input'); box.type = 'checkbox'; box.checked = !!checked;
      const span = document.createElement('span');
      span.textContent = label;
      if (hint) { const em = document.createElement('em'); em.textContent = ' ' + hint; span.appendChild(em); }
      row.appendChild(box); row.appendChild(span);
      exportPop.appendChild(row);
      return box;
    };
    const thinkBox = mkRow('Thinking blocks', mdThinking, '— folded, click to open');
    const sysBox = mkRow('System prompt', false, '— folded at the top');

    const go = document.createElement('button'); go.className = 'btn'; go.type = 'button'; go.textContent = 'Export';
    exportPop.appendChild(go);
    document.body.appendChild(exportPop);
    const eb = document.getElementById('exportBtn');   // anchor under the ⤓ button
    if (eb) { const r = eb.getBoundingClientRect(); exportPop.style.left = Math.max(8, Math.min(window.innerWidth - 336, r.right - 320)) + 'px'; exportPop.style.top = (r.bottom + 8) + 'px'; }

    const dismiss = (ev) => { if (exportPop && !exportPop.contains(ev.target) && ev.target !== document.getElementById('exportBtn')) { closeExportPop(); document.removeEventListener('mousedown', dismiss); } };
    setTimeout(() => document.addEventListener('mousedown', dismiss), 0);

    go.addEventListener('click', async () => {
      const payload = {
        title: title,
        messages: turns.map((m) => ({ role: m.role, content: m.content || '', reasoning: m.reasoning || '', edited: !!m.edited, orig: m.orig || '', model: m.model || '' })),
        model: opts.model,
        includeThinking: thinkBox.checked,
        includeSystem: sysBox.checked,
        system: sysBox.checked && conversation[0] && conversation[0].role === 'system' ? conversation[0].content : '',
      };
      closeExportPop();
      try {
        const r = await window.api.exportChatMarkdown(payload);
        if (r && r.ok && window.Constellation && window.Constellation.toast) window.Constellation.toast('Exported "' + title + '"');
        else if (r && r.error && window.Constellation && window.Constellation.toast) window.Constellation.toast('Export failed: ' + r.error);
      } catch (e) { console.warn('[constellation]', e && e.message || e); }
    });
  }

  // ---- Model usage: which models wrote this chat, and how much of it ----
  // Every reply is stamped with its generating model (see stream.js onDone); clicking a
  // footer stamp opens this breakdown. Replies from before the stamp existed are counted
  // honestly as their own "earlier" row — never silently attributed to a model.
  let modelPop = null;
  function closeModelPop() { if (modelPop) { modelPop.remove(); modelPop = null; } }
  function showModelUsage(anchor) {
    closeModelPop();
    const replies = conversation.filter((m) => m.role === 'assistant');
    const counts = {}, chars = {}; let earlier = 0;
    for (const m of replies) {
      if (m.model) { counts[m.model] = (counts[m.model] || 0) + 1; chars[m.model] = (chars[m.model] || 0) + (m.content || '').length; }
      else earlier++;
    }
    const total = replies.length || 1;
    const rows = Object.keys(counts).sort((a, b) => counts[b] - counts[a]);

    modelPop = document.createElement('div');
    modelPop.className = 'sigil-pop model-pop';
    const h = document.createElement('div'); h.className = 'export-pop-title'; h.textContent = 'Models in this chat';
    modelPop.appendChild(h);
    if (!rows.length && !earlier) {
      const e = document.createElement('div'); e.className = 'preset-empty'; e.textContent = 'No replies yet.';
      modelPop.appendChild(e);
    }
    for (const name of rows) {
      const n = counts[name];
      const row = document.createElement('div'); row.className = 'model-row';
      const bar = document.createElement('div'); bar.className = 'model-bar-track';
      const fill = document.createElement('div'); fill.className = 'model-bar';
      fill.style.width = Math.round((n / total) * 100) + '%';
      bar.appendChild(fill);
      const lab = document.createElement('div'); lab.className = 'model-row-label';
      const nm = document.createElement('span'); nm.className = 'model-row-name'; nm.textContent = name;
      const st = document.createElement('span'); st.className = 'model-row-stat';
      st.textContent = n + (n === 1 ? ' reply' : ' replies') + ' · ' + Math.round((n / total) * 100) + '%';
      lab.appendChild(nm); lab.appendChild(st);
      row.appendChild(bar); row.appendChild(lab);
      modelPop.appendChild(row);
    }
    if (earlier) {
      const row = document.createElement('div'); row.className = 'model-row model-row-dim';
      row.textContent = earlier + (earlier === 1 ? ' reply' : ' replies') + ' from before model tracking';
      modelPop.appendChild(row);
    }
    document.body.appendChild(modelPop);
    const r = anchor.getBoundingClientRect();
    modelPop.style.left = Math.max(8, Math.min(window.innerWidth - 320, r.left)) + 'px';
    modelPop.style.top = Math.min(window.innerHeight - modelPop.offsetHeight - 8, r.bottom + 8) + 'px';
    const dismiss = (ev) => { if (modelPop && !modelPop.contains(ev.target) && !ev.target.closest('.model-tag')) { closeModelPop(); document.removeEventListener('mousedown', dismiss); } };
    setTimeout(() => document.addEventListener('mousedown', dismiss), 0);
  }

  // (filesBlock / immersionBlock / buildSystem now live in Constellation.compose —
  // buildSystem({ roleplayPrompt, systemFiles, projectFiles, immersion }).)

  // The project fence tag is PER-CHAT (your system instructions can reference it by name);
  // the lore fence tag is GLOBAL. Tags must be plain fence-safe words.
  const safeTag = (t, fallback) => /^[A-Za-z0-9_-]{1,40}$/.test(String(t || '').trim()) ? String(t).trim() : fallback;
  let projectFenceTag = 'project_instructions';
  // Card re-injection (cast chats): the compiled character/persona blocks re-enter the
  // stack at a chosen depth — the recall copy when the system-pile card "loses hold".
  let cardBlock = null, personaBlock = null, cardReinject = 0, cardReinjectAt = 0;

  function setPrompts({ roleplay, project, systemFiles: sFiles, projectFiles: pFiles, projectFenceTag: pTag, cardReinject: cRe, cardReinjectAt: cAt }) {
    if (roleplay !== undefined) roleplayPrompt = (roleplay || '').trim();
    if (project !== undefined) projectInstructions = (project || '').trim();
    if (sFiles !== undefined) systemFiles = Array.isArray(sFiles) ? sFiles : [];
    if (pFiles !== undefined) projectFiles = Array.isArray(pFiles) ? pFiles : [];
    if (pTag !== undefined) projectFenceTag = safeTag(pTag, 'project_instructions');
    if (cRe !== undefined) cardReinject = Math.max(0, Math.min(12, parseInt(cRe, 10) || 0));
    if (cAt !== undefined) cardReinjectAt = Math.max(0, Math.min(1000000, parseInt(cAt, 10) || 0));
    opts.projectFenceTag = projectFenceTag;
    opts.cardBlock = cardBlock; opts.personaBlock = personaBlock;
    opts.cardReinject = cardReinject; opts.cardReinjectAt = cardReinjectAt;
    const sys = compose.buildSystem({ roleplayPrompt: roleplayPrompt, systemFiles: systemFiles, projectFiles: projectFiles, immersion: opts.immersion, paneTeach: opts.paneTeach });
    if (conversation[0] && conversation[0].role === 'system') conversation[0].content = sys;
    else conversation.unshift({ role: 'system', content: sys });
    updateContextMeter();
  }

  // The Thinking control in the top bar holds the chat's own level, the same one Settings holds.
  // Off is no thinking; anything else is the effort. A level it has no option for is shown as
  // itself, so the control never says something other than what will be sent.
  function syncThinking() {
    if (!topThinking) return;
    const bh = window.Constellation.blackhole;
    const v = bh && bh.on() ? bh.levelValue() : (opts.thinking ? (opts.reasoningEffort || 'max') : 'off');
    if (!Array.from(topThinking.options).some((o) => o.value === v)) {
      const o = document.createElement('option'); o.value = v; o.textContent = v; topThinking.appendChild(o);
    }
    topThinking.value = v;
  }
  function setOptions(patch) {
    if (patch) Object.assign(opts, patch);
    if (topModel && opts.model) {
      if (!Array.from(topModel.options).some((o) => o.value === opts.model)) {
        const o = document.createElement('option'); o.value = opts.model; o.textContent = opts.model;
        topModel.appendChild(o);   // custom model ids (OpenRouter etc.) stay selectable in the top bar
      }
      topModel.value = opts.model;   // keep the top-bar switcher in sync
    }
    syncThinking();
    updateRouteChip();
    if (window.Constellation && window.Constellation.artifacts) window.Constellation.artifacts.optionsChanged();
  }

  // ---- The route chip: how THIS chat's sends travel (connection +, on OpenRouter, provider) ----
  let routeInfo = null;          // last connections:route answer for the current model
  let routePopover = null;
  function effectiveRoute() {
    if (!routeInfo) return '';
    if (routeInfo.isOpenRouter) {
      if (opts.provider === 'auto') return 'auto';
      return opts.provider || routeInfo.modelPin || 'auto';
    }
    return routeInfo.connectionName;
  }
  async function updateRouteChip() {
    const chip = document.getElementById('routeChip');
    if (!chip) return;
    const model = opts.model;
    try { routeInfo = await window.api.modelRoute(model); } catch (e) { return; }
    if (model !== opts.model) return;   // model changed while asking — a later call owns the chip
    if (!routeInfo || !routeInfo.connectionName) { chip.hidden = true; return; }
    chip.hidden = false;
    chip.textContent = routeInfo.isOpenRouter ? ('via OR · ' + effectiveRoute()) : ('via ' + routeInfo.connectionName);
    chip.title = routeInfo.isOpenRouter
      ? 'Route: ' + (effectiveRoute() === 'auto' ? 'auto (OpenRouter load-balances)' : effectiveRoute() + ' (no fallbacks)') + ' — click to change'
      : 'Routed by your "' + routeInfo.connectionName + '" connection';
  }
  function closeRoutePopover() { if (routePopover) { routePopover.remove(); routePopover = null; } }
  async function toggleRoutePopover() {
    if (routePopover) { closeRoutePopover(); return; }
    const chip = document.getElementById('routeChip');
    if (!chip || !routeInfo) return;
    const pop = document.createElement('div');
    pop.className = 'route-pop';
    const head = document.createElement('div');
    head.className = 'route-pop-head';
    head.textContent = 'Route · ' + (opts.model || '');
    pop.appendChild(head);
    const mkRow = (label, sub, active, fn) => {
      const row = document.createElement('button');
      row.type = 'button';
      row.className = 'route-row' + (active ? ' active' : '');
      const l = document.createElement('span'); l.textContent = label; row.appendChild(l);
      if (sub) { const s = document.createElement('em'); s.textContent = sub; row.appendChild(s); }
      row.addEventListener('click', fn);
      pop.appendChild(row);
      return row;
    };
    if (!routeInfo.isOpenRouter) {
      const note = document.createElement('div');
      note.className = 'route-note';
      note.textContent = 'This model travels through your "' + routeInfo.connectionName + '" connection. Provider routing is an OpenRouter feature.';
      pop.appendChild(note);
    } else {
      mkRow('Auto', 'let OpenRouter route · fallbacks on', effectiveRoute() === 'auto', () => { setOptions({ provider: 'auto' }); persist(); closeRoutePopover(); });
      const listHost = document.createElement('div');
      listHost.className = 'route-list';
      const loading = document.createElement('div');
      loading.className = 'route-note';
      loading.textContent = 'providers…';
      listHost.appendChild(loading);
      pop.appendChild(listHost);
      const refreshBtn = document.createElement('button');
      refreshBtn.type = 'button';
      refreshBtn.className = 'route-refresh';
      refreshBtn.textContent = '↻ refresh';
      refreshBtn.title = 'Re-fetch the provider list for this model (manual — nothing refreshes on its own)';
      refreshBtn.addEventListener('click', () => fillList(true));
      pop.appendChild(refreshBtn);
      async function fillList(refresh) {
        const r = await window.api.openrouterEndpoints(opts.model, refresh);
        listHost.innerHTML = '';
        if (!r.ok && !r.endpoints.length) {
          const n = document.createElement('div');
          n.className = 'route-note';
          n.textContent = 'Provider list unavailable (offline or not an OpenRouter model). "Auto" still works.';
          listHost.appendChild(n);
          return;
        }
        for (const e of r.endpoints) {
          mkRow(e.tag, e.quantization, effectiveRoute() === e.tag, () => { setOptions({ provider: e.tag }); persist(); closeRoutePopover(); });
        }
      }
      fillList(false);   // cached copy instantly; refresh control re-fetches on demand
    }
    document.body.appendChild(pop);
    const r = chip.getBoundingClientRect();
    pop.style.top = Math.round(r.bottom + 6) + 'px';
    pop.style.left = Math.max(8, Math.min(window.innerWidth - 320, Math.round(r.left))) + 'px';
    routePopover = pop;
    setTimeout(() => {
      const off = (e) => { if (!pop.contains(e.target) && e.target !== chip) { closeRoutePopover(); document.removeEventListener('mousedown', off); } };
      document.addEventListener('mousedown', off);
    }, 0);
  }
  function setActiveLore(arr) { activeLore = Array.isArray(arr) ? arr.filter((lb) => lb && Array.isArray(lb.entries)) : []; updateContextMeter(); }

  // Phrase bans (engine in Constellation.engines.bans — shared with the CLI). The model never sees
  // this list; ticks are tidied out of replies after generation. Rules: `find = replace` (or `find =`).
  function setPhraseBans(text) { phraseBanRules = Constellation.engines.bans.parse(text); }
  function applyPhraseBans(text) { return Constellation.engines.bans.apply(text, phraseBanRules); }

  async function init() {
    try {
      const modes = await window.api.loadModes();
      roleplayPrompt = (modes.roleplay || '').trim();
    } catch (e) { console.warn('[constellation]', e && e.message || e); }
    try { projectInstructions = ((await window.api.loadProject()) || '').trim(); } catch (e) { console.warn('[constellation]', e && e.message || e); }

    conversation = [{ role: 'system', content: compose.buildSystem({ roleplayPrompt: roleplayPrompt, systemFiles: systemFiles, projectFiles: projectFiles, immersion: opts.immersion, paneTeach: opts.paneTeach }) }];

    let cfg = { hasKey: false, model: 'glm-5.2' };
    try { cfg = await window.api.loadConfig(); } catch (e) { console.warn('[constellation]', e && e.message || e); }
    opts.model = cfg.model || 'glm-5.2';
    updateRouteChip();   // chip reflects the boot-time model's route
    opts.temperature = cfg.temperature ?? opts.temperature;
    opts.topP = cfg.topP ?? opts.topP;
    opts.maxTokens = cfg.maxTokens ?? opts.maxTokens;
    opts.thinking = !!cfg.thinking;
    opts.reasoningEffort = cfg.reasoningEffort || 'max';
    opts.teachEdits = cfg.teachEdits === true;   // off unless explicitly on — edits stay private by default
    opts.preservedThinking = cfg.preservedThinking !== false;   // GLM Preserved Thinking — on by default
    opts.preservedThinkingDepth = Math.max(0, Math.min(99, parseInt(cfg.preservedThinkingDepth, 10) || 0));   // 0 = every prior turn echoes its reasoning; N = last N turns only
    opts.immersion = cfg.immersion === true;   // immersion grammar — off until asked for
    opts.paneTeach = cfg.paneTeach !== false;   // diegetic panes teaching — on by default (small block, every chat benefits)
    opts.enableMacros = cfg.enableMacros === true;   // prompt macros in regular chats — default off (paste-corruption guard; cast chats always have them)
    opts.artifactsEnabled = cfg.artifactsEnabled === true;   // Artifacts (Generation tab): off = the model is never told, pages stay plain code
    opts.artifactLook = cfg.artifactLook === 'card' ? 'card' : 'render';
    opts.artifactSwitch = cfg.artifactSwitch === 'oneshot' ? 'oneshot' : 'chat';
    opts.artifactAutoOpen = cfg.artifactAutoOpen === true;
    opts.artifacts = false;   // the per-chat switch (gen.artifacts): off in every chat until turned on
    opts.cacheSafeLore = cfg.cacheSafeLore === true;   // cache-friendly lore placement — default off (byte-identical system pile)
    opts.loreBudget = Math.max(2000, Math.min(65536, parseInt(cfg.loreBudget, 10) || 8000));   // total lore chars per send
    opts.sendAttachments = cfg.sendAttachments !== false;   // off = only the newest user message's files are sent
    opts.streamCps = cfg.streamCps ?? 0;
    opts.contextWindow = cfg.contextWindow ?? 0;
    opts.dialogueStyle = cfg.dialogueStyle || 'off';
    opts.speakerAccent = cfg.speakerAccent === true;
    opts.dialogueVividness = cfg.dialogueVividness || 'balanced';
    opts.grammarStyle = cfg.grammarStyle || 'literary';
    opts.redactStyle = cfg.redactStyle || 'bar';
    opts.cadenceMarks = cfg.cadenceMarks === true;
    opts.streamInk = cfg.streamInk === true;
    opts.projectDepth = Math.max(0, Math.min(12, parseInt(cfg.projectDepth, 10) || 0));   // global: which floor the project fence rides
    opts.loreTag = /^[A-Za-z0-9_-]{1,40}$/.test(String(cfg.loreTag || '').trim()) ? String(cfg.loreTag).trim() : 'lore';   // global lore fence word
    opts.projectFenceTag = 'project_instructions';   // per-chat; setPrompts/loadSession refine it
    setPhraseBans(cfg.phraseBans || '');
    loadDisplayFilters();   // display-only regex rules (config/display-filters.txt); fire-and-forget
    applyDialogue();        // dialogue voice + cadence: config to md.js, class on <body>
    if (cfg.hasKey) setStatus('connected', 'ok');   // model lives in the top-bar dropdown next to this pill
    else setStatus('add your API key in Settings', 'err');

    // The sculpt module (message editing/variants) owns no state — it reaches ours through
    // these hooks. Getters survive conversation reassignment on chat switches.
    sculpt.init({
      conv: () => conversation,
      busy: () => busy,
      persist: persist,
      meter: updateContextMeter,
      renderBodyHTML: renderBodyHTML,
      enhanceCodeBlocks: enhanceCodeBlocks,
      updateMeta: updateMeta,
      applyBookmarkGlyph: applyBookmarkGlyph,
      addLoreIndicator: addLoreIndicator,
      addMessage: addMessage,
      streamReply: (vt) => stream.streamReply(vt),
      fileChipEl: fileChipEl,
      toggleBookmark: toggleBookmark,
      continueReply: continueReply,
      filterBtn: filterBtn,
      toggleRawView: toggleRawView,
      macrosOn: () => !!opts.castMacros || !!opts.enableMacros,
      forkBundle: () => ({ system: roleplayPrompt, project: projectInstructions, gen: genSnapshot(), character: currentCharacter, projectFenceTag: projectFenceTag, cardBlock: cardBlock, personaBlock: personaBlock, cardReinject: cardReinject, cardReinjectAt: cardReinjectAt }),
      streamReply: (vt) => stream.streamReply(vt),
    });
    // The stream module owns the send→wire→reveal pipeline; everything it touches from
    // the chat closure arrives through these hooks (same pattern as sculpt).
    stream.init({
      busy: () => busy,
      setBusy: (v) => { busy = v; },
      getOpts: () => opts,
      sendBtn: () => sendBtn,
      statusText: () => statusEl.textContent,
      messagesEl: () => messagesEl,
      setStatus: setStatus,
      maybeScroll: maybeScroll,
      followStreamDelta: followStreamDelta,
      updateJumpBtn: updateJumpBtn,
      atBottom: atBottom,
      captureScrollAnchor: captureScrollAnchor,
      restoreScrollAnchor: restoreScrollAnchor,
      buildLoreContext: buildLoreContext,
      addLoreIndicator: addLoreIndicator,
      addMessage: addMessage,
      renderBodyHTML: renderBodyHTML,
      applyPhraseBans: applyPhraseBans,
      enhanceCodeBlocks: enhanceCodeBlocks,
      hasFilterEffect: hasFilterEffect,
      filterBtn: filterBtn,
      updateMeta: updateMeta,
      proseText: proseText,
      takePrefill: () => { const s = activePrefill; activePrefill = ''; return s; },
      setLastRequest: (lr) => { lastRequest = lr; },
      setLastUsage: (u) => { lastUsageCache = u; updateContextMeter(); },
      setCurrentRequest: (id) => { currentRequest = id; },
      sessionGen: () => sessionGen,   // origin guard — a superseded stream must never touch the new chat
      cancelStream: cancelStream,
      restoreSendBtn: restoreSendBtn,
      addUsageTokens: (n) => { usage.tokens += n; },
      addUsageRequest: () => { usage.requests++; },
      getConv: () => conversation,
      projectInstructions: () => projectInstructions,
      persistTurn: persist,
      updateContextMeter: updateContextMeter,
      setContextExact: (n) => { contextExact = n; },
      focusInput: () => inputEl.focus(),
      friendlyError: friendlyError,
    });

    // The Black hole draws into this same message list through these hooks.
    if (window.Constellation && window.Constellation.blackhole) window.Constellation.blackhole.init({
      busy: () => busy,
      addMessage: addMessage,
      messagesEl: () => messagesEl,
      atBottom: atBottom,
      scrollToBottom: scrollToBottom,
      updateJumpBtn: updateJumpBtn,
      renderBodyHTML: renderBodyHTML,
      applyPhraseBans: applyPhraseBans,
      enhanceCodeBlocks: enhanceCodeBlocks,
      updateMeta: updateMeta,
      proseText: proseText,
      getOpts: () => opts,
      pendingFiles: () => pendingFiles.length,
      grow: autoGrow,
      meter: updateContextMeter,
      syncThinking: syncThinking,
      stopButton: (on) => { sendBtn.classList.toggle('stop', on); sendBtn.textContent = on ? '\u25A0' : '\u27A4'; sendBtn.title = on ? 'Stop' : 'Send (Enter)'; },
    });

    bind();
  }

  function bind() {
    sendBtn.addEventListener('click', () => {
      if (busy) cancelStream();
      else if (window.Constellation && Constellation.blackhole && Constellation.blackhole.busy()) Constellation.blackhole.cancel();   // a Black hole reply is coming: the button stops it
      else send();
    });
    if (ctxMeter) {
      ctxMeter.addEventListener('click', viewLastRequest);
      ctxMeter.style.cursor = 'pointer';
    }
    messagesEl.addEventListener('click', (e) => { const r = e.target.closest('.g-redact'); if (r) r.classList.toggle('on'); });   // gated text: click to reveal/hide
    const cr = document.getElementById('closeRequest');
    if (cr) cr.addEventListener('click', closeRequestView);
    const crX = document.getElementById('requestClose');
    if (crX) crX.addEventListener('click', closeRequestView);   // header ×, same close
    const ro = document.getElementById('requestOverlay');
    if (ro) {
      ro.addEventListener('click', (e) => { if (e.target === ro) closeRequestView(); });
      document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeRequestView(); });
    }
    inputEl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); }
    });
    inputEl.addEventListener('input', autoGrow);
    // Persist the in-progress input as this chat's draft (debounced).
    let draftTimer = null;
    inputEl.addEventListener('input', () => {
      clearTimeout(draftTimer);
      draftTimer = setTimeout(() => {
        if (window.Constellation && window.Constellation.sessions && window.Constellation.sessions.saveDraft) {
          if (!(window.Constellation && window.Constellation.blackhole && window.Constellation.blackhole.on())) window.Constellation.sessions.saveDraft(inputEl.value);   // nothing typed in the Black hole becomes the story's draft
        }
      }, 400);
    });
    if (topModel) topModel.addEventListener('change', () => {
      const model = topModel.value;
      setOptions({ model, provider: '' });   // new model -> route resets to its connection's default
      setStatus('connected', 'ok');
      persist();   // model is per-chat -> save it with this chat
    });
    if (topThinking) topThinking.addEventListener('change', () => {
      const v = topThinking.value;
      // Off keeps the level, so switching back on returns to it
      if (window.Constellation && window.Constellation.blackhole && window.Constellation.blackhole.on()) window.Constellation.blackhole.setLevel(v);   // in the Black hole the control holds its own level
      else {
        setOptions(v === 'off' ? { thinking: false } : { thinking: true, reasoningEffort: v });
        persist();   // the level is per chat: save it with this chat
      }
    });
    const routeChip = document.getElementById('routeChip');
    if (routeChip) routeChip.addEventListener('click', toggleRoutePopover);
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeRoutePopover(); });
    autoGrow();
    watchComposerGrowth();   // composer resizing follows the reader without flicker
    // "Lead its thinking" drawer — a one-shot reasoning seed for the next send.
    const pfBtn = document.getElementById('prefillBtn');
    const pfRow = document.getElementById('prefillRow');
    const pfInput = document.getElementById('prefillInput');
    window.autoGrowPrefill = () => {
      if (!pfInput) return;
      pfInput.style.height = 'auto';
      pfInput.style.height = Math.min(120, pfInput.scrollHeight) + 'px';
    };
    if (pfBtn && pfRow) pfBtn.addEventListener('click', () => {
      pfRow.hidden = !pfRow.hidden;
      if (!pfRow.hidden && pfInput) { pfInput.focus(); autoGrowPrefill(); }
    });
    if (pfInput) {
      pfInput.addEventListener('input', window.autoGrowPrefill);
      pfInput.addEventListener('keydown', (e) => { if (e.key === 'Escape') { pfRow.hidden = true; inputEl.focus(); } });
    }
    messagesEl.addEventListener('click', (e) => sculpt.onMessageClick(e));
    messagesEl.addEventListener('scroll', () => { updateJumpBtn(); updateReadProgress(); if (window.Constellation && window.Constellation.colorfx) window.Constellation.colorfx.scan(messagesEl); }, { passive: true });
    window.addEventListener('resize', updateReadProgress);
    if (jumpBtn) jumpBtn.addEventListener('click', () => { scrollToBottom(); updateJumpBtn(); });

    const exportBtn = document.getElementById('exportBtn');
    if (exportBtn) exportBtn.addEventListener('click', exportChat);
    // model stamps in reply footers → the chat's model-usage breakdown (delegated: the
    // footer is rebuilt on every render tick, so per-stamp listeners would pile up)
    messagesEl.addEventListener('click', (e) => {
      const t = e.target.closest('.model-tag');
      if (t) { e.stopPropagation(); showModelUsage(t); }
    });

    // File attachments: paperclip button + drag-and-drop a file onto the chat.
    const fileInput = document.getElementById('fileInput');
    const attachBtn = document.getElementById('attachBtn');
    if (attachBtn && fileInput) {
      attachBtn.addEventListener('click', () => fileInput.click());
      fileInput.addEventListener('change', () => { handleFiles(fileInput.files); fileInput.value = ''; });
    }
    // Acceptance gate for REAL OS drags: during dragover the DataTransfer sits in protected
    // mode — files is an EMPTY list (readable only once the drop lands), but types always
    // carries 'Files'. A files.length check here silently rejects every real drag while
    // still passing synthetic test events (which bypass protected mode) — that mismatch is
    // exactly how the canvas drop zone stayed dead behind a passing e2e suite.
    const allowDrop = (e) => {
      if (e.dataTransfer && Array.prototype.some.call(e.dataTransfer.types || [], (t) => t === 'Files')) e.preventDefault();
    };
    // The prompt box stays STRICTLY attachments (exported chats are often attached to a
    // prompt for review); the chat area routes recognized exports / cards to the importer
    // or The Cast, and everything else lands as attachments too.
    const dropInput = (e) => {
      if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) {
        e.preventDefault();
        handleFiles(e.dataTransfer.files);
        // Attached-as-context is the right action here, but a recognized platform export
        // vanishing into the tray without a word reads as the routing being broken —
        // peek at the text (readable at drop) and say what ⤓ can do with it instead.
        const candidates = Array.from(e.dataTransfer.files).filter((f) => /\.(json|jsonl|md|txt)$/i.test(f.name || ''));
        (async () => {
          for (const f of candidates) {
            try {
              const text = await f.text();
              if (window.Constellation.sessions && window.Constellation.sessions.sniffFile && window.Constellation.sessions.sniffFile(f.name, text) === 'chat') {
                if (window.Constellation.toast) window.Constellation.toast('Recognized a chat export — attached as context (⤓ Import chat converts it)');
                break;
              }
            } catch (err) { /* unreadable file — stay silent */ }
          }
        })();
      }
    };
    const dropMessages = (e) => {
      if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) {
        e.preventDefault();
        if (window.Constellation.sessions && window.Constellation.sessions.routeDroppedFiles) {
          window.Constellation.sessions.routeDroppedFiles(Array.from(e.dataTransfer.files), 'chat');
          return;
        }
        handleFiles(e.dataTransfer.files);
      }
    };
    inputEl.addEventListener('dragover', allowDrop);
    inputEl.addEventListener('drop', dropInput);
    // The chat area duplicates allowDrop so it can also answer the drag visually: the
    // sidebar glows when a drag crosses it, and the canvas gave no sign it was receptive,
    // which reads as "drops land nowhere here".
    const messagesDragOver = (e) => {
      if (e.dataTransfer && Array.prototype.some.call(e.dataTransfer.types || [], (t) => t === 'Files')) {
        e.preventDefault();
        messagesEl.classList.add('drag-over');
      }
    };
    messagesEl.addEventListener('dragover', messagesDragOver);
    messagesEl.addEventListener('dragleave', (e) => { if (e.relatedTarget && messagesEl.contains(e.relatedTarget)) return; messagesEl.classList.remove('drag-over'); });
    messagesEl.addEventListener('drop', (e) => { messagesEl.classList.remove('drag-over'); dropMessages(e); });
  }

  function autoGrow() {
    // Giant pastes: the height is already at its cap, and forcing a reflow on a huge textarea is
    // what made the composer lag after repeated long pastes — skip the re-measure for big values.
    if (inputEl.value.length > 4000) { inputEl.style.height = '160px'; return; }
    inputEl.style.height = 'auto';
    inputEl.style.height = Math.min(160, inputEl.scrollHeight) + 'px';
  }
  // A growing composer shrinks the reading pane from below. Follow it with a ResizeObserver:
  // its callback runs AFTER layout but BEFORE paint, so the height change and the scroll
  // correction reach the screen in the same frame — no flicker, no deferred double-paint.
  // (Scrolling from inside autoGrow itself raced the layout: the assignment clamped against
  // the stale scroll range and landed short; a setTimeout correction then painted twice.)
  let composerPinned = true;   // was the reader at the bottom at their last scroll position?
  function watchComposerGrowth() {
    if (!inputEl) return;
    if (typeof ResizeObserver !== 'undefined') {
      new ResizeObserver(() => { if (composerPinned) scrollToBottom(); }).observe(inputEl);
    }
    messagesEl.addEventListener('scroll', () => { composerPinned = atBottom(); }, { passive: true });
    // Chromium quirk: typing into the composer while the chat is scrolled to EXACT max makes the
    // browser nudge the scroll container up ~one line, every keystroke. Correct it inside a rAF —
    // rAF runs before the next paint, so the nudge and the correction share one frame (a setTimeout
    // landed between paints and flickered). Occluded windows stall rAF, but nothing is visible then.
    inputEl.addEventListener('input', () => {
      if (composerPinned) requestAnimationFrame(() => { if (composerPinned) scrollToBottom(); });
    });
  }

  // ---- File attachments: text (.md/.txt) read as context, images read as base64 for vision ----
  function fileSizeLabel(f) {
    if (f.kind === 'image' || f.kind === 'audio') {
      const kb = (f.size || 0) / 1024;
      return kb >= 1024 ? (kb / 1024).toFixed(1) + 'MB' : Math.round(kb) + 'KB';
    }
    const n = (f.text || '').length;
    return n >= 1000 ? (Math.round(n / 100) / 10) + 'k chars' : n + ' chars';
  }

  // Builds a chip element. removable=true -> shows an × (pending in the composer). Images show a thumbnail.
  function fileChipEl(f, removable) {
    const chip = document.createElement('div');
    const isImg = f.kind === 'image' && f.dataUrl;
    const isAud = f.kind === 'audio' && f.dataUrl;
    const big = !isImg && f.text != null && f.text.length > 50000;
    chip.className = 'attach-chip' + (big ? ' large' : '') + (isImg ? ' image' : '') + (isAud ? ' audio' : '') + (f.excluded ? ' excluded' : '');
    if (f.excluded) chip.title = 'Hidden from context — not sent to the model (eye in ✎ Edit)';
    if (isImg) {
      const thumb = document.createElement('img');
      thumb.className = 'attach-thumb'; thumb.src = f.dataUrl; thumb.alt = f.name || ''; thumb.title = f.name || '';
      chip.appendChild(thumb);
    } else {
      const ico = document.createElement('span'); ico.className = 'attach-ico'; ico.textContent = isAud ? '♪' : '📄';
      if (isAud) ico.title = 'Audio — sent to audio-understanding models';
      chip.appendChild(ico);
    }
    const nm = document.createElement('span'); nm.className = 'attach-name'; nm.textContent = f.name;
    const sz = document.createElement('span'); sz.className = 'attach-size'; sz.textContent = fileSizeLabel(f);
    chip.appendChild(nm); chip.appendChild(sz);
    if (!removable) {
      // Sent-message chips carry a hover eye: hide/unhide from context in place — no edit mode,
      // no resend, the forward conversation is untouched. (Edit mode's larger eye overlays this.)
      const eye = document.createElement('button');
      eye.type = 'button'; eye.className = 'attach-eye-inline';
      const setTitle = () => { eye.title = f.excluded ? 'Hidden from context — click to send with future calls' : 'Sent with every call — click to hide from context (the conversation stays)'; };
      setTitle();
      eye.appendChild(sculpt.eyeSvg(!!f.excluded));   // eyeSvg lives in sculpt.js since the split
      eye.addEventListener('click', (ev) => {
        ev.stopPropagation();
        f.excluded = !f.excluded;
        persist();
        chip.classList.toggle('excluded', !!f.excluded);
        eye.replaceChildren(sculpt.eyeSvg(!!f.excluded));
        setTitle();
        updateContextMeter();
      });
      chip.appendChild(eye);
    }
    if (removable) {
      const x = document.createElement('button');
      x.className = 'attach-x'; x.type = 'button'; x.title = 'Remove'; x.textContent = '×';
      x.addEventListener('click', () => {
        pendingFiles = pendingFiles.filter((p) => p !== f);
        renderChips();
      });
      chip.appendChild(x);
    }
    return chip;
  }

  function renderChips() {
    const tray = document.getElementById('attachments');
    if (!tray) return;
    tray.replaceChildren();
    for (const f of pendingFiles) tray.appendChild(fileChipEl(f, true));
    tray.hidden = pendingFiles.length === 0;
  }

  function handleFiles(fileList) {
    const arr = Array.from(fileList || []);
    if (!arr.length) return;
    let remaining = arr.length;
    const done = () => { if (--remaining === 0) renderChips(); };
    for (const file of arr) {
      if (file.type.startsWith('image/')) {
        if (file.size > 8 * 1024 * 1024) { done(); continue; }   // skip images over 8MB (would bloat storage)
        const reader = new FileReader();
        reader.onload = () => { pendingFiles.push({ name: file.name, size: file.size, kind: 'image', dataUrl: String(reader.result || '') }); done(); };
        reader.onerror = done;
        reader.readAsDataURL(file);   // base64 data URL — sent to a vision model as image_url
      } else if (file.type.startsWith('audio/')) {
        // Audio for audio-understanding models (Gemini et al) — base64 like images, sent as
        // an input_audio content part. 15MB raw cap: base64 inflates ~33% and providers
        // reject inline requests past ~20MB.
        if (file.size > 15 * 1024 * 1024) {
          if (window.Constellation && window.Constellation.toast) window.Constellation.toast('Audio skipped — "' + file.name + '" is over 15MB. Trim or convert to a lower bitrate.', 9000);
          done(); continue;
        }
        const reader = new FileReader();
        reader.onload = () => { pendingFiles.push({ name: file.name, size: file.size, kind: 'audio', dataUrl: String(reader.result || '') }); done(); };
        reader.onerror = done;
        reader.readAsDataURL(file);
      } else {
        const reader = new FileReader();
        reader.onload = () => { pendingFiles.push({ name: file.name, size: file.size, kind: 'text', text: String(reader.result || '') }); done(); };
        reader.onerror = done;
        reader.readAsText(file);
      }
    }
  }

  // (composeUserContent + toApiMessages now live in Constellation.compose — pure request
  // assembly: attachments, preserved thinking, lore section, writer's hand, project
  // fence, send-time macros. Call: compose.toApiMessages(opts, projectInstructions,
  // loreCtx, list).)

  // Conversation with attached file contents inlined (what actually goes to GLM).
  // What actually goes to GLM. When thinking is on we ALSO return each prior assistant turn's
  // reasoning_content verbatim (GLM "Preserved Thinking") so the model keeps reasoning continuity
  // across turns instead of re-deriving everything from scratch each time. The reasoning we stored
  // is the exact, unedited concatenation of the model's own reasoning_content deltas.

  // ---- Display filters: display-only regex rules from config/display-filters.txt.
  // The PARSER lives in Constellation.engines (shared pure-parsers module, unit-tested);
  // chat keeps the loading + application + Settings wiring. DISPLAY-ONLY: applied to
  // rendered message bodies; the stored text, the model's context, and exports keep the
  // raw source.
  let displayFilters = null;   // null = not yet loaded; [] = loaded, no rules
  const parseDisplayFilters = (text) => Constellation.engines.displayFilters.parse(text);
  async function loadDisplayFilters() {
    try { displayFilters = parseDisplayFilters(await window.api.loadDisplayFilters()); }
    catch (e) { displayFilters = []; console.warn('[constellation]', e && e.message || e); }
  }
  function applyDisplayFilters(text) {
    if (!displayFilters || !displayFilters.length) return text;
    let out = text;
    for (const r of displayFilters) if (r.enabled && r.valid) out = out.replace(r.re, r.repl);
    return out;
  }
  // ---- Settings panel bridge: list rules, toggle one (persisted into the file itself),
  // reload + re-render live. Toggling rewrites the '# ' marker on that line — the file
  // stays the single source of truth and remains hand-editable in both directions.
  function displayFiltersRules() {
    return displayFilters ? displayFilters.map((r) => ({ src: r.src, enabled: r.enabled, valid: r.valid })) : [];
  }
  async function toggleDisplayFilter(index) {
    try {
      const text = await window.api.loadDisplayFilters();
      let ruleIdx = -1;
      const lines = String(text || '').split('\n').map((line) => {
        const l = line.trim();
        if (!l) return line;
        const disabled = l.startsWith('#');
        const body = disabled ? l.replace(/^#\s?/, '') : l;
        if (!body.startsWith('/')) return line;   // comments/strays don't count
        ruleIdx++;
        if (ruleIdx !== index) return line;
        return disabled ? line.replace(/^(\s*)#\s?/, '$1') : line.replace(/^(\s*)/, '$1# ');
      });
      await window.api.saveDisplayFilters(lines.join('\n'));
      await loadDisplayFilters();
      rerenderAllBodies();
    } catch (e) { console.warn('[constellation]', e && e.message || e); }
  }
  async function reloadDisplayFilters() {
    await loadDisplayFilters();
    rerenderAllBodies();
  }
  // One-click reveal: messages a rule actually touches get a 👁 Raw toggle in their action
  // bar — no Settings visit to see what's really written, one click to flip back.
  function hasFilterEffect(text) {
    return !!(displayFilters && displayFilters.length) && applyDisplayFilters(text) !== text;
  }
  function filterBtn(el) {
    if (!hasFilterEffect(String(el.__raw || ''))) return null;
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'msg-action'; b.dataset.action = 'rawview';
    b.textContent = el.__rawView ? '👁 Filtered' : '👁 Raw';
    b.title = 'Toggle the display filters for this message — the stored text never changes';
    return b;
  }
  function toggleRawView(el) {
    el.__rawView = !el.__rawView;
    const body = el.querySelector('.body');
    if (body && el.__raw != null) {
      body.innerHTML = el.__rawView ? Constellation.md.render(el.__raw) : renderBodyHTML(el.__raw);
      enhanceCodeBlocks(body);
      if (window.Constellation && window.Constellation.colorfx) window.Constellation.colorfx.tagColors(body);
    }
    const btn = el.querySelector('[data-action="rawview"]');
    if (btn) btn.textContent = el.__rawView ? '👁 Filtered' : '👁 Raw';
  }
  // The words of a reply's prose. What a page shows (a title, buttons, the page itself) is not prose.
  function proseText(el) {
    let t = el.textContent;
    el.querySelectorAll('.artifact-slot, .artifact-writing').forEach((s) => { t = t.split(s.textContent).join(''); });
    return t;
  }
  function renderBodyHTML(content, ropts) {
    const src = applyDisplayFilters(content);
    // While a page is still being written its fence never floods the reading column: the
    // stream shows a quiet "writing the page" card instead. The finished reply is rendered
    // again from the whole text, and enhanceCodeBlocks then builds the page itself.
    if (ropts && ropts.streaming && window.Constellation && window.Constellation.artifacts && Constellation.artifacts.enabled()) {
      const segs = compose.splitArtifactFences(src);
      if (segs.some((s) => s.type === 'artifact')) {
        return segs.map((s) => (s.type === 'text' ? Constellation.md.render(s.text, ropts) : Constellation.artifacts.writingHTML(s))).join('');
      }
    }
    return Constellation.md.render(src, ropts);
  }

  // ---- dialogue voice + cadence + stream ink (Appearance settings, all off by default) ----
  const DLG_CLASSES = ['dlg-chiaroscuro', 'dlg-glass', 'dlg-editorial', 'dlg-acoustic', 'dlg-dramatis', 'dlg-noir'];
  const GV_CLASSES = ['gv-subtle', 'gv-balanced', 'gv-vivid'];
  const GS_CLASSES = ['gs-literary', 'gs-stage', 'gs-kinetic', 'gs-ink'];
  const RS_CLASSES = ['rs-bar', 'rs-blur', 'rs-scramble'];
  function applyDialogue(patch) {
    if (patch) {
      if (patch.dialogueStyle !== undefined) opts.dialogueStyle = patch.dialogueStyle;
      if (patch.cadenceMarks !== undefined) opts.cadenceMarks = !!patch.cadenceMarks;
      if (patch.streamInk !== undefined) opts.streamInk = !!patch.streamInk;
      if (patch.speakerAccent !== undefined) opts.speakerAccent = !!patch.speakerAccent;
      if (patch.dialogueVividness !== undefined) opts.dialogueVividness = patch.dialogueVividness;
      if (patch.grammarStyle !== undefined) opts.grammarStyle = patch.grammarStyle;
      if (patch.redactStyle !== undefined) opts.redactStyle = patch.redactStyle;
    }
    const md = window.Constellation && window.Constellation.md;
    if (md && md.setDialogue) md.setDialogue({ style: opts.dialogueStyle || 'off', cadence: !!opts.cadenceMarks, speakers: !!opts.speakerAccent });
    document.body.classList.remove.apply(document.body.classList, DLG_CLASSES.concat(GV_CLASSES, GS_CLASSES, RS_CLASSES, ['cadence-on']));
    const st = opts.dialogueStyle || 'off';
    if (DLG_CLASSES.indexOf('dlg-' + st) !== -1) document.body.classList.add('dlg-' + st);
    if (opts.cadenceMarks) document.body.classList.add('cadence-on');
    const viv = opts.dialogueVividness || 'balanced';
    if (GV_CLASSES.indexOf('gv-' + viv) !== -1) document.body.classList.add('gv-' + viv);
    const gs = opts.grammarStyle || 'literary';
    if (GS_CLASSES.indexOf('gs-' + gs) !== -1) document.body.classList.add('gs-' + gs);
    const rs = opts.redactStyle || 'bar';
    if (RS_CLASSES.indexOf('rs-' + rs) !== -1) document.body.classList.add('rs-' + rs);
    rerenderAllBodies();
  }
  function rerenderAllBodies() {
    for (const el of messagesEl.querySelectorAll('.msg')) {
      const body = el.querySelector('.body');
      if (!body || el.__raw == null) continue;
      body.innerHTML = renderBodyHTML(el.__raw);
      enhanceCodeBlocks(body);
      if (window.Constellation && window.Constellation.colorfx) window.Constellation.colorfx.tagColors(body);
    }
  }

  // Streaming ink (edge case #1): the reveal re-renders innerHTML every ~40ms, which
  // destroys and recreates the leading-edge nodes — a plain animation class would restart
  // at t=0 on every tick. Instead each trailing word gets an inline NEGATIVE delay equal to
  // its age behind the reveal cursor (age = charsBehind / cps × 1000ms), so every rebuilt
  // node re-enters the keyframe at the exact millisecond the previous tick left off —
  // continuous materialization with zero external state.

  // (MACRO_HINT, applySendMacros, trimForApi, estTokens now live in Constellation.compose —
  // applySendMacros(text, turns) takes the turn count explicitly; trimForApi takes the
  // context window. The send path freezes message-body macros BEFORE storing them.)

  // (Lorebook retrieval engine — tokenizing, chunking, BM25, fusion — now lives in
  //  Constellation.engines.lore, shared with the CLI so both run identical code. loreQuery stays
  //  here because it reads this chat's conversation.)
  function loreRecent(n) {
    // A page the model wrote is not prose: lore keys are never matched inside its code.
    return conversation.filter((m) => m.role !== 'system').slice(-(n || 16)).map((m) => ({ role: m.role, content: m.role === 'assistant' && opts.artifactsEnabled ? compose.collapseArtifacts(m.content || '') : (m.content || '') }));
  }
  // Linger/cooldown state lives per chat (which entry fired when) — localStorage, keyed by
  // session id. Ephemeral guidance, not story data.
  function loreStateKey() {
    const cid = (window.Constellation && window.Constellation.sessions && window.Constellation.sessions.chatId) ? window.Constellation.sessions.chatId() : null;
    return 'constellation_loreState_' + (cid || 'default');
  }
  function loreState() {
    try { return JSON.parse(localStorage.getItem(loreStateKey()) || '{}') || {}; } catch (e) { return {}; }
  }
  function loreStateSave(state) {
    try { localStorage.setItem(loreStateKey(), JSON.stringify(state || {})); } catch (e) {}
  }
  // Build the world-context payload for this turn by delegating to the shared engine (so the CLI
  // and the app run identical retrieval). loreEmbedFn hands the semantic embedder to the engine.
  function loreEmbedFn() {
    return (window.api && window.api.embedTexts)
      ? (async (t) => { try { const r = await window.api.embedTexts([t], true); return Array.isArray(r) && r[0] ? r[0] : null; } catch (e) { return null; } })
      : null;
  }
  async function buildLoreContext() {
    const recent = loreRecent(16);
    const report = await Constellation.engines.lore.buildLoreContext(activeLore, recent, loreEmbedFn(), { state: loreState(), scanDepth: 4, budget: opts.loreBudget, tag: opts.loreTag });
    loreStateSave(report.state);
    return report;
  }
  // The test bench: evaluate a hypothetical prompt (or the live chat's recent window) and
  // return the full per-entry report — fired / suppressed / cut, with scores and reasons.
  async function loreBench(customText) {
    const recent = customText && String(customText).trim()
      ? [{ role: 'user', content: String(customText) }].concat(loreRecent(15))
      : loreRecent(16);
    const report = await Constellation.engines.lore.buildLoreContext(activeLore, recent, loreEmbedFn(), { state: loreState(), scanDepth: 4, budget: opts.loreBudget, tag: opts.loreTag });
    loreStateSave(report.state);
    return report;
  }
  // Collect a streamed GLM reply into a string (no typewriter/DOM) — used by the dry-run test.
  function completeGlm(reqMsgs, optOverride) {
    return new Promise((resolve, reject) => {
      let full = '', reasoning = '';
      window.api.chatStream(reqMsgs, optOverride ? Object.assign({}, opts, optOverride) : opts, {
        onThink: (d) => { reasoning += d; },
        onChunk: (d) => { full += d; },
        onDone: (f, fin, usage) => { resolve({ full: f || full, reasoning, usage: usage || undefined }); },
        onError: (m) => { reject(new Error(m)); },
      });
    });
  }
  // Run the full send→GLM→phrase-ban pipeline for a HYPOTHETICAL message WITHOUT touching the real
  // conversation or saving — a non-destructive test of what GLM would reply (uses one API call).
  // dryRun: a hypothetical send that persists nothing. `system` REPLACES the system prompt and
  // `history` REPLACES the conversation for this one call — the prompt-lab primitives: iterate
  // candidate instructions AND multi-turn scenarios without touching the session on disk.
  async function dryRun(msg, system, history, callOpts) {
    let base = conversation;
    if (Array.isArray(history) && history.length) {
      base = history.map((m) => ({ role: m && m.role === 'assistant' ? 'assistant' : (m && m.role === 'system' ? 'system' : 'user'), content: String((m && m.content) || ''), reasoning: m && m.reasoning ? String(m.reasoning) : undefined }));
    }
    const conv = base.concat([{ role: 'user', content: String(msg || '') }]);
    const recentMsgs = conv.filter((m) => m.role !== 'system').slice(-16).map((m) => ({ role: m.role, content: m.content || '' }));
    const lc = await Constellation.engines.lore.buildLoreContext(activeLore, recentMsgs, loreEmbedFn(), { state: loreState(), scanDepth: 4, budget: opts.loreBudget, tag: opts.loreTag });
    const labOpts = Object.assign({}, opts);
    if (window.Constellation && window.Constellation.artifacts && Constellation.artifacts.enabled()) labOpts.tailBlocks = Constellation.artifacts.tailBlocks();
    let reqMsgs = compose.trimForApi(opts.contextWindow, compose.toApiMessages(labOpts, projectInstructions, lc, conv));
    const trimmedMessages = Math.max(0, conv.length - reqMsgs.filter((m) => m.role !== 'system').length);   // silent trimming misattributed to prompts is a lab's worst false positive
    if (system != null && String(system).length) {
      const stripped = reqMsgs.filter((m) => m.role !== 'system');
      // an override is a full replacement; the lab owns exactly what it sends
      reqMsgs = [{ role: 'system', content: String(system) }].concat(stripped);
    }
    const estReqTokens = Math.ceil(reqMsgs.reduce((n, m) => n + (typeof m.content === 'string' ? m.content.length : JSON.stringify(m.content || '').length) + (m.reasoning_content ? m.reasoning_content.length : 0), 0) / 4);
    const { full, reasoning, usage } = await completeGlm(reqMsgs, callOpts && callOpts.effort ? { reasoningEffort: String(callOpts.effort) } : undefined);
    const cleaned = applyPhraseBans(full);
    return { reply: cleaned, reasoning: reasoning || undefined, usage: usage || undefined, estReqTokens: estReqTokens, trimmedMessages: trimmedMessages, bansApplied: cleaned !== full, lore: lc.items.map((it) => ({ label: it.label, text: it.text })), systemOverridden: !!(system != null && String(system).length), historyOverridden: !!(Array.isArray(history) && history.length) };
  }
  // ---- CLI bridge handlers (Shape A) — non-destructive inspection/tests ----
  function getState() {
    return { model: opts.model, thinking: !!opts.thinking, reasoningEffort: opts.reasoningEffort || 'max', temperature: opts.temperature, topP: opts.topP, maxTokens: opts.maxTokens, contextWindow: opts.contextWindow, sendAttachments: opts.sendAttachments !== false, messageCount: Math.max(0, conversation.length - 1), activeLore: activeLore.length, banRules: phraseBanRules.length, castMacros: !!opts.castMacros };
  }
  async function testRetrieve(q) {
    const lc = await Constellation.engines.lore.buildLoreContext(activeLore, String(q || ''), loreEmbedFn(), { budget: opts.loreBudget, tag: opts.loreTag });
    return { query: q, count: lc.items.length, items: lc.items.map((it) => ({ label: it.label, text: it.text })) };
  }
  function testBans(text) {
    const t = String(text || '');
    return { in: t, out: applyPhraseBans(t), rules: phraseBanRules.length };
  }

  // Markdown rendering lives in Constellation.md (src/js/md.js).

  // Give each finished code block an expand/collapse toggle so wide blocks can wrap to the
  // window instead of scrolling left↔right. Run once after a message is fully rendered.
  // ---- Code panes: fenced text as glass set into the reply ----
  // Styles are body-class driven (pane-recessed / pane-floating / pane-hairline / pane-classic)
  // so switching the setting restyles every existing pane with no re-render. The classic bar
  // and the ghost controls are BOTH built; CSS shows the one the active style wants.
  const SVG_COPY = '<svg viewBox="0 0 24 24"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>';
  const SVG_CHECK = '<svg viewBox="0 0 24 24"><path d="M20 6 9 17l-5-5"/></svg>';
  const SVG_WRAP = '<svg viewBox="0 0 24 24"><path d="M3 6h18M3 12h15a3 3 0 1 1 0 6h-4m0 0 2-2m-2 2 2 2M3 18h7"/></svg>';
  function paneCopyBtn(getText) {
    const b = document.createElement('button');
    b.type = 'button'; b.title = 'Copy'; b.setAttribute('aria-label', 'Copy');
    b.innerHTML = SVG_COPY;
    b.addEventListener('click', () => {
      if (window.api && window.api.writeClipboard) window.api.writeClipboard(getText());
      b.innerHTML = SVG_CHECK; b.classList.add('done');
      setTimeout(() => { b.innerHTML = SVG_COPY; b.classList.remove('done'); }, 1400);
    });
    return b;
  }
  function paneScrollFade(wrap) {
    const pre = wrap.querySelector('pre');
    if (!pre) return;
    wrap.classList.toggle('is-scrollable', pre.scrollWidth > pre.clientWidth + 2);
  }
  function enhanceCodeBlocks(bodyEl) {
    if (!bodyEl) return;
    let artSeen = 0;   // the nth artifact fence in this reply
    const pres = bodyEl.querySelectorAll('pre');
    for (const pre of pres) {
      if (pre.closest('.codeblock') || pre.dataset.enhanced === '1') continue;
      pre.dataset.enhanced = '1';
      const code = pre.querySelector('code');
      const lang = ((code && code.className.match(/language-([\w-]+)/)) || [])[1] || '';
      if (!pre.textContent.trim()) continue;   // hollow fence: nothing to pane
      // A page the model wrote (a fenced artifact-html block) takes the place of its code block:
      // the page itself, or its card. Constellation.artifacts owns everything about it.
      if (lang.toLowerCase() === compose.ARTIFACT_LANG && window.Constellation && window.Constellation.artifacts && Constellation.artifacts.enabled()) {
        pre.replaceWith(Constellation.artifacts.slotFor(bodyEl, artSeen++));
        continue;
      }
      const wrap = document.createElement('div');
      wrap.className = 'codeblock';
      if (lang) wrap.dataset.lang = lang;
      wrap.__source = pre.textContent;   // exact original — copy and pattern passes read this
      wrap.setAttribute('role', 'group');
      wrap.setAttribute('aria-label', (lang || 'text') + ' pane');
      pre.parentNode.insertBefore(wrap, pre);
      wrap.appendChild(pre);

      // Prose fences — diegetic text that was never machine output (a placard bolted to a
      // bulkhead, a note left in a drawer, a broadsheet clipping, a verse, a dream log).
      // Structured display, serif, no tinting; the ORIGINAL fence text is kept on the wrap
      // so Copy stays exact.
      const pl = lang.toLowerCase();
      const proseKind = { placard: 'placard', sign: 'placard', note: 'note', letter: 'note', news: 'news', clipping: 'news', article: 'news', broadsheet: 'news', verse: 'verse', chant: 'verse', lyric: 'verse', memory: 'dream', dream: 'dream', flashback: 'dream' }[pl];
      if (proseKind) { buildProsePane(wrap, pre, proseKind); continue; }
      // Comms fences — text threads, hails, intercom transcripts. A transcript, not a phone.
      if (COMMS_LANGS.includes(pl)) { buildCommsPane(wrap, pre); continue; }
      // HUD / status fences — key/value readouts, status chips and ASCII ratio bars rendered
      // as clean instruments (HP: 42/100, [|||..] lifelines, [LOCKED] chips).
      if (HUD_LANGS.includes(pl)) { buildHudPane(wrap, pre); continue; }
      // Diff fences — models write diffs natively; glass-toned lines give corrupted records
      // and edited drafts for free. Line spans keep every character, so copy stays exact.
      const isDiff = pl === 'diff' || pl === 'patch';
      if (isDiff) styleDiffFence(pre);

      // whisper tag: the fence's own language, bottom-right, barely there
      if (lang) {
        const t = document.createElement('span');
        t.className = 'whisper-tag';
        t.textContent = lang;
        wrap.appendChild(t);
      }

      // ghost controls (recessed / floating / hairline): copy + line-wrap, arriving on hover
      const ghost = document.createElement('div');
      ghost.className = 'ghost';
      const cbtn = paneCopyBtn(() => wrap.__source || pre.textContent || '');
      const wbtn = document.createElement('button');
      wbtn.type = 'button'; wbtn.title = 'Unwrap lines'; wbtn.setAttribute('aria-label', 'Toggle line wrap');
      wbtn.innerHTML = SVG_WRAP;
      wbtn.addEventListener('click', () => {
        const off = pre.classList.toggle('unwrapped');   // wrap is the DEFAULT now; the toggle escapes to raw lines
        wbtn.classList.toggle('active', off);
        wbtn.title = off ? 'Wrap long lines' : 'Unwrap lines';
        paneScrollFade(wrap);
      });
      ghost.appendChild(wbtn);
      ghost.appendChild(cbtn);
      wrap.appendChild(ghost);

      // classic toolbar (kept intact for pane-classic; CSS hides it in the pane styles)
      const bar = document.createElement('div');
      bar.className = 'codeblock-bar';
      const copy = document.createElement('button');
      copy.type = 'button';
      copy.className = 'codeblock-toggle';
      copy.textContent = '⎘ Copy';
      copy.addEventListener('click', () => {
        if (window.api && window.api.writeClipboard) window.api.writeClipboard(pre.textContent || '');
        copy.textContent = '✓ Copied';
        setTimeout(() => { copy.textContent = '⎘ Copy'; }, 1200);
      });
      const toggle = document.createElement('button');
      toggle.type = 'button';
      toggle.className = 'codeblock-toggle';
      toggle.textContent = '⤢ Expand';
      toggle.title = 'Wrap long lines so you can read without scrolling sideways';
      toggle.addEventListener('click', () => {
        const expanded = pre.classList.toggle('expanded');
        toggle.textContent = expanded ? '⤡ Collapse' : '⤢ Expand';
      });
      bar.appendChild(copy);
      bar.appendChild(toggle);
      wrap.insertBefore(bar, pre);

      // telemetry tint: bare (or log-tagged) fences that READ like logs get quiet key/value
      // tone — timestamps, dotted leaders, a title line. Known code languages stay untouched.
      if (!isDiff) tintLogFence(pre, lang);
      // wide panes: long-lined fences (surveys, wide logs) bleed toward the chat pane's edges
      if ((pre.textContent || '').split('\n').some((l) => l.length > 72)) wrap.classList.add('wide');
      // pane whispers & redacts: {{...}} and damaged-text patterns render quiet inside panes —
      // always on (independent of the response window's own grammar), never censor bars —
      // but ONLY in diegetic fences. Tagged code (ts, py, …) keeps its braces and pipes exactly
      // as written: brace-stripping display would misrepresent a Vue/handlebars snippet.
      if (!isDiff && (!pl || LOG_LANGS.includes(pl) || pl === 'file')) panePatterns(pre);
      paneScrollFade(wrap);
      pre.addEventListener('scroll', () => paneScrollFade(wrap), { passive: true });
    }
  }

  // Minimal emphasis for prose panes: models habitually emit *emphasis* inside letters and
  // notes even when the fiction doesn't ask for it — literal asterisks are the worst of both
  // worlds. Only *em* and **strong** (asterisks; underscore is left alone — snake_case safety),
  // built from text splits, no HTML path. Applied after the paragraphs are built.
  const EMPH_RE = /\*\*([^*\n]+)\*\*|\*([^*\n]+)\*/g;
  function emphFrag(text) {
    const frag = document.createDocumentFragment();
    let last = 0, m;
    EMPH_RE.lastIndex = 0;
    while ((m = EMPH_RE.exec(text)) !== null) {
      if (m.index > last) frag.appendChild(document.createTextNode(text.slice(last, m.index)));
      const s = document.createElement(m[1] != null ? 'strong' : 'em');
      s.textContent = m[1] != null ? m[1] : m[2];
      frag.appendChild(s);
      last = m.index + m[0].length;
    }
    if (last === 0) { frag.appendChild(document.createTextNode(text)); return frag; }
    if (last < text.length) frag.appendChild(document.createTextNode(text.slice(last)));
    return frag;
  }
  // Prose panes: title/subtitle/divider conventions for placards; sign-off for notes;
  // masthead + headline for news. Everything is built from textContent — no HTML path in, ever.
  function buildProsePane(wrap, pre, kind) {
    const text = String(pre.textContent || '').replace(/\r/g, '').trimEnd();
    wrap.__source = text;
    wrap.classList.add('prose', kind);
    const content = document.createElement('div');
    content.className = 'prose-content';
    const lines = text.split('\n');
    const paras = [];
    let buf = [];
    const flush = () => { if (buf.length) { paras.push(buf.join(' ')); buf = []; } };
    for (let i = 0; i < lines.length; i++) {
      const ln = lines[i].trim();
      if (!ln) { flush(); continue; }
      if (kind === 'placard' && i === 0) continue;                     // title handled below
      if (kind === 'placard' && i === 1 && ln.length <= 48 && !/[.!?]$/.test(ln)) continue;   // subtitle
      if (kind === 'news' && i < 2) continue;                          // masthead + headline handled below
      if (/^[·⋯✦\-\s]{3,}$/.test(ln) || ln === '---') { flush(); continue; }   // divider ornaments
      if (kind === 'verse') { flush(); paras.push(ln); continue; }     // verse: every line is its own row — poems never merge
      buf.push(ln);
    }
    flush();
    if (kind === 'placard') {
      const head = document.createElement('div'); head.className = 'placard-head';
      const t = document.createElement('span'); t.className = 'placard-title';
      t.textContent = (lines[0] || '').trim();
      head.appendChild(t);
      const sub = (lines[1] || '').trim();
      if (sub && sub.length <= 48 && !/[.!?]$/.test(sub)) {
        const s = document.createElement('span'); s.className = 'placard-sub'; s.textContent = sub;
        head.appendChild(s);
      }
      const dv = document.createElement('span'); dv.className = 'divider'; dv.textContent = '· · ⋯ ✦ ⋯ · ·';
      head.appendChild(dv);
      content.appendChild(head);
    }
      if (kind === 'news') {
      const head = document.createElement('div'); head.className = 'news-head';
      const mast = document.createElement('span'); mast.className = 'news-mast';
      mast.textContent = (lines[0] || '').trim();
      head.appendChild(mast);
      const hl = (lines[1] || '').trim();
      if (hl) { const h = document.createElement('span'); h.className = 'news-headline'; h.textContent = hl; head.appendChild(h); }
      content.appendChild(head);
    }
    if (kind === 'verse') {
      content.classList.add('verse');   // centered ruled literary framing (CSS)
    }
    for (let i = 0; i < paras.length; i++) {
      const p = paras[i];
      // a note's last paragraph opens with a dash (— or -) = the sign-off line
      if (kind === 'note' && i === paras.length - 1 && /^[-—–]\s?\S/.test(p.trim())) {
        const s = document.createElement('span'); s.className = 'note-sign'; s.textContent = p.trim();
        content.appendChild(s);
      } else {
        const pe = document.createElement('p'); pe.appendChild(emphFrag(p));
        content.appendChild(pe);
      }
    }
    panePatterns(content);   // whispers & redacts render inside prose panes too
    const ghost = document.createElement('div');
    ghost.className = 'ghost';
    ghost.appendChild(paneCopyBtn(() => wrap.__source || ''));
    wrap.appendChild(ghost);
    pre.replaceWith(content);
  }

  // Comms fences (```comms / chat / sms / transcript / thread / hail): text threads, hails,
  // intercom transcripts — rendered as a TRANSCRIPT (speaker tag in a per-name hue, quiet
  // timestamp), never bubbles, never speaker-guessed alignment. Lines without a `Name:`
  // prefix render as dim noise; blank lines separate exchanges. Copy keeps the exact source.
  const COMMS_LANGS = ['comms', 'chat', 'sms', 'transcript', 'thread', 'hail'];
  function buildCommsPane(wrap, pre) {
    wrap.classList.add('comms');
    const text = String(pre.textContent || '').replace(/\r/g, '').trimEnd();
    wrap.__source = text;
    const body = document.createElement('div');
    body.className = 'comms-body';
    const hues = new Map();
    const hueFor = (name) => {
      if (!hues.has(name)) { let h = 0; for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0; hues.set(name, h % 360); }
      return hues.get(name);
    };
    for (const raw of text.split('\n')) {
      if (!raw.trim()) { const gap = document.createElement('div'); gap.className = 'comms-gap'; body.appendChild(gap); continue; }
      const row = document.createElement('div');
      const m = raw.match(/^\s*(?:\[(\d{1,2}:\d{2}(?::\d{2})?)\]\s*)?([^:\n]{1,24}):\s?(.*)$/);
      if (m && m[2].trim() && !m[3].startsWith(':')) {
        row.className = 'comms-row';
        const name = m[2].trim();
        if (m[1]) { const when = document.createElement('span'); when.className = 'comms-when'; when.textContent = m[1]; row.appendChild(when); }
        const who = document.createElement('span'); who.className = 'comms-who';
        who.textContent = name;
        who.style.color = 'hsl(' + hueFor(name) + ' 42% 74%)';
        row.appendChild(who);
        row.appendChild(document.createTextNode('  '));
        row.appendChild(document.createTextNode(m[3]));
      } else {
        row.className = 'comms-row comms-noise';   // system noise, stage directions between lines
        row.textContent = raw;
      }
      body.appendChild(row);
    }
    panePatterns(body);
    const ghost = document.createElement('div');
    ghost.className = 'ghost';
    ghost.appendChild(paneCopyBtn(() => wrap.__source || ''));
    wrap.appendChild(ghost);
    pre.replaceWith(body);
  }

  // HUD / status fences (```hud / ```status): key/value readouts, status chips and ASCII
  // ratio bars rendered as clean instruments. Purely structural — copy keeps the exact
  // source. Anything unparseable stays a plain dim line (graceful degradation).
  const HUD_LANGS = ['hud', 'status'];
  function buildHudPane(wrap, pre) {
    wrap.classList.add('hud');
    const text = String(pre.textContent || '').replace(/\r/g, '').trimEnd();
    wrap.__source = text;
    const body = document.createElement('div');
    body.className = 'hud-body';
    for (const raw of text.split('\n')) {
      if (!raw.trim()) { const gap = document.createElement('div'); gap.className = 'hud-gap'; body.appendChild(gap); continue; }
      const bar = raw.match(/^\s*[\[(]([|.\u2588\u2591\u2593 :]+)[\])]\s*$/);   // [|||..] / [| | . .] lifelines
      if (bar) {
        const track = document.createElement('div'); track.className = 'hud-bar';
        const fill = document.createElement('div'); fill.className = 'hud-bar-fill';
        const cells = bar[1];
        const live = (cells.match(/\||\u2588|\u2593/g) || []).length;
        const total = cells.length || 1;
        fill.style.width = Math.round((live / total) * 100) + '%';
        track.appendChild(fill);
        const lbl = document.createElement('span'); lbl.className = 'hud-bar-src'; lbl.textContent = raw.trim();
        const row = document.createElement('div'); row.className = 'hud-row';
        row.appendChild(track); row.appendChild(lbl);
        body.appendChild(row);
        continue;
      }
      const chip = raw.match(/^\s*\[([A-Z0-9][A-Z0-9 _]{1,22})\]\s*$/);   // [LOCKED] status chips
      if (chip) {
        const row = document.createElement('div'); row.className = 'hud-row';
        const c = document.createElement('span'); c.className = 'hud-chip'; c.textContent = chip[1].trim();
        row.appendChild(c);
        body.appendChild(row);
        continue;
      }
      const kv = raw.match(/^\s*([^:\n]{1,32}?)\s*:\s*(.+)$/);
      const row = document.createElement('div'); row.className = 'hud-row';
      if (kv) {
        const k = document.createElement('span'); k.className = 'hud-key'; k.textContent = kv[1];
        row.appendChild(k);
        row.appendChild(document.createTextNode('  '));
        const v = document.createElement('span'); v.className = 'hud-val'; v.textContent = kv[2].trim();
        row.appendChild(v);
      } else {
        row.className += ' hud-noise';
        row.textContent = raw;
      }
      body.appendChild(row);
    }
    const ghost = document.createElement('div');
    ghost.className = 'ghost';
    ghost.appendChild(paneCopyBtn(() => wrap.__source || ''));
    wrap.appendChild(ghost);
    pre.replaceWith(body);
  }

  // Diff fences (```diff / patch): the one fence every model already writes fluently.
  // Whole-line spans keep every character (copy stays exact); + green, − struck dim rose,
  // @@ hunk headers faint. Corrupted records and edited drafts for free.
  function styleDiffFence(pre) {
    const lines = String(pre.textContent || '').replace(/\r/g, '').split('\n');
    const frag = document.createDocumentFragment();
    for (const raw of lines) {
      const line = document.createElement('span');
      if (raw.startsWith('+') || raw.startsWith('+ ')) line.className = 'diff-add';
      else if (raw.startsWith('-')) line.className = 'diff-del';
      else if (raw.startsWith('@@') || raw.startsWith('!')) line.className = 'diff-meta';
      line.textContent = raw;
      frag.appendChild(line);
      frag.appendChild(document.createTextNode('\n'));
    }
    pre.replaceChildren(frag);
  }

  // Pane whispers & redacts — the pane's own convention, always on (independent of the
  // response window's inline grammar), never censor bars:
  //   {{...}} → a quiet italic whisper (braces leave the DISPLAY; copy reads the exact source)
  //   [REDACTED] / [EXPUNGED] / [CLASSIFIED] / [WITHHELD] → dim spaced brackets
  //   [illegible] / [unintelligible] / [smudged] / [torn] … → faded italic brackets
  //   ||text|| → the grammar's habit-mark, rendered as the same quiet dim redaction (no bars)
  //   ███ / ▓▓▓ runs → faded ink, the characters themselves kept visible
  // Macro-shaped tokens ({{turn}}, {{roll:…}}, {{random:…}}, {{time}}, {{date}}) are NEVER
  // whispered — they're syntax, not prose; they keep their braces everywhere.
  const PP_MACRO_SHAPE = /^\{\{\s*(?:turn|roll|random|time|date)\b/i;
  const PP_RE = /\{\{([^{}\n]+)\}\}|\[(?:REDACTED|EXPUNGED|CLASSIFIED|WITHHELD)\]|\[(?:illegible|unintelligible|smudged|torn|damaged|water-damaged|water damage|burned|scorched|blotted)\]|\|\|([^|\n]+)\|\||[█▓]{2,}/gi;
  function panePatterns(root) {
    const doc = root.ownerDocument || document;
    const walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
    const nodes = [];
    while (walker.nextNode()) {
      const n = walker.currentNode;
      const p = n.parentElement;
      if (p && p.classList && (p.classList.contains('pp-whisper') || p.classList.contains('pp-redact') || p.classList.contains('pp-faded') || p.classList.contains('pp-block'))) continue;
      if (PP_RE.test(n.textContent)) nodes.push(n);
      PP_RE.lastIndex = 0;
    }
    for (const n of nodes) {
      const text = n.textContent;
      const frag = doc.createDocumentFragment();
      let last = 0, m;
      PP_RE.lastIndex = 0;
      while ((m = PP_RE.exec(text)) !== null) {
        if (m.index > last) frag.appendChild(doc.createTextNode(text.slice(last, m.index)));
        const s = doc.createElement('span');
        if (m[1] != null) {
          if (PP_MACRO_SHAPE.test(m[0])) { frag.appendChild(doc.createTextNode(m[0])); last = m.index + m[0].length; continue; }   // macro syntax keeps its braces
          s.className = 'pp-whisper'; s.textContent = m[1];   // braces leave the display
        } else if (m[2] != null) {
          s.className = 'pp-redact'; s.textContent = m[2];   // pipes leave the display
        } else {
          s.textContent = m[0]; s.className = /^\[/.test(m[0]) ? (/illegible|unintelligible|smudged|torn|damaged|burned|scorched|blotted/i.test(m[0]) ? 'pp-faded' : 'pp-redact') : 'pp-block';
        }
        frag.appendChild(s);
        last = m.index + m[0].length;
      }
      if (last === 0) { PP_RE.lastIndex = 0; continue; }
      if (last < text.length) frag.appendChild(doc.createTextNode(text.slice(last)));
      n.parentNode.replaceChild(frag, n);
    }
  }

  // Telemetry tint — a reading aid, not syntax highlighting. Fires only when the fence has no
  // known code language AND at least half its lines look log-ish (timestamps / dotted leaders).
  const LOG_LANGS = ['log', 'manifest', 'telemetry', 'terminal', 'console'];
  function tintLogFence(pre, lang) {
    const l = lang.toLowerCase();
    if (l && !LOG_LANGS.includes(l)) return;   // ts/py/json/etc keep calm mono
    const lines = (pre.textContent || '').split('\n');
    const live = lines.filter((x) => x.trim());
    if (live.length < 3) return;
    const isTs = (s) => /^\[?\d{1,2}:\d{2}(:\d{2})?([:.]\d{1,3})?\]?\s+/.test(s);
    const isLeader = (s) => /^[^\n]{1,34}(\.{3,}|…)/.test(s.trim()) || /(\.{3,}|…)\s*\S/.test(s);
    if (live.filter((s) => isTs(s) || isLeader(s)).length < Math.ceil(live.length / 2)) return;
    const spanOf = (cls, txt) => { const sp = document.createElement('span'); if (cls) sp.className = cls; sp.textContent = txt; return sp; };
    const firstLive = lines.findIndex((x) => x.trim());
    const frag = document.createDocumentFragment();
    lines.forEach((raw, i) => {
      const line = document.createElement('span');
      line.className = 'log-line';
      let s = raw, ts = '';
      const m = s.match(/^(\[?\d{1,2}:\d{2}(:\d{2})?([:.]\d{1,3})?\]?)\s+/);
      if (m) { ts = m[1]; s = s.slice(m[0].length); }
      const rest = s.replace(/\s+$/, '');
      // the log's title: the first live line, when it's short and carries no timestamp/leader
      if (i === firstLive && rest.length <= 64 && !isLeader(rest)) {
        line.appendChild(spanOf('tk-title', rest));
      } else {
        if (ts) line.appendChild(spanOf('tk-ts', ts + ' '));
        const kv = rest.match(/^(.{1,36}?)\s*((?:\.{3,}|…))\s*(.*)$/);
        if (kv) {
          line.appendChild(spanOf('tk-key', kv[1]));
          line.appendChild(spanOf('tk-dots', ' ' + kv[2] + ' '));
          const cmm = kv[3].split(/::\s*/);
          if (cmm.length > 1) {
            line.appendChild(spanOf('tk-val', cmm.shift()));
            line.appendChild(spanOf('tk-dim', ':: ' + cmm.join(':: ')));
          } else {
            line.appendChild(spanOf('tk-val', kv[3]));
          }
        } else {
          const cmm = rest.split(/::\s*/);
          if (cmm.length > 1 && ts) {
            line.appendChild(spanOf('tk-val', cmm.shift()));
            line.appendChild(spanOf('tk-dim', ':: ' + cmm.join(':: ')));
          } else {
            line.appendChild(spanOf(ts ? 'tk-dim' : '', rest));
          }
        }
      }
      frag.appendChild(line);
      frag.appendChild(document.createTextNode('\n'));
    });
    pre.replaceChildren(frag);
  }

  function clearEmptyHint() {
    const hint = messagesEl.querySelector('.empty-hint');
    if (hint) hint.remove();
  }


  // Lorebook transparency log: a collapsible "🌍 N world entries used" note on a reply showing
  // exactly which lorebook entries fired for that turn. Snapshotted onto the message so it survives
  // reload — display-only metadata (never sent to the API, never re-scanned, so it can't compound).
  function addLoreIndicator(el, items) {
    if (!items || !items.length) return;
    const old = el.querySelector('.lore-used');
    if (old) old.remove();
    const ind = document.createElement('div');
    ind.className = 'lore-used';
    const head = document.createElement('button');
    head.type = 'button'; head.className = 'lore-used-head';
    head.textContent = '🌍 ' + items.length + (items.length === 1 ? ' passage' : ' passages') + ' pulled';
    const list = document.createElement('div');
    list.className = 'lore-used-list'; list.hidden = true;
    for (const it of items) {
      const item = document.createElement('div'); item.className = 'lore-used-item';
      const lab = document.createElement('div'); lab.className = 'lore-used-label';
      lab.textContent = it.label || 'world context';
      const bodyEl = document.createElement('div'); bodyEl.className = 'lore-used-body';
      bodyEl.textContent = String(it.text || '').replace(/\s+/g, ' ').trim();
      item.appendChild(lab); item.appendChild(bodyEl);
      list.appendChild(item);
    }
    head.addEventListener('click', () => { const open = list.hidden; list.hidden = !open; head.classList.toggle('open', open); });
    ind.appendChild(head); ind.appendChild(list);
    // .msg-actions lives inside the .msg-head row now — the indicator belongs at the
    // bottom of the message, after the meta line, so plain append keeps the old spot.
    el.appendChild(ind);
  }

  function addMessage(role, content, files, reasoning, lore, flags) {
    clearEmptyHint();
    const el = document.createElement('div');
    el.className = 'msg ' + role;
    if (files && files.length) el.__files = files;
    const ghost = !!(flags && flags.ghost);   // written in the Black hole: shown in the chat, never part of the story
    if (ghost) el.classList.add('ghost');
    el.__raw = content || '';   // keep the raw source so Edit works on markdown, not rendered text

    // Message header: the role line and the hover action bar share one flex row, so the
    // action buttons can never collide with the speaker label on short messages — the
    // old absolute-positioned bar overlapped `✧ You on one-line prompts.
    const head = document.createElement('div');
    head.className = 'msg-head';
    el.appendChild(head);
    const label = document.createElement('div');
    label.className = 'role';
    const glyph = document.createElement('span');
    glyph.className = 'role-glyph';
    glyph.textContent = role === 'user' ? '✧' : '✦';
    label.appendChild(glyph);
    label.appendChild(document.createTextNode(' ' + (role === 'user' ? 'You' : 'GLM')));
    head.appendChild(label);

    // Response window (assistant only): the frame the reply sits in when a window treatment is
    // active (Settings → Appearance → Response window; body.rw-* classes style it, none = open sky).
    // Thinking, body and attachment chips live INSIDE it; meta, actions and lore stay outside.
    let rwin = null;
    if (role === 'assistant') {
      rwin = document.createElement('div');
      rwin.className = 'rwindow';
      el.appendChild(rwin);
    }

    // Collapsible "thinking" block (assistant only). Hidden unless the model emits reasoning,
    // or a saved reasoning block is being restored from disk. The ✎ in the header opens the
    // reasoning editor — editing what the model will "remember having thought" next send.
    let thinkDetails = null, thinkBody = null;
    if (role === 'assistant') {
      thinkDetails = document.createElement('details');
      thinkDetails.className = 'think-block';
      thinkDetails.hidden = true;
      const sum = document.createElement('summary');
      const sumLbl = document.createElement('span');
      sumLbl.className = 'think-lbl';
      sumLbl.textContent = '✦ Thinking';
      sum.appendChild(sumLbl);
      const editBtn = document.createElement('button');
      editBtn.type = 'button'; editBtn.className = 'think-edit-btn'; editBtn.textContent = '✎';
      editBtn.title = 'Edit this reasoning — the model treats it as its own prior thinking (steers the next reply)';
      if (!ghost) {   // the thinking of a Black hole reply is not the story's to steer
        editBtn.addEventListener('click', (ev) => { ev.preventDefault(); ev.stopPropagation(); sculpt.startThinkEdit(el, thinkDetails); });
        sum.appendChild(editBtn);
      }
      thinkDetails.appendChild(sum);
      thinkBody = document.createElement('div');
      thinkBody.className = 'think-body';
      thinkDetails.appendChild(thinkBody);
      (rwin || el).appendChild(thinkDetails);
      if (reasoning) {            // restore a saved thinking block (closed by default)
        thinkDetails.hidden = false;
        thinkBody.textContent = reasoning;
        sculpt.syncThinkEditedMark(el, reasoning);
      }
    }

    const body = document.createElement('div');
    body.className = 'body md';
    body.innerHTML = renderBodyHTML(content);
    enhanceCodeBlocks(body);     // attach pane chrome to finished code blocks
    if (window.Constellation && window.Constellation.colorfx) window.Constellation.colorfx.tagColors(body);   // tag color words for the scan flare
    (rwin || el).appendChild(body);

    // Attachment chips shown inside the message bubble (display only).
    if (files && files.length) {
      const fc = document.createElement('div');
      fc.className = 'msg-files';
      for (const f of files) fc.appendChild(fileChipEl(f, false));
      (rwin || el).appendChild(fc);
    }

    // Word/char count under responses (assistant only) — with a ✎ marker once sculpted,
    // and the generating model's name when the reply carries one.
    if (role === 'assistant') {
      const meta = document.createElement('div');
      meta.className = 'msg-meta';
      updateMeta(meta, proseText(body), !!(flags && flags.edited), flags && flags.model);
      el.appendChild(meta);
    }

    const actions = document.createElement('div');
    actions.className = 'msg-actions';
    if (ghost) actions.appendChild(sculpt.actionBtn('copy', '\u23D8 Copy'));   // a Black hole message can only be copied: nothing here may change the story
    if (!ghost && role === 'user') actions.appendChild(sculpt.actionBtn('edit', '✎ Edit'));
    if (!ghost && role !== 'user') {
      actions.appendChild(sculpt.actionBtn('regen', '↻ Retry'));
      actions.appendChild(sculpt.actionBtn('sculpt', '✎ Sculpt'));
    }
    if (!ghost) actions.appendChild(sculpt.actionBtn('fork', '⑂ Fork'));
    if (!ghost) actions.appendChild(sculpt.actionBtn('copy', '⎘ Copy'));
    const fb = ghost ? null : filterBtn(el); if (fb) actions.appendChild(fb);
    if (!ghost) actions.appendChild(sculpt.actionBtn('bookmark', '☆'));
    head.appendChild(actions);
    if (!ghost) applyBookmarkGlyph(el);
    if (role === 'assistant' && !ghost && lore && lore.length) addLoreIndicator(el, lore);

    messagesEl.appendChild(el);
    // Your own send pulls you to the newest exchange; model-side additions only follow if you
    // were already reading at the bottom — never yank someone who scrolled up mid-generation.
    if (!bulkScroll) { if (role === 'user') scrollToBottom(); else maybeScroll(); updateJumpBtn(); updateReadProgress(); }
    return { el, body, thinkDetails, thinkBody };
  }

  function friendlyError(msg) {
    const m = String(msg || '');
    if (/unsafe|sensitive content|potentially.*content/i.test(m)) {
      return "GLM's safety layer flagged this conversation. Old attachments riding along in context are a common trigger — hide them with the eye in ✎ Edit, or turn off Send attachments (newest only) in Settings → Generation, then retry.";
    }
    if (/429|余额|insufficient|quota|rate.?limit/i.test(m)) {
      return 'GLM says your account is out of credits or lacks a resource pack for this model/endpoint (429). Check model/endpoint in Settings.';
    }
    if (/401|unauthorized|invalid.{0,6}key/i.test(m)) {
      return 'GLM rejected the API key (401). Check the key in Settings.';
    }
    if (/unknown model|model.{0,20}(does not exist|not found)|modelCode/i.test(m)) {
      return 'That model is not available on this endpoint (or was retired). Vision models need the General endpoint — check Settings → Connection, then pick a current model.';
    }
    return m;
  }


  async function send() {
    const text = inputEl.value.trim();
    const files = pendingFiles.slice();
    if ((!text && !files.length) || busy) return;
    if (window.Constellation && Constellation.blackhole && Constellation.blackhole.on()) { Constellation.blackhole.sendFromBox(); return; }   // the Black hole is on: the line goes there
    const pf = document.getElementById('prefillInput');
    activePrefill = (pf && pf.value.trim()) || '';
    if (pf) { pf.value = ''; autoGrowPrefill(); }
    const pfRow = document.getElementById('prefillRow');
    if (pfRow) pfRow.hidden = true;
    contextExact = null;   // new content — the exact count is stale until the next tokenizer pass
    pendingFiles = [];
    renderChips();
    // Message-body macros FREEZE at first send: the resolved value is written into the
    // stored message (the drawer's copy gets scratched), so history forever shows the
    // number the model actually saw. System + fence macros keep refreshing by design —
    // {{turn}} at turn 7 should say 7.
    const outText = (opts.castMacros || opts.enableMacros) && compose.MACRO_HINT.test(text) ? compose.applySendMacros(text, conversation.filter((m) => m.role === 'user').length) : text;
    addMessage('user', outText, files);
    conversation.push({ role: 'user', content: outText, files: files.length ? files : undefined });
    inputEl.value = '';
    autoGrow();
    updateContextMeter();
    if (window.Constellation && window.Constellation.sessions && window.Constellation.sessions.saveDraft) window.Constellation.sessions.saveDraft('');   // sent -> clear the draft
    sendBtn.classList.add('pulse');
    setTimeout(() => sendBtn.classList.remove('pulse'), 500);
    stream.streamReply();
  }

  // Stop the in-flight stream (keeps whatever was already generated).
  function cancelStream() {
    if (currentRequest && window.api && window.api.cancelStream) {
      try { window.api.cancelStream(currentRequest); } catch (e) { console.warn('[constellation]', e && e.message || e); }
    }
  }
  function restoreSendBtn() {
    sendBtn.classList.remove('stop');
    sendBtn.textContent = '➤';
    sendBtn.title = 'Send (Enter)';
    currentRequest = null;
  }

  // ---- bookmarks (star a passage; jump back to it from the Bookmarks overlay) ----
  // Set the ☆/★ glyph + accent from a data-bookmarked flag on the message element.
  function applyBookmarkGlyph(el) {
    const btn = el.querySelector('.msg-action[data-action="bookmark"]');
    if (!btn) return;
    const on = el.dataset.bookmarked === '1';
    btn.textContent = on ? '★' : '☆';
    btn.classList.toggle('on', on);
    btn.title = on ? 'Bookmarked' : 'Bookmark this passage';
  }
  async function toggleBookmark(el) {
    const msgs = Array.from(messagesEl.querySelectorAll('.msg'));
    const msgIndex = msgs.indexOf(el);
    if (msgIndex === -1) return;
    const raw = el.__raw ? el.__raw : (el.querySelector('.body') ? el.querySelector('.body').textContent : '');
    const head = String(raw).replace(/\s+/g, ' ').trim().slice(0, 80);   // stored so a jump can re-find the message even if its index shifts
    const role = el.classList.contains('user') ? 'user' : 'assistant';
    if (!(window.Constellation && window.Constellation.sessions && window.Constellation.sessions.toggleBookmark)) return;
    const res = await window.Constellation.sessions.toggleBookmark({ msgIndex, head, role });
    el.dataset.bookmarked = res.bookmarked ? '1' : '';
    applyBookmarkGlyph(el);
    if (window.Constellation.toast) window.Constellation.toast(res.bookmarked ? 'Bookmarked' : 'Bookmark removed');
    if (window.Constellation.storySky && window.Constellation.storySky.refresh) window.Constellation.storySky.refresh();   // a star is born (or fades) immediately
  }
  // Mark which messages in the current chat are already bookmarked (called after a chat loads).
  function markBookmarks(indices) {
    const set = new Set(indices);
    messagesEl.querySelectorAll('.msg').forEach((el, i) => { el.dataset.bookmarked = set.has(i) ? '1' : ''; applyBookmarkGlyph(el); });
  }
  function refreshBookmarkGlyphs() {
    if (window.Constellation && window.Constellation.sessions && window.Constellation.sessions.bookmarksForCurrent) {
      window.Constellation.sessions.bookmarksForCurrent().then((list) => markBookmarks(list.map((b) => b.msgIndex)));
    if (window.Constellation.storySky && window.Constellation.storySky.refresh) window.Constellation.storySky.refresh();   // stars are born (or fade) with bookmarks
    }
  }
  // Jump to a specific message (by index, verified by its stored head text) and flash it — used by the overlay.
  function scrollToMessage(msgIndex, head) {
    const msgs = Array.from(messagesEl.querySelectorAll('.msg'));
    let el = (msgIndex != null && msgs[msgIndex]) ? msgs[msgIndex] : null;
    if (!el && head) {
      const h = String(head).toLowerCase().slice(0, 60);
      el = msgs.find((m) => {
        const raw = m.__raw ? m.__raw : (m.querySelector('.body') ? m.querySelector('.body').textContent : '');
        return h && String(raw).toLowerCase().includes(h);
      }) || null;
    }
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el.classList.add('match-flash');
      setTimeout(() => el.classList.remove('match-flash'), 1600);
    }
  }
  // Continue a reply that was cut off by the length cap: ask the model to pick up where it stopped.
  function continueReply(el) {
    if (busy) return;
    const text = 'Continue from where you left off.';
    addMessage('user', text);
    conversation.push({ role: 'user', content: text });
    updateContextMeter();
    stream.streamReply();
  }


  // ---- the "what was sent" inspector: click the ◐ meter to see the exact last request ----
  // The newest turn as a list of NAMED blocks: what the user wrote, then everything that rides
  // this one send (lore, project instructions, the artifacts note, any ticked code). The blocks
  // are never stored and never enter the system prompt.
  function requestBlock(name, sizeText, tag, text, open) {
    const b = document.createElement('div');
    b.className = 'request-block tail';
    const head = document.createElement('div');
    head.className = 'request-block-head';
    const n = document.createElement('span'); n.className = 'request-block-name'; n.textContent = name;
    const s = document.createElement('span'); s.className = 'request-block-size'; s.textContent = sizeText;
    head.appendChild(n);
    if (tag) { const t = document.createElement("span"); t.className = "request-block-tag"; t.textContent = tag; head.appendChild(t); }
    head.appendChild(s);
    b.appendChild(head);
    const d = document.createElement('details');
    if (open) d.open = true;
    const sum = document.createElement('summary');
    sum.textContent = 'Show the text';
    const pre = document.createElement('div');
    pre.className = 'request-text';
    pre.textContent = text;
    d.appendChild(sum);
    d.appendChild(pre);
    b.appendChild(d);
    return b;
  }
  function requestTailRow(info) {
    const row = document.createElement('div');
    row.className = 'request-msg role-user';
    const head = document.createElement('div');
    head.className = 'request-msg-head';
    const chip = document.createElement('span'); chip.className = 'request-role'; chip.textContent = 'user';
    const size = document.createElement('span'); size.className = 'request-size';
    const tail = (info.tail || []).map((b) => ({ name: b.name, text: String(b.text || '') }));
    size.textContent = '1 message + ' + tail.length + ' tail block' + (tail.length === 1 ? '' : 's') + ' for this send';
    head.appendChild(chip); head.appendChild(size);
    row.appendChild(head);
    row.appendChild(requestBlock('Your message', 'stored in the chat', '', String(info.original || ''), true));
    tail.forEach((b) => row.appendChild(requestBlock(b.name, '~' + Math.ceil(b.text.length / 4) + ' tokens', 'rides this send only', b.text, false)));
    return row;
  }
  function viewLastRequest() {
    const ov = document.getElementById('requestOverlay');
    const summary = document.getElementById('requestSummary');
    const body = document.getElementById('requestBody');
    if (!ov || !body || !summary) return;
    summary.replaceChildren();
    body.replaceChildren();
    if (!lastRequest) {
      summary.textContent = 'Nothing sent in this chat yet.';
      const e = document.createElement('div');
      e.className = 'chronicle-empty';
      e.textContent = 'Send a message, then click the ◐ meter — the full request (system prompt, injected lore, every message) appears here for that send.';
      body.appendChild(e);
    } else {
      const o = lastRequest.opts;
      const est = Math.round(lastRequest.messages.reduce((n, m) => n + String(typeof m.content === 'string' ? m.content : JSON.stringify(m.content)).length, 0) / 4);
      summary.textContent = lastRequest.model + ' · ' + lastRequest.messages.length + ' messages · ~' + (est >= 1000 ? (est / 1000).toFixed(1) + 'k' : est) + ' tokens · temp ' + o.temperature + ' · top_p ' + o.top_p
        + ' · thinking ' + (o.thinking ? 'on (' + o.effort + ')' : 'off') + ' · max_tokens ' + o.max_tokens
        + (o.context_window ? ' · trimmed to ' + o.context_window + ' ctx' : '') + ' · sent ' + lastRequest.at;
      const newestUser = Array.isArray(lastRequest.tail) ? lastRequest.messages.map((x) => x && x.role).lastIndexOf('user') : -1;
      lastRequest.messages.forEach((m, i) => {
        if (i === newestUser) { body.appendChild(requestTailRow(lastRequest)); return; }   // shown as named blocks

        const row = document.createElement('div');
        row.className = 'request-msg role-' + (m.role || 'user');
        const head = document.createElement('div');
        head.className = 'request-msg-head';
        const chip = document.createElement('span');
        chip.className = 'request-role';
        chip.textContent = (m.role || '?') + (i === 0 ? ' · instructions + lore' : '');
        const size = document.createElement('span');
        size.className = 'request-size';
        const text = typeof m.content === 'string' ? m.content : JSON.stringify(m.content, null, 2);
        const think = m.reasoning_content ? String(m.reasoning_content) : '';
        size.textContent = text.length.toLocaleString() + ' chars' + (think ? ' + thinking ' + think.length.toLocaleString() : '');
        head.appendChild(chip); head.appendChild(size);
        // Preserved thinking, shown as its own collapsible block — proof it rides the request.
        if (think) {
          const td = document.createElement('details');
          td.className = 'request-think';
          const sum = document.createElement('summary');
          sum.textContent = '✦ thinking · ' + think.length.toLocaleString() + ' chars (preserved, sent back verbatim)';
          td.appendChild(sum);
          const tp = document.createElement('div');
          tp.className = 'request-think-text';
          tp.textContent = think;
          td.appendChild(tp);
          row.appendChild(head);
          row.appendChild(td);
        } else {
          row.appendChild(head);
        }
        const pre = document.createElement('div');
        pre.className = 'request-text';
        pre.textContent = text;
        row.appendChild(pre);
        body.appendChild(row);
      });
      const note = document.createElement('div');
      note.className = 'request-note';
      note.textContent = 'Exactly what left your machine for this one send. Phrase bans are applied AFTER generation, so they are not part of this.';
      body.appendChild(note);
    }
    ov.classList.add('open');
  }
  function closeRequestView() {
    const ov = document.getElementById('requestOverlay');
    if (ov) ov.classList.remove('open');
  }

  // Start a fresh empty chat (keeps the current system prompt + project instructions).
  function reset() {
    sessionGen++;   // a fresh chat invalidates any stream started under the previous one
    conversation = [{ role: 'system', content: compose.buildSystem({ roleplayPrompt: roleplayPrompt, systemFiles: systemFiles, projectFiles: projectFiles, immersion: opts.immersion, paneTeach: opts.paneTeach }) }];
    usage = { tokens: 0, requests: 0 };
    currentCharacter = null;
    opts.castMacros = false;   // macros are a cast-chat feature; a fresh chat never substitutes
    opts.artifacts = false;   // the per-chat Artifacts switch never carries into a fresh chat
    if (window.Constellation && window.Constellation.artifacts) window.Constellation.artifacts.sweep();
    if (window.Constellation && window.Constellation.blackhole) window.Constellation.blackhole.sweep();   // a new chat: the branch never happened
    pendingFiles = [];
    lastRequest = null;   // the inspector shows per-chat sends; switching chats clears it
    lastUsageCache = null;   // cache accounting is per-chat too
    renderChips();
    messagesEl.replaceChildren();
    const hint = document.createElement('div');
    hint.className = 'empty-hint';
    const t = document.createElement('div'); t.className = 'empty-hint-title'; t.textContent = 'The sky is quiet.';
    const s = document.createElement('div'); s.className = 'empty-hint-sub'; s.textContent = 'Write something to begin.';
    hint.appendChild(t); hint.appendChild(s);
    messagesEl.appendChild(hint);
    setStatus('connected', 'ok');
    if (window.Constellation.mood) window.Constellation.mood.apply('neutral', true);   // a new chat starts under a neutral sky
    updateContextMeter();
    updateReadProgress();
  }

  // Load a saved chat. Its own system + project instructions are restored first, so the system
  // message reflects THIS chat (not whichever chat was loaded last).
  // Load a saved chat. The DOM swap runs inside a View Transition so the old thread dissolves into
  // the new one (a real crossfade, not a dip-to-black). Per-message auto-scroll is suppressed during
  // the bulk render so there's no vertical snap; we land once at the latest message.
  function loadSession(msgs, system, project, gen, incomingUsage, systemFiles, projectFiles, character, projectFence, cardBlk, personaBlk, cRe, cAt) {
    // A switch aborts any in-flight stream belonging to the OLD chat: cancel the wire,
    // unlock the composer immediately for the new chat, and let the origin-generation
    // guard discard the superseded stream's callbacks (no error toast, no cross-chat
    // contamination — a late reply can never land in or persist into the new conversation).
    if (busy) { cancelStream(); busy = false; restoreSendBtn(); }
    sessionGen++;
    cardBlock = typeof cardBlk === 'string' ? cardBlk : null;
    personaBlock = typeof personaBlk === 'string' ? personaBlk : null;
    cardReinject = Math.max(0, Math.min(12, parseInt(cRe, 10) || 0));
    cardReinjectAt = Math.max(0, Math.min(1000000, parseInt(cAt, 10) || 0));
    if (system !== undefined || project !== undefined) setPrompts({ roleplay: system, project, systemFiles, projectFiles, projectFenceTag: projectFence, cardReinject, cardReinjectAt });
    if (gen) setOptions(gen);   // restore THIS chat's generation settings
    const swap = () => {
      reset();
      opts.artifacts = !!(gen && gen.artifacts);   // this chat's own Artifacts switch
      if (window.Constellation && window.Constellation.artifacts) window.Constellation.artifacts.optionsChanged();
      // Cast chats (and only cast chats) get send-time macros — a chat started from a card
      // opted into the engine; everything else must relay macro SYNTAX verbatim (changelogs,
      // prompt examples, documentation) without the dice rolling behind the reader's back.
      currentCharacter = character || null;
      opts.castMacros = !!character;
      usage = incomingUsage || { tokens: 0, requests: 0 };   // restore this chat's cumulative usage
      bulkScroll = true;
      const turns = (msgs || []).filter((m) => m.role === 'user' || m.role === 'assistant')
        .map((m) => ({ role: m.role, content: m.content, files: m.files, reasoning: m.reasoning, lore: m.lore, edited: m.edited, orig: m.orig, rOrig: m.rOrig, variants: m.variants, vActive: m.vActive, model: m.model }));
      conversation = [{ role: 'system', content: compose.buildSystem({ roleplayPrompt: roleplayPrompt, systemFiles: systemFiles, projectFiles: projectFiles, immersion: opts.immersion, paneTeach: opts.paneTeach }) }].concat(turns);
      for (const m of turns) {
        // One bad message must never eat the rest of the chat: the view-transition wrapper
        // swallows exceptions from this loop, so a mid-list throw rendered truncated chats
        // with no visible error (v0.11.5's eyeSvg bug did exactly that). Render on; the
        // message stays in the conversation either way.
        try {
          const r = addMessage(m.role, m.content, m.files, m.reasoning, m.lore, { edited: m.edited, model: m.model });
          if (m.role === 'assistant' && Array.isArray(m.variants) && m.variants.length > 1 && r && r.el) sculpt.renderVariantNav(r.el);
        } catch (e) { console.warn('[constellation] message render failed (kept in context):', e && e.message || e); }
      }
      bulkScroll = false;
      scrollToBottom();           // land at the latest message in one move (no top→bottom snap)
      updateJumpBtn(); updateReadProgress();
      setStatus('connected', 'ok');
      updateContextMeter();
      refreshBookmarkGlyphs();    // restore ☆/★ on this chat's bookmarked messages
      if (window.Constellation.mood) window.Constellation.mood.assess(turns.slice(-3).map(function (m) { return m.content || ''; }).join(' '));   // sky remembers the tone you left on
    };
    if (document.startViewTransition) document.startViewTransition(swap);   // crossfade where supported
    else swap();                                                             // plain instant swap fallback
  }

  // The active chat's instructions — Settings reads these so the editors show what THIS chat uses.
  function getPrompts() { return { roleplay: roleplayPrompt, project: projectInstructions, systemFiles, projectFiles, projectFenceTag, cardReinject, cardReinjectAt }; }

  // The active chat's generation settings — Settings reads these so they reflect THIS chat.
  function getOptions() { return Object.assign({}, opts); }

  // The per-chat gen bundle that gets persisted with the session. ONLY the model is per-chat —
  // freezing thinking/effort/etc here meant Settings changes silently never reached existing
  // chats (chats stuck on a stale effort was the "thinking got shorter" bug).
  function genSnapshot() {
    // Full generation settings persist per chat (this used to carry only the model — the
    // documented restore never actually survived a reload). provider = the chat's route.
    return { artifacts: !!opts.artifacts, model: opts.model, provider: opts.provider || '', chronicleModel: opts.chronicleModel || '', chronicleProvider: opts.chronicleProvider || '', temperature: opts.temperature, topP: opts.topP, maxTokens: opts.maxTokens, thinking: !!opts.thinking, reasoningEffort: opts.reasoningEffort, streamCps: opts.streamCps, contextWindow: opts.contextWindow, preservedThinking: opts.preservedThinking, sendAttachments: opts.sendAttachments };
  }

  // Persist the current chat (messages + instructions + settings) now — used when you edit
  // instructions or generation in Settings without sending a new message. The per-chat
  // restoration fields ride along: dropping them (as the module split once did) meant every
  // autosave silently wiped projectFence/cardBlock/personaBlock/cardReinject from disk and
  // cast chats lost their re-injection depth after the first send.
  function persist() {
    if (conversation.length > 1 && window.Constellation && window.Constellation.sessions) {
      window.Constellation.sessions.saveCurrent(conversation.slice(1), roleplayPrompt, projectInstructions, genSnapshot(), usage, systemFiles, projectFiles, projectFenceTag, cardBlock, personaBlock, cardReinject, cardReinjectAt);
    }
  }

  // The recent conversation as plain {role, content} pairs — the Chronicle distills these.
  function recentMessages(n) {
    return conversation.filter(function (m) { return m.role !== 'system'; }).slice(-(n || 200)).map(function (m) { return { role: m.role, content: m.content || '' }; });
  }

  // Restore / clear the composer draft (used when switching chats).
  function setDraft(text) {
    inputEl.value = text || '';
    autoGrow();
  }
  // Jump to the first message containing a search hit and flash it.
  // Prose is displayed with curly quotes; a search typed with straight ones must still find it.
  const searchKey = (s) => String(s || '').replace(/[\u201C\u201D]/g, '"').replace(/[\u2018\u2019]/g, "'").toLowerCase();
  function scrollToMatch(q) {
    const query = searchKey(q).trim();
    if (!query) return;
    for (const el of Array.from(messagesEl.querySelectorAll('.msg:not(.ghost)'))) {
      const body = el.querySelector('.body');
      if (body && searchKey(body.textContent).includes(query)) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        el.classList.add('match-flash');
        setTimeout(() => el.classList.remove('match-flash'), 1600);
        return;
      }
    }
  }

  return { init, rerenderAllBodies, proseText, setPrompts, getPrompts, getOptions, getLastRequest: () => lastRequest, persist, setOptions, setActiveLore, setPhraseBans, setDraft, scrollToMatch, scrollToMessage, refreshBookmarkGlyphs, reset, loadSession, recentMessages, getState, testRetrieve, testBans, dryRun, applyDialogue, loreBench, displayFiltersRules, toggleDisplayFilter, reloadDisplayFilters, renderBodyHTML, enhanceCodeBlocks, attachFiles: (files) => handleFiles(files), testCompose: (list) => { const o = Object.assign({}, opts); if (window.Constellation && Constellation.artifacts && Constellation.artifacts.enabled()) o.tailBlocks = Constellation.artifacts.tailBlocks(); return compose.toApiMessages(o, projectInstructions, null, list || conversation); } };   // bare call = the live conversation (probe convention)
})();
