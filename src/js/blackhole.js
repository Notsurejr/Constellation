// Black hole: a branch of the chat that never happens, inside the chat window itself. Turn it
// on and the story stays where it is; what you write goes in under a line that says it is not
// saved, the model answers with the story in front of it, and turning it off takes all of that
// away. Nothing is stored, nothing joins the story's context, and the thread is gone when the
// story moves on, the chat changes or the app restarts. Each send is the story as it was last
// sent, then the lines of the thread, exactly as typed (compose.ghostStory, compose.ghostTurn).
var Constellation = window.Constellation || (window.Constellation = {});

Constellation.blackhole = (function () {
  const PLACEHOLDER = 'Write anything. It falls in and never gets out.';
  const thread = [];        // [{ text, reply, reasoning, model, error }]
  let active = false;
  let busy = false;
  let requestId = null;
  let lastMessages = null;  // the request of the last send, for the curious and for tests
  let level = null;         // the thread's own thinking level; until it is changed, the chat's
  let H = null;             // hooks from the chat
  let storyDraft = '';      // the prompt box's draft for the story, put back when the mode ends
  let ghostDraft = '';      // what was typed in the Black hole and not sent
  let storyPlaceholder = '';
  let gen = 0;              // bumped when the thread is emptied: a reply still coming is gone with it

  function $(id) { return document.getElementById(id); }
  function chars(msgs) { return msgs.reduce((n, m) => n + String(typeof m.content === 'string' ? m.content : JSON.stringify(m.content || '')).length, 0); }
  function opts() { return H && H.getOpts ? H.getOpts() : {}; }
  function toast(text) { if (window.Constellation && window.Constellation.toast) window.Constellation.toast(text, 5000); }

  // The story each send carries (compose.ghostStory decides where it ends): what was last sent
  // comes first exactly as it went out, because the provider has it cached, and the reply that
  // came back after it is added so the model sees what it just wrote. With no last request to
  // reuse, the story is what a send would carry now.
  function story() {
    const chat = window.Constellation.chat;
    const last = chat && chat.getLastRequest ? chat.getLastRequest() : null;
    const live = chat && chat.testCompose ? chat.testCompose() : [];
    if (last && Array.isArray(last.messages) && last.messages.length) {
      return { messages: Constellation.compose.ghostStory(last.messages, live), exact: true };
    }
    return { messages: Constellation.compose.ghostStory(null, Constellation.compose.trimForApi(opts().contextWindow, live)), exact: false };
  }

  function on() { return active; }
  function levelValue() {
    if (level) return level;
    const o = opts();
    return o.thinking ? (o.reasoningEffort || 'max') : 'off';
  }
  function setLevel(v) { level = String(v || 'off'); if (H && H.syncThinking) H.syncThinking(); }
  // About how many tokens the next send will carry: the story and the thread so far.
  function estimate() {
    if (!active || !H) return 0;
    return Math.ceil((chars(story().messages) + thread.reduce((n, t) => n + (t.text || '').length + (t.reply || '').length, 0)) / 4);
  }
  function setStop(on) { if (H && H.stopButton) H.stopButton(on); }
  function setButton(on) {
    const b = $('blackholeBtn');
    if (!b) return;
    b.classList.toggle('on', on);
    if (on) b.setAttribute('aria-pressed', 'true'); else b.removeAttribute('aria-pressed');
    b.title = on ? 'Black hole is on: nothing written here is saved. Click to leave.' : 'Black hole \u2014 a branch of this chat that never happens, right here in the chat. Nothing written in it is saved';
  }
  function forgetDom() {
    const box = H && H.messagesEl ? H.messagesEl() : null;
    if (box) Array.from(box.querySelectorAll('.msg.ghost, .bh-edge')).forEach((el) => el.remove());
  }

  function enter() {
    if (active || !H) return;
    if (H.busy && H.busy()) { toast('Wait for the reply to finish.'); return; }
    active = true;
    document.body.classList.add('bh-mode');
    setButton(true);
    const input = $('input');
    if (input) {
      storyDraft = input.value; storyPlaceholder = input.placeholder;
      input.value = ghostDraft; input.placeholder = PLACEHOLDER;
      if (H && H.grow) H.grow();
    }
    if (window.Constellation.blackholesky) window.Constellation.blackholesky.start();
    renderThread();
    if (H.meter) H.meter();
    if (H.syncThinking) H.syncThinking();
    if (input) input.focus();
  }

  function leave() {
    if (!active) return;
    active = false;
    cancel();   // a reply still coming is stopped; what arrived stays in the thread
    document.body.classList.remove('bh-mode');
    setButton(false);
    const input = $('input');
    if (input) {
      ghostDraft = input.value;
      input.value = storyDraft;
      input.placeholder = storyPlaceholder || 'Write here\u2026 (Enter to send, Shift+Enter for a new line)';
      if (H && H.grow) H.grow();
    }
    forgetDom();
    if (window.Constellation.blackholesky) window.Constellation.blackholesky.stop();
    if (H.meter) H.meter();
    if (H.syncThinking) H.syncThinking();
  }
  function toggle() { if (active) leave(); else enter(); }

  function cancel() {
    if (requestId && window.api && window.api.cancelStream) { try { window.api.cancelStream(requestId); } catch (e) { /* already over */ } }
    requestId = null;
  }

  function clearThread() {
    gen++;   // a reply still coming belongs to a thread that no longer exists
    cancel();
    thread.length = 0;
    lastMessages = null;
    busy = false;
    setStop(false);
    if (active) renderThread();
    if (H && H.meter) H.meter();
  }
  // The story got a send: this branch is over.
  function storyMoved() { leave(); clearThread(); }
  // The chat changed, or a new chat began: this branch never happened.
  function sweep() { storyMoved(); }

  function appendTurn(t) {
    H.addMessage('user', t.text, null, null, null, { ghost: true });
    const r = H.addMessage('assistant', t.reply || '', null, t.reasoning, null, { ghost: true, model: t.model });
    if (t.error) { const e = document.createElement('div'); e.className = 'bh-error'; e.textContent = t.error; r.el.appendChild(e); }
    return r;
  }
  function emptyButton() {
    const clear = document.createElement('button');
    clear.type = 'button'; clear.className = 'bh-clear'; clear.textContent = 'Empty'; clear.title = 'Empty the Black hole';
    clear.addEventListener('click', () => { if (thread.length) clearThread(); });
    return clear;
  }
  // The line offers Empty as soon as there is something to empty.
  function ensureEmptyButton() {
    const box = H && H.messagesEl ? H.messagesEl() : null;
    const edge = box ? box.querySelector('.bh-edge') : null;
    if (edge && thread.length && !edge.querySelector('.bh-clear')) edge.appendChild(emptyButton());
  }
  // The whole thread, under a line that says it is not saved. Only the Black hole's own
  // messages are touched: the story's stay exactly as they are.
  function renderThread() {
    if (!H) return;
    forgetDom();
    if (!active) return;
    const box = H.messagesEl();
    if (!box) return;
    const edge = document.createElement('div');
    edge.className = 'bh-edge';
    edge.appendChild(document.createTextNode('Black hole \u00B7 not saved'));
    edge.appendChild(document.createElement('i'));
    if (thread.length) edge.appendChild(emptyButton());
    box.appendChild(edge);
    thread.forEach(appendTurn);
  }

  // A line from the prompt box. It goes out exactly as typed; nothing is added to it.
  function sendFromBox() {
    const input = $('input');
    const text = input ? input.value.trim() : '';
    if (!text || busy || !active || !H) return;
    if (H.pendingFiles && H.pendingFiles()) { toast('The Black hole takes words only. Send or remove the attachments first.'); return; }   // the hook counts the files waiting for the story
    const o = opts();
    const lv = levelValue();
    const messages = Constellation.compose.ghostTurn(story().messages, thread, text);
    const entry = { text, reply: '', reasoning: '', model: o.model, live: true };
    thread.push(entry);
    lastMessages = messages;
    ghostDraft = '';
    input.value = '';
    if (H && H.grow) H.grow();
    const r = appendTurn(entry);
    ensureEmptyButton();
    r.body.classList.add('caret');
    busy = true;
    setStop(true);
    if (H.meter) H.meter();
    H.scrollToBottom();
    const myGen = gen;
    let buf = '', think = '', raf = null, last = 0, shown = 0;
    const rate = Number(o.streamCps) > 0 ? Number(o.streamCps) : Infinity;   // words a second, like the chat
    // The reply shows at the chat's own pace, and follows only a reader who is at the bottom.
    const paint = (ts) => {
      raf = null;
      if (gen !== myGen) return;
      if (isFinite(rate)) { if (last) shown = Math.min(buf.length, shown + rate * Math.min(0.05, (ts - last) / 1000)); last = ts; } else shown = buf.length;
      const stick = H.atBottom();
      if (shown) r.body.innerHTML = H.renderBodyHTML(buf.slice(0, Math.floor(shown)), { streaming: true });
      if (stick) H.scrollToBottom();
      if (shown < buf.length) raf = requestAnimationFrame(paint);
    };
    const kick = () => { if (!raf && gen === myGen) raf = requestAnimationFrame(paint); };
    const finish = () => {
      if (raf) cancelAnimationFrame(raf);
      raf = null;
      if (gen !== myGen) return;   // the thread was emptied under us: this turn is already gone
      entry.reply = buf; entry.reasoning = think; entry.live = false;
      busy = false; requestId = null;
      setStop(false);
      r.body.classList.remove('caret');
      r.body.innerHTML = buf ? H.renderBodyHTML(H.applyPhraseBans(buf)) : '';
      H.enhanceCodeBlocks(r.body);
      if (H.updateMeta) H.updateMeta(r.el.querySelector('.msg-meta'), H.proseText(r.body), false, o.model);
      if (r.thinkDetails) r.thinkDetails.open = false;   // folds once the words arrive
      if (H.updateJumpBtn) H.updateJumpBtn();
      if (H.meter) H.meter();
    };
    // The thinking level is the thread's own: the story's settings are not touched.
    requestId = window.api.chatStream(messages, Object.assign({}, o, { thinking: lv !== 'off', reasoningEffort: lv === 'off' ? 'max' : lv }), {
      onThink: (d) => {
        const stick = H.atBottom();
        think += d;
        if (r.thinkDetails) {
          r.thinkDetails.hidden = false; r.thinkDetails.open = true;   // reasoning shows while it streams
          if (r.thinkBody) r.thinkBody.textContent = think;
        }
        if (stick) H.scrollToBottom();
      },
      onChunk: (d) => { buf += d; kick(); },
      onDone: (full) => { if (full) buf = full; finish(); },
      onError: (message) => { entry.error = String(message || 'The model could not be reached.'); finish(); renderThread(); },
    });
  }

  function init(hooks) {
    H = hooks || H;
    const b = $('blackholeBtn');
    if (b && !b.__blackhole) { b.__blackhole = true; b.addEventListener('click', toggle); }
  }

  return {
    init: init, on: on, busy: () => busy, enter: enter, leave: leave, toggle: toggle,
    clear: clearThread, sweep: sweep, storyMoved: storyMoved, sendFromBox: sendFromBox, cancel: cancel,
    thread: () => thread.slice(), lastRequest: () => lastMessages,
    levelValue: levelValue, setLevel: setLevel, estimate: estimate,
  };
})();
