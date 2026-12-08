// Black hole: a branch of the chat that never happened. Write anything here and the model
// answers with the story in front of it, read-only. Nothing is saved, nothing joins the story's
// context, and the thread is gone when the app restarts or the chat changes.
// Each turn sends the story exactly as it was last sent (so the provider's cache serves it
// again), then the ghost exchange so far, then the new line (compose.ghostTurn).
var Constellation = window.Constellation || (window.Constellation = {});

Constellation.blackhole = (function () {
  const thread = [];        // [{ text, reply, reasoning, model, error, live }]
  let busy = false;
  let requestId = null;
  let lastMessages = null;  // the request of the last turn, for the curious and for tests
  let gen = 0;              // bumped when the chat changes: a stream still running belongs to the old chat

  function $(id) { return document.getElementById(id); }
  function isOpen() { const ov = $('blackholeOverlay'); return !!(ov && ov.classList.contains('open')); }
  function opts() { return (Constellation.chat && Constellation.chat.getOptions) ? Constellation.chat.getOptions() : {}; }
  function chars(msgs) { return msgs.reduce((n, m) => n + String(typeof m.content === 'string' ? m.content : JSON.stringify(m.content || '')).length, 0); }
  function roughly(n) { const t = Math.ceil(n / 4); return t >= 1000 ? (t / 1000).toFixed(1) + 'k' : String(t); }

  // The story for reference (compose.ghostStory decides where it ends): what was last sent comes
  // first exactly as it went out, because the provider has it cached, and the reply that came
  // back after it is added so the model sees what it just wrote. With no last request to reuse,
  // the story is what a send would carry now.
  function story() {
    const chat = window.Constellation.chat;
    const last = chat && chat.getLastRequest ? chat.getLastRequest() : null;
    const live = chat && chat.testCompose ? chat.testCompose() : [];
    if (last && Array.isArray(last.messages) && last.messages.length) {
      return { messages: Constellation.compose.ghostStory(last.messages, live), exact: true };
    }
    return { messages: Constellation.compose.ghostStory(null, Constellation.compose.trimForApi(opts().contextWindow, live)), exact: false };
  }

  function label(text, cls) { const e = document.createElement('div'); e.className = cls; e.textContent = text; return e; }
  function emptyEl() {
    const e = document.createElement('div');
    e.className = 'bh-empty';
    e.textContent = 'Nothing has fallen in yet. Write anything: an idea, a question, a line you are unsure about.';
    return e;
  }
  function turnEl(t, at) {
    const turn = document.createElement('div');
    turn.className = 'bh-turn';
    turn.dataset.turn = String(at);
    const author = document.createElement('div');
    author.className = 'bh-entry author';
    author.appendChild(label('You', 'bh-label'));
    const tx = document.createElement('div'); tx.className = 'bh-text'; tx.textContent = t.text; author.appendChild(tx);
    turn.appendChild(author);
    const model = document.createElement('div');
    model.className = 'bh-entry model';
    model.appendChild(label(t.model || 'model', 'bh-label model'));
    if (t.reasoning) {
      const d = document.createElement('details');
      d.className = 'think-block bh-think';
      if (t.live && !t.reply) d.open = true;   // reasoning shows while it streams, then folds
      const sum = document.createElement('summary');
      const sl = document.createElement('span'); sl.className = 'think-lbl'; sl.textContent = 'Thinking'; sum.appendChild(sl);
      d.appendChild(sum);
      const tb = document.createElement('div'); tb.className = 'think-body'; tb.textContent = t.reasoning; d.appendChild(tb);
      model.appendChild(d);
    }
    // The reply is a real message element, so it is set like a reply in the chat; #bhThread takes
    // the card chrome off it (the turn's own card is the surface).
    const prose = document.createElement('div');
    prose.className = 'msg assistant bh-prose';
    const body = document.createElement('div');
    body.className = 'body md' + (t.live ? ' caret' : '');
    body.innerHTML = t.reply && Constellation.chat && Constellation.chat.renderBodyHTML ? Constellation.chat.renderBodyHTML(t.reply, { streaming: !!t.live }) : '';
    if (body.innerHTML && Constellation.chat && Constellation.chat.enhanceCodeBlocks) Constellation.chat.enhanceCodeBlocks(body);
    prose.appendChild(body);
    model.appendChild(prose);
    if (t.error) model.appendChild(label(t.error, 'bh-error'));
    turn.appendChild(model);
    return turn;
  }
  function scroller() { const ov = $('blackholeOverlay'); return ov ? ov.querySelector('.panel-body') : null; }
  function nearBottom() { const s = scroller(); return !s || s.scrollHeight - s.scrollTop - s.clientHeight < 140; }
  // The whole thread, or only its last turn while one is streaming. The view follows the new
  // text only while the reader is already at the bottom.
  function render(follow, lastOnly) {
    const box = $('bhThread'); if (!box) return;
    const keep = follow && nearBottom();
    if (lastOnly && thread.length && box.children.length === thread.length && box.lastElementChild.classList.contains('bh-turn')) {
      box.replaceChild(turnEl(thread[thread.length - 1], thread.length - 1), box.lastElementChild);
    } else {
      const els = thread.length ? thread.map((t, i) => turnEl(t, i)) : [emptyEl()];
      box.replaceChildren.apply(box, els);
    }
    if (keep) { const s = scroller(); if (s) s.scrollTop = s.scrollHeight; }
  }
  function setBusy(on) {
    const b = $('bhSend'); if (!b) return;
    b.textContent = on ? 'Stop' : 'Send';
    b.classList.toggle('stop', on);
    b.title = on ? 'Stop the reply (what arrived so far is kept)' : 'Send (Enter)';
  }
  function updateCost() {
    const c = $('bhCost'); if (!c) return;
    const s = story();
    let text = 'Story: about ' + roughly(chars(s.messages)) + ' tokens (' + (s.exact ? 'as last sent, mostly cached' : 'assembled now') + ')';
    if (thread.length) text += ' / thread: about ' + roughly(thread.reduce((n, t) => n + (t.text || '').length + (t.reply || '').length, 0)) + ' tokens';
    c.textContent = text;
  }

  function send() {
    const input = $('bhInput');
    const text = input.value.trim();
    if (!text || busy) return;
    const o = opts();
    const level = ($('bhThinking') || {}).value || 'off';
    const messages = Constellation.compose.ghostTurn(story().messages, thread, text);
    const entry = { text, reply: '', reasoning: '', model: o.model, live: true };
    thread.push(entry);
    lastMessages = messages;
    input.value = '';
    busy = true;
    setBusy(true);
    render(true);
    updateCost();
    const myGen = gen;
    let buf = '', think = '', raf = null;
    const paint = () => { raf = null; if (gen !== myGen) return; entry.reply = buf; entry.reasoning = think; render(true, true); };
    const kick = () => { if (!raf) raf = requestAnimationFrame(paint); };
    const finish = () => {
      if (raf) cancelAnimationFrame(raf);
      raf = null;
      if (gen !== myGen) return;   // the chat changed under us: the turn is already gone
      entry.reply = buf; entry.reasoning = think; entry.live = false;
      busy = false; requestId = null;
      setBusy(false);
      render(true, true);
      updateCost();
    };
    // The thinking level is the thread's own: the story's settings are not touched.
    requestId = window.api.chatStream(messages, Object.assign({}, o, { thinking: level !== 'off', reasoningEffort: level === 'off' ? 'max' : level }), {
      onThink: (d) => { think += d; kick(); },
      onChunk: (d) => { buf += d; kick(); },
      onDone: (full) => { if (full) buf = full; finish(); },
      onError: (message) => { entry.error = String(message || 'The model could not be reached.'); finish(); },
    });
  }
  function cancel() {
    if (requestId && window.api && window.api.cancelStream) { try { window.api.cancelStream(requestId); } catch (e) { /* already over */ } }
    requestId = null;
  }

  function open() {
    const ov = $('blackholeOverlay'); if (!ov) return;
    ov.classList.add('open');
    render(false);
    updateCost();
    const s = scroller(); if (s) s.scrollTop = s.scrollHeight;
    const i = $('bhInput'); if (i) i.focus();
  }
  function close() { const ov = $('blackholeOverlay'); if (ov) ov.classList.remove('open'); }
  function clear() {
    gen++;   // a stream still running belongs to a thread that no longer exists
    cancel();
    thread.length = 0;
    lastMessages = null;
    busy = false;
    setBusy(false);
    render(false);
    updateCost();
  }
  // The chat changed, or a new chat began: this branch never happened.
  function sweep() { clear(); }

  function init() {
    const b = $('blackholeBtn'); if (!b) return;
    b.addEventListener('click', open);
    if ($('blackholeClose')) $('blackholeClose').addEventListener('click', close);
    const ov = $('blackholeOverlay');
    ov.addEventListener('mousedown', (e) => { if (e.target === ov) close(); });   // click the backdrop to close
    $('bhSend').addEventListener('click', () => { if (busy) cancel(); else send(); });
    $('bhClear').addEventListener('click', () => { if (thread.length) clear(); });
    const input = $('bhInput');
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); }
    });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && isOpen()) close(); });
  }

  return { init, open, close, sweep, clear, busy: () => busy, thread: () => thread.slice(), lastRequest: () => lastMessages };
})();
