// Artifact pane demo - behaviour. Standalone: it touches nothing but this page.
// All chat text and both sample pages are synthetic, written for this demo.
(function () {
  'use strict';

  var GLYPH = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="4.5" width="17" height="15" rx="2"/><path d="M3.5 9h17"/><path d="M7 6.8h.01M9.4 6.8h.01"/></svg>';
  var NOTE_GLYPH = GLYPH.replace('<svg ', '<svg width="12" height="12" ');
  var EXPAND_GLYPH = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7"/></svg>';

  // ---- a still sky, so the page sits on the same black as the app ----
  (function sky() {
    var c = document.getElementById('starfield');
    function draw() {
      var dpr = window.devicePixelRatio || 1;
      c.width = Math.round(window.innerWidth * dpr);
      c.height = Math.round(window.innerHeight * dpr);
      var g = c.getContext('2d');
      var n = Math.round(window.innerWidth * window.innerHeight * 0.00032);
      for (var i = 0; i < n; i++) {
        g.globalAlpha = 0.25 + Math.random() * 0.65;
        g.fillStyle = Math.random() < 0.75 ? '#ffffff' : '#bed2ff';
        g.beginPath();
        g.arc(Math.random() * c.width, Math.random() * c.height, (0.35 + Math.random() * 0.9) * dpr, 0, 6.2832);
        g.fill();
      }
      g.globalAlpha = 1;
    }
    draw();
    window.addEventListener('resize', draw);
  })();

  // ---- the pages the "model" wrote. They are measured below, so every number on screen agrees ----
  var PAGE_STYLE = [
    '<style>',
    '  :root { --sky1:#2b1d3a; --sky2:#c9693f; --ink:#f4e9d8; --brass:#e0a84a; }',
    '  body.night { --sky1:#070a18; --sky2:#1b2340; }',
    '  * { box-sizing: border-box; }',
    '  body { margin:0; min-height:100vh; font:16px/1.5 Georgia, serif; color:var(--ink); background:linear-gradient(180deg, var(--sky1), var(--sky2) 70%, #1a1017); transition:background 1.2s ease; }',
    '  header { display:flex; justify-content:space-between; align-items:baseline; padding:22px 28px 0; }',
    '  h1 { margin:0; font-weight:400; font-size:26px; letter-spacing:.02em; }',
    '  h2 { margin:0 0 8px; font-weight:400; font-size:14px; letter-spacing:.14em; text-transform:uppercase; opacity:.8; }',
    '  button { font:inherit; color:var(--ink); background:transparent; border:1px solid rgba(244,233,216,.4); border-radius:999px; padding:4px 14px; cursor:pointer; }',
    '  button:hover { border-color:var(--brass); }',
    '  svg { display:block; width:100%; height:auto; }',
    '  .glow { filter:blur(14px); opacity:.55; transition:opacity 1.2s; }',
    '  body.night .glow { opacity:.95; }',
    '  .lamps circle { fill:var(--brass); }',
    '  main { display:grid; grid-template-columns:1fr 1fr; gap:18px; padding:0 28px 28px; }',
    '  ul { list-style:none; margin:0; padding:0; }',
    '  li { display:flex; justify-content:space-between; gap:16px; padding:7px 10px; border-radius:8px; }',
    '  #wares li { cursor:pointer; }',
    '  #wares li:hover { background:rgba(224,168,74,.14); }',
    '  #basket { border-left:1px solid rgba(244,233,216,.25); padding-left:18px; }',
    '  #total { margin:10px 0 0; opacity:.8; }',
    '  #tip { position:fixed; pointer-events:none; background:#140d1c; color:var(--ink); padding:4px 9px; border-radius:6px; font-size:13px; opacity:0; transition:opacity .15s; }',
    '  @media (max-width: 640px) { main { grid-template-columns:1fr; } }',
    '</style>'
  ].join('\n');
  var PAGE_SCENE = [
    '<svg viewBox="0 0 720 220" role="img" aria-label="A market stall with three brass lamps">',
    '  <defs><filter id="soft"><feGaussianBlur stdDeviation="10"/></filter></defs>',
    '  <g class="glow" filter="url(#soft)"><circle cx="230" cy="86" r="26" fill="#e0a84a"/><circle cx="360" cy="70" r="30" fill="#e0a84a"/><circle cx="490" cy="88" r="26" fill="#e0a84a"/></g>',
    '  <path d="M130 110 L590 110 L560 60 L160 60 Z" fill="#8a2f2a"/>',
    '  <path d="M175 110 L205 60 M250 110 L280 60 M325 110 L355 60 M400 110 L430 60 M475 110 L505 60 M550 110 L575 68" stroke="#e9d6b8" stroke-width="14"/>',
    '  <rect x="150" y="150" width="420" height="60" rx="4" fill="#3a2620"/>',
    '  <rect x="150" y="142" width="420" height="10" fill="#5a3a2c"/>',
    '  <path d="M230 79 V40 M360 62 V30 M490 81 V42" stroke="#e0a84a" stroke-width="1.5"/>',
    '  <g class="lamps"><circle cx="230" cy="86" r="7"/><circle cx="360" cy="70" r="8"/><circle cx="490" cy="88" r="7"/></g>',
    '</svg>'
  ].join('\n');
  var PAGE_WARES = [
    '<section>',
    '  <h2>Wares</h2>',
    '  <ul id="wares">',
    '    <li data-name="Brass lamp" data-price="12" data-note="Wick trimmed, oil filled, good for nine nights."><span>Brass lamp</span><span>12 marks</span></li>',
    '    <li data-name="Spiced cordial" data-price="4" data-note="Warms the hands before it warms the stomach."><span>Spiced cordial</span><span>4 marks</span></li>',
    '    <li data-name="Tarred rope" data-price="6" data-note="Ten fathoms; holds in a gale, smells of the harbor."><span>Tarred rope</span><span>6 marks</span></li>',
    '    <li data-name="Tin whistle" data-price="3" data-note="Bent, but it still finds the low note."><span>Tin whistle</span><span>3 marks</span></li>',
    '  </ul>',
    '</section>'
  ].join('\n');
  var PAGE_LEDGER = [
    '<section id="basket">',
    '  <h2>Sera&rsquo;s basket</h2>',
    '  <ul id="picked"></ul>',
    '  <p id="total">Nothing yet &mdash; tap a ware to add it.</p>',
    '</section>'
  ].join('\n');
  var PAGE_JS = [
    "  (function () {",
    "    var toggle = document.getElementById('toggle');",
    "    toggle.addEventListener('click', function () {",
    "      var night = document.body.classList.toggle('night');",
    "      toggle.textContent = night ? 'Dusk' : 'Night';",
    "    });",
    "    var tip = document.getElementById('tip');",
    "    document.addEventListener('mousemove', function (e) {",
    "      var li = e.target.closest ? e.target.closest('#wares li') : null;",
    "      if (li) {",
    "        tip.textContent = li.dataset.note;",
    "        tip.style.opacity = 1;",
    "        tip.style.left = (e.clientX + 14) + 'px';",
    "        tip.style.top = (e.clientY + 14) + 'px';",
    "      } else { tip.style.opacity = 0; }",
    "    });",
    "  })();"
  ].join('\n');
  var PAGE_LEDGER_JS = [
    "  (function () {",
    "    var total = 0, count = 0, picked = document.getElementById('picked');",
    "    document.querySelectorAll('#wares li').forEach(function (li) {",
    "      li.addEventListener('click', function () {",
    "        total += Number(li.dataset.price);",
    "        count += 1;",
    "        var item = document.createElement('li');",
    "        item.innerHTML = '<span>' + li.dataset.name + '</span><span>' + li.dataset.price + ' marks</span>';",
    "        picked.appendChild(item);",
    "        document.getElementById('total').innerHTML = count + (count === 1 ? ' item' : ' items') + ' &middot; ' + total + ' marks';",
    "      });",
    "    });",
    "  })();"
  ].join('\n');
  var PAGE_SIZE_JS = [
    "  (function () {",
    "    function report() { parent.postMessage({ id: 'artifact-size', h: document.documentElement.scrollHeight }, '*'); }",
    "    window.addEventListener('load', report);",
    "    window.addEventListener('resize', report);",
    "    setTimeout(report, 300);",
    "  })();"
  ].join('\n');
  function page(withLedger) {
    var parts = [
      '<!doctype html>',
      '<html lang="en">',
      '<head>',
      '<meta charset="utf-8">',
      '<title>Market stall at dusk</title>',
      PAGE_STYLE,
      '</head>',
      '<body>',
      '<header><h1>Market stall at dusk</h1><button id="toggle" type="button">Night</button></header>',
      PAGE_SCENE,
      '<main>',
      PAGE_WARES
    ];
    if (withLedger) parts.push(PAGE_LEDGER);
    parts.push('</main>', '<div id="tip"></div>', '<script>', PAGE_JS, PAGE_SIZE_JS);
    if (withLedger) parts.push(PAGE_LEDGER_JS);
    parts.push('<\/script>', '</body>', '</html>');
    return parts.join('\n');
  }

  var ART = {
    v1: { id: 'v1', title: 'Market stall at dusk', code: page(false), version: 1, total: 2, turn: 2 },
    v2: { id: 'v2', title: 'Market stall at dusk', code: page(true), version: 2, total: 2, turn: 4 }
  };
  Object.keys(ART).forEach(function (k) {
    var a = ART[k];
    var tokens = Math.ceil(a.code.length / 4);
    a.m = { lines: a.code.split('\n').length, tokens: tokens, label: tokens >= 1000 ? (tokens / 1000).toFixed(1) + 'k' : String(tokens) };
  });

  // ---- demo state ----
  var S = { look: 'render', switchMode: 'chat', master: true, chatOn: true, oneShot: false, armed: {}, openId: null, tab: 'preview' };

  function el(tag, cls, html) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html != null) e.innerHTML = html;
    return e;
  }
  function $(id) { return document.getElementById(id); }
  function openOverlay(id) { $(id).classList.add('open'); }
  function closeOverlay(id) { $(id).classList.remove('open'); }
  function toast(text) {
    var t = el('div', 'demo-toast');
    t.textContent = text;
    document.body.appendChild(t);
    setTimeout(function () { t.remove(); }, 3600);
  }
  function noteIsOn() { return S.master && (S.switchMode === 'chat' ? S.chatOn : S.oneShot); }

  // ---- the chat column (built the way chat.js builds it: head, window, body, meta) ----
  var messagesEl = $('messages');
  function actionBtn(action, html) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'msg-action';
    b.dataset.action = action;
    b.innerHTML = html;
    return b;
  }
  function card(a, writing) {
    var c = el('div', 'artifact-card' + (writing ? ' writing' : ''));
    c.dataset.id = a.id;
    var row = el('div', 'artifact-row');
    row.appendChild(el('span', 'artifact-glyph', GLYPH));
    var main = el('div', 'artifact-main');
    main.appendChild(el('div', 'artifact-title', a.title));
    var metaText = writing
      ? 'Writing the page &middot; <span class="artifact-lines">96</span> lines so far &middot; the code stays out of the reading column'
      : 'HTML &middot; ' + a.m.lines + ' lines &middot; ' + (a.total > 1 ? 'version ' + a.version + ' of ' + a.total + ' &middot; ' : '') + 'kept in this chat';
    main.appendChild(el('div', 'artifact-meta', metaText));
    row.appendChild(main);
    if (!writing) {
      var btns = el('div', 'artifact-btns');
      var open = el('button', 'artifact-btn primary', 'Open');
      var code = el('button', 'artifact-btn', 'Code');
      open.type = 'button';
      code.type = 'button';
      btns.appendChild(open);
      btns.appendChild(code);
      row.appendChild(btns);
    }
    c.appendChild(row);
    if (writing) {
      c.appendChild(el('div', 'artifact-progress'));
    } else {
      var lab = el('label', 'artifact-include');
      lab.dataset.id = a.id;
      lab.innerHTML = '<input type="checkbox" /><span>Include code in my next message</span><em class="artifact-tokens">&asymp; ' + a.m.label + ' tokens</em>';
      c.appendChild(lab);
    }
    return c;
  }
  function addMsg(role, mdText, after) {
    var m = el('div', 'msg ' + role);
    var head = el('div', 'msg-head');
    head.appendChild(el('div', 'role', '<span class="role-glyph">' + (role === 'user' ? '&#10023;' : '&#10022;') + '</span> ' + (role === 'user' ? 'You' : 'GLM')));
    var list = role === 'user' ? [['edit', '&#9998; Edit']] : [['regen', '&#8635; Retry'], ['sculpt', '&#9998; Sculpt']];
    list.push(['fork', '&#9282; Fork'], ['copy', '&#9112; Copy']);
    if (role !== 'user') list.push(['bookmark', '&#9734;']);
    var acts = el('div', 'msg-actions');
    list.forEach(function (p) { acts.appendChild(actionBtn(p[0], p[1])); });
    head.appendChild(acts);
    m.appendChild(head);
    var host = m;
    if (role === 'assistant') { host = el('div', 'rwindow'); m.appendChild(host); }
    var body = el('div', 'body md');
    body.innerHTML = Constellation.md.render(mdText);
    if (role === 'assistant') {
      var t = body.textContent.trim();
      var words = t ? t.split(/\s+/).filter(Boolean).length : 0;
      if (after) after(body);
      host.appendChild(body);
      m.appendChild(el('div', 'msg-meta', words + ' words &middot; ' + t.length + ' chars<span class="model-tag"> &middot; glm-5.4</span>'));
    } else {
      if (after) after(body);
      host.appendChild(body);
    }
    messagesEl.appendChild(m);
  }

  addMsg('user', 'Show me the market stall as a page &mdash; the one with the brass lamps.');
  addMsg('assistant', 'The stall leans into the wind at the end of Pier Nine, three brass lamps burning against the dark. "Here it is," she says, "as a page."', function (body) { mountSlot(body, ART.v1, false); });
  addMsg('user', 'Make the lamps warmer, and add a ledger of what Sera buys.');
  addMsg('assistant', 'Warm as banked coals now, and the ledger keeps itself as she chooses.', function (body) { mountSlot(body, ART.v2, false); });
  addMsg('assistant', 'The ledger fills line by line, each choice leaving its mark on the page.', function (body) { mountSlot(body, ART.v2, true); });
  messagesEl.scrollTop = messagesEl.scrollHeight;

  // The live line count on the card that is still being written.
  (function writingCount() {
    if (!document.querySelector('.artifact-lines')) return;
    var lines = 96;
    setInterval(function () {
      lines += 1;
      if (lines > ART.v2.m.lines + 24) lines = 61;
      document.querySelectorAll('.artifact-lines').forEach(function (s) { s.textContent = lines; });
    }, 260);
  })();

  // ---- the switch at the prompt box, and what the next send will carry ----
  function renderSwitch() {
    var sw = $('artSwitch');
    sw.hidden = !S.master;
    var on = S.switchMode === 'chat' && S.chatOn;
    var armed = S.switchMode === 'oneshot' && S.oneShot;
    sw.classList.toggle('on', on);
    sw.classList.toggle('armed', armed);
    var label = S.switchMode === 'chat' ? (S.chatOn ? 'Artifacts on' : 'Artifacts') : (S.oneShot ? 'Artifact &middot; next send' : 'Artifact');
    sw.innerHTML = GLYPH.replace('<svg ', '<svg width="15" height="15" ');
    sw.setAttribute('aria-pressed', String(on || armed));
    sw.title = !S.master ? 'Artifacts are off in Settings.'
      : S.switchMode === 'chat'
        ? (S.chatOn ? 'Artifacts are on for this chat. The model may write a page when you ask, and a short note about them rides along with each of your messages. Click to turn off.' : 'Artifacts are off for this chat: the model is never told they exist. Click to turn on.')
        : (S.oneShot ? 'Artifacts ride with your NEXT message only. Click to cancel.' : 'Tell the model about artifacts for your next message only. Nothing rides on other sends.');
  }
  function renderArmed() {
    var row = $('armRow');
    var ids = Object.keys(S.armed);
    row.innerHTML = '';
    row.hidden = ids.length === 0;
    if (ids.length) {
      row.appendChild(el('span', 'arm-lead', 'Sent with your next message:'));
      ids.forEach(function (id) {
        var a = ART[id];
        var chip = el('span', 'arm-chip', '<span>' + a.title + (a.total > 1 ? ' (v' + a.version + ')' : '') + '</span><em>&asymp; ' + a.m.label + ' tokens</em>');
        var x = el('button', '', '&times;');
        x.type = 'button';
        x.title = 'Do not send this code';
        x.dataset.unarm = id;
        chip.appendChild(x);
        row.appendChild(chip);
      });
    }
    document.querySelectorAll('.artifact-include[data-id]').forEach(function (c) {
      var box = c.querySelector('input');
      box.checked = !!S.armed[c.dataset.id];
      box.parentElement.classList.toggle('on', box.checked);
    });
  }
  function renderAll() { renderSwitch(); renderArmed(); }

  $('artSwitch').addEventListener('click', function () {
    if (S.switchMode === 'chat') S.chatOn = !S.chatOn; else S.oneShot = !S.oneShot;
    renderAll();
  });
  messagesEl.addEventListener('click', function (e) {
    var btn = e.target.closest('.artifact-btn');
    if (btn) {
      var c = btn.closest('.artifact-card');
      openDrawer(c.dataset.id, btn.classList.contains('primary') ? 'preview' : 'code');
      return;
    }
    var live = e.target.closest('.artifact-render:not(.writing)');
    if (live) openDrawer(live.dataset.id, 'preview', live);
  });
  messagesEl.addEventListener('change', function (e) {
    var box = e.target.closest('.artifact-include input');
    if (!box) return;
    var id = box.closest('[data-id]').dataset.id;
    if (box.checked) S.armed[id] = true; else delete S.armed[id];
    renderArmed();
  });
  $('armRow').addEventListener('click', function (e) {
    var x = e.target.closest('[data-unarm]');
    if (!x) return;
    delete S.armed[x.dataset.unarm];
    renderArmed();
  });
  function send() {
    var n = Object.keys(S.armed).length;
    var tokens = 0;
    Object.keys(S.armed).forEach(function (id) { tokens += ART[id].m.tokens; });
    S.armed = {};
    if (S.switchMode === 'oneshot') S.oneShot = false;
    $('input').value = '';
    renderAll();
    if (!n) { toast('Sent. No artifact code was included.'); return; }
    toast('Sent with the code of ' + n + ' artifact' + (n === 1 ? '' : 's') + ' (' + (tokens >= 1000 ? (tokens / 1000).toFixed(1) + 'k' : tokens) + ' tokens). It is not sent again unless you tick the card.');
  }
  $('send').addEventListener('click', send);
  $('input').addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); }
  });

  // ---- the preview drawer ----
  function setTab(tab) {
    S.tab = tab;
    $('segPreview').classList.toggle('active', tab === 'preview');
    $('segCode').classList.toggle('active', tab === 'code');
    $('artifactFrame').hidden = tab !== 'preview';
    $('artifactCodeWrap').hidden = tab !== 'code';
  }
  function openDrawer(id, tab, srcEl) {
    var a = ART[id] || ART.v2;
    S.openId = a.id;
    $('artifactTitle').textContent = a.title;
    $('artifactSub').innerHTML = 'HTML &middot; ' + a.m.lines + ' lines &middot; written in turn ' + a.turn + (a.total > 1 ? ' &middot; version ' + a.version + ' of ' + a.total : '') + ' &middot; kept in this chat';
    $('artifactVersion').innerHTML = Object.keys(ART).map(function (k) {
      return '<option value="' + k + '">Turn ' + ART[k].turn + ' &middot; version ' + ART[k].version + '</option>';
    }).join('');
    $('artifactVersion').value = a.id;
    $('artifactCost').innerHTML = '&asymp; ' + a.m.label + ' tokens when it was written &middot; one line on later sends';
    $('artifactFrame').srcdoc = a.code;
    $('artifactCode').textContent = a.code;
    setTab(tab || 'preview');
    openOverlay('artifactOverlay');
    expandFrom(document.querySelector('#artifactOverlay .settings-panel'), srcEl);
  }
  function closeDrawer() {
    $('artifactFrame').srcdoc = '';
    closeOverlay('artifactOverlay');
  }
  $('segPreview').addEventListener('click', function () { setTab('preview'); });
  $('segCode').addEventListener('click', function () { setTab('code'); });
  $('artifactVersion').addEventListener('change', function (e) { openDrawer(e.target.value, S.tab); });
  $('artifactClose').addEventListener('click', closeDrawer);
  $('artifactCloseFoot').addEventListener('click', closeDrawer);
  $('artifactCopy').addEventListener('click', function () {
    var code = ART[S.openId].code;
    var done = function () { toast('Code copied.'); };
    var fail = function () { toast('The clipboard is not available on a local demo page.'); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(code).then(done, fail);
    else fail();
  });
  $('artifactDownload').addEventListener('click', function () {
    var a = ART[S.openId];
    var url = URL.createObjectURL(new Blob([a.code], { type: 'text/html' }));
    var link = el('a');
    link.href = url;
    link.download = 'market-stall-v' + a.version + '.html';
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
  });

  // ---- "What was sent": the newest turn as a list of named blocks ----
  function block(nameHtml, sizeHtml, tagHtml, text, tail, open) {
    var b = el('div', 'request-block' + (tail ? ' tail' : ''));
    var head = el('div', 'request-block-head');
    head.appendChild(el('span', 'request-block-name', nameHtml));
    if (tagHtml) head.appendChild(el('span', 'request-block-tag', tagHtml));
    head.appendChild(el('span', 'request-block-size', sizeHtml));
    b.appendChild(head);
    if (text == null) return b;
    var d = document.createElement('details');
    if (open) d.open = true;
    var sum = document.createElement('summary');
    sum.textContent = 'Show the text';
    d.appendChild(sum);
    var pre = el('div', 'request-text');
    pre.textContent = text;
    d.appendChild(pre);
    b.appendChild(d);
    return b;
  }
  function stubBlock(a) {
    return block(NOTE_GLYPH + 'Artifact &middot; kept as one line', '1 line', 'code not sent', '<artifact name="' + a.title + '" lines="' + a.m.lines + '">Kept in the chat for the user; the code is not resent.</artifact>', false);
  }
  function tailBlocks() {
    var out = [];
    out.push(block('&#10047; Lore &middot; 2 entries', '&asymp; 310 tokens', 'rides this send only', '<lore:Harbor>\nPier Nine closes its gates at the second bell; the lamp-sellers stay later.\n</lore:Harbor>\n\n<lore:Sera Voss>\nSteel stylus, no hurry, counts everything twice.\n</lore:Sera Voss>', true));
    out.push(block('&#9998; Project instructions', '&asymp; 540 tokens', 'rides this send only', '(your project instructions, unchanged since the first turn)', true));
    if (noteIsOn()) {
      out.push(block(NOTE_GLYPH + 'Artifacts note', '&asymp; 96 tokens', S.switchMode === 'oneshot' ? 'one-shot: gone after this send' : 'rides this send only', '<artifacts>\nYou may write a self-contained HTML page inside a fenced artifact-html block, only when the user asks for one. Nothing else may run it; keep it under 300 lines.\n</artifacts>', true));
    }
    Object.keys(S.armed).forEach(function (id) {
      var a = ART[id];
      out.push(block(NOTE_GLYPH + 'Included code &middot; ' + a.title + (a.total > 1 ? ' (v' + a.version + ')' : ''), '&asymp; ' + a.m.label + ' tokens', 'rides this send only', a.code, true));
    });
    return out;
  }
  function row(roleCls, roleName, sizeText, text, extra) {
    var r = el('div', 'request-msg ' + roleCls);
    var head = el('div', 'request-msg-head');
    head.appendChild(el('span', 'request-role', roleName));
    head.appendChild(el('span', 'request-size', sizeText));
    r.appendChild(head);
    if (text) {
      var pre = el('div', 'request-text');
      pre.textContent = text;
      r.appendChild(pre);
    }
    (extra || []).forEach(function (b) { r.appendChild(b); });
    return r;
  }
  function openInspector() {
    var body = $('requestBody');
    body.innerHTML = '';
    var tailTok = 310 + 540 + (noteIsOn() ? 96 : 0);
    Object.keys(S.armed).forEach(function (id) { tailTok += ART[id].m.tokens; });
    var tailLabel = tailTok >= 1000 ? (tailTok / 1000).toFixed(1) + 'k' : String(tailTok);
    $('requestSummary').innerHTML = 'glm-5.4 &middot; 8 messages &middot; ~6.1k tokens in the conversation + ~' + tailLabel + ' in tail blocks &middot; temp 0.8 &middot; top_p 0.95 &middot; thinking on (max) &middot; max_tokens 65536 &middot; sent 9:41:20 PM';
    body.appendChild(row('role-system', 'system &middot; instructions + lore', '9,412 chars', 'System instructions, the # World lore and the character. Byte for byte the same as on the last send, so the provider serves it from its cache.', [
      block('Stays put', 'every send', 'never changes', 'The system prompt carries no artifact note. Everything about artifacts rides below, on the newest turn.', false)
    ]));
    body.appendChild(row('role-user', 'user &middot; turn 1', '74 chars', 'Show me the market stall as a page, the one with the brass lamps.'));
    body.appendChild(row('role-assistant', 'assistant &middot; turn 2', '186 chars', 'The stall leans into the wind at the end of Pier Nine, three brass lamps burning against the dark. "Here it is," she says, "as a page."', [stubBlock(ART.v1)]));
    body.appendChild(row('role-user', 'user &middot; turn 3', '58 chars', 'Make the lamps warmer, and add a ledger of what Sera buys.'));
    body.appendChild(row('role-assistant', 'assistant &middot; turn 4', '74 chars', 'Warm as banked coals now, and the ledger keeps itself as she chooses.', [stubBlock(ART.v2)]));
    var newest = el('div', 'request-msg role-user');
    var head = el('div', 'request-msg-head');
    head.appendChild(el('span', 'request-role', 'user &middot; newest turn'));
    head.appendChild(el('span', 'request-size', '&asymp; ' + tailLabel + ' tokens in the blocks below'));
    newest.appendChild(head);
    newest.appendChild(block('&#10023; Your message', '8 tokens', 'stored in the chat', 'And the ledger: what did she spend?', false, true));
    tailBlocks().forEach(function (b) { newest.appendChild(b); });
    body.appendChild(newest);
    body.appendChild(el('div', 'request-note', 'Blocks marked "rides this send only" travel with your newest message. They are never stored and never enter the system prompt, so everything above them is sent exactly as last time and stays cached. Exactly what left your machine for this one send.'));
    openOverlay('requestOverlay');
    // Open on the newest turn: that is where the named blocks are.
    requestAnimationFrame(function () { newest.scrollIntoView({ block: 'end' }); });
  }

  // ---- settings, demo controls, closing ----
  function openSettings() {
    openOverlay('settingsOverlay');
    setTimeout(function () { $('artifactsSection').scrollIntoView({ block: 'start' }); }, 40);
  }
  function flashSaved() {
    var t = $('artifactsSaved');
    t.classList.add('show');
    clearTimeout(flashSaved.t);
    flashSaved.t = setTimeout(function () { t.classList.remove('show'); }, 1600);
  }
  $('artifactsEnabled').addEventListener('change', function (e) {
    S.master = e.target.checked;
    $('demoMaster').checked = S.master;
    renderAll();
    flashSaved();
  });
  $('artifactAutoOpen').addEventListener('change', flashSaved);
  $('demoMaster').addEventListener('change', function (e) {
    S.master = e.target.checked;
    $('artifactsEnabled').checked = S.master;
    renderAll();
  });
  document.querySelectorAll('input[name="demoLook"], input[name="demoSwitch"]').forEach(function (r) {
    r.addEventListener('change', function (e) {
      if (!e.target.checked) return;
      if (e.target.name === 'demoLook') S.look = e.target.value;
      else { S.switchMode = e.target.value; S.oneShot = false; }
      syncControls();
      if (e.target.name === 'demoLook') rerenderSlots();
      renderAll();
    });
  });
  $('brandBtn').addEventListener('click', openSettings);
  $('demoSettings').addEventListener('click', openSettings);
  $('demoInspector').addEventListener('click', openInspector);
  $('ctxMeter').addEventListener('click', openInspector);
  $('demoDrawer').addEventListener('click', function () { openDrawer('v2', 'preview'); });
  ['settingsClose', 'settingsCloseFoot'].forEach(function (id) { $(id).addEventListener('click', function () { closeOverlay('settingsOverlay'); }); });
  ['requestClose', 'requestCloseFoot'].forEach(function (id) { $(id).addEventListener('click', function () { closeOverlay('requestOverlay'); }); });
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    closeDrawer();
    closeOverlay('requestOverlay');
    closeOverlay('settingsOverlay');
  });

  // ---- how an artifact sits in the reply: the live page itself (default) or the compact card ----
  // The inline look is a window onto the top of the page: no scrollbar of its own.
  function inlineSource(code) {
    var hide = '<style>html,body{overflow:hidden!important}::-webkit-scrollbar{width:0!important;height:0!important;display:none!important}</style>';
    return code.indexOf('</body>') !== -1 ? code.replace('</body>', hide + '</body>') : code + hide;
  }
  function mountSlot(body, a, writing) {
    var slot = el('div', 'artifact-slot');
    slot.dataset.id = a.id;
    if (writing) slot.dataset.writing = '1';
    body.appendChild(slot);
    renderSlot(slot);
  }
  function includeRow(a) {
    var lab = el('label', 'artifact-include standalone');
    lab.dataset.id = a.id;
    lab.innerHTML = '<input type="checkbox" /><span>Include code in my next message</span><em class="artifact-tokens">&asymp; ' + a.m.label + ' tokens</em>';
    return lab;
  }
  function livePage(a, writing) {
    var wrap = el('div', 'artifact-render' + (writing ? ' writing' : ''));
    wrap.dataset.id = a.id;
    wrap.tabIndex = writing ? -1 : 0;
    if (!writing) {
      wrap.setAttribute('role', 'button');
      wrap.setAttribute('aria-label', 'Open the page ' + a.title);
    }
    var cap = el('div', 'artifact-render-cap');
    cap.appendChild(el('span', 'artifact-glyph', GLYPH));
    cap.appendChild(el('b', '', a.title));
    var meta = writing ? 'being written' : 'HTML &middot; ' + a.m.lines + ' lines &middot; ' + (a.total > 1 ? 'v' + a.version + ' of ' + a.total + ' &middot; ' : '') + 'click to open';
    cap.appendChild(el('span', 'artifact-meta', meta));
    wrap.appendChild(cap);
    var view = el('div', 'artifact-render-view');
    if (writing) {
      view.appendChild(el('div', 'artifact-writing-note', 'Writing the page &middot; <span class="artifact-lines">96</span> lines so far &middot; it is drawn here the moment it is finished'));
      view.appendChild(el('div', 'artifact-progress'));
    } else {
      var f = document.createElement('iframe');
      f.setAttribute('sandbox', 'allow-scripts');
      f.setAttribute('referrerpolicy', 'no-referrer');
      f.tabIndex = -1;
      f.title = a.title;
      f.srcdoc = inlineSource(a.code);
      view.appendChild(f);
      view.appendChild(el('div', 'artifact-render-fade'));
      view.appendChild(el('span', 'artifact-render-hint', EXPAND_GLYPH + 'Open'));
    }
    wrap.appendChild(view);
    return wrap;
  }
  function renderSlot(slot) {
    var a = ART[slot.dataset.id];
    var writing = !!slot.dataset.writing;
    slot.innerHTML = '';
    if (S.look === 'card') {
      slot.appendChild(card(a, writing));
      return;
    }
    slot.appendChild(livePage(a, writing));
    if (!writing) slot.appendChild(includeRow(a));
  }
  function rerenderSlots() {
    document.querySelectorAll('.artifact-slot').forEach(renderSlot);
    renderArmed();
  }
  function syncControls() {
    $('artifactLook').value = S.look;
    $('artifactSwitchMode').value = S.switchMode;
    document.querySelectorAll('input[name="demoLook"]').forEach(function (r) { r.checked = r.value === S.look; });
    document.querySelectorAll('input[name="demoSwitch"]').forEach(function (r) { r.checked = r.value === S.switchMode; });
  }
  $('artifactLook').addEventListener('change', function (e) {
    S.look = e.target.value;
    syncControls();
    rerenderSlots();
    flashSaved();
  });
  $('artifactSwitchMode').addEventListener('change', function (e) {
    S.switchMode = e.target.value;
    S.oneShot = false;
    syncControls();
    renderAll();
    flashSaved();
  });

  // The drawer grows out of the render that was clicked (skipped when motion is reduced).
  function expandFrom(panel, srcEl) {
    if (!panel || !srcEl || !srcEl.querySelector || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    var view = srcEl.querySelector('.artifact-render-view');
    var s = (view || srcEl).getBoundingClientRect();
    if (!s.width || !s.height) return;
    var r = panel.getBoundingClientRect();
    panel.style.transformOrigin = '0 0';
    panel.style.transition = 'none';
    panel.style.transform = 'translate(' + (s.left - r.left) + 'px,' + (s.top - r.top) + 'px) scale(' + (s.width / r.width) + ',' + (s.height / r.height) + ')';
    requestAnimationFrame(function () {
      requestAnimationFrame(function () {
        panel.style.transition = 'transform .3s cubic-bezier(.2,.7,.3,1)';
        panel.style.transform = 'none';
        setTimeout(function () {
          panel.style.transition = '';
          panel.style.transform = '';
          panel.style.transformOrigin = '';
        }, 340);
      });
    });
  }
  messagesEl.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    var live = e.target.closest('.artifact-render:not(.writing)');
    if (!live) return;
    e.preventDefault();
    openDrawer(live.dataset.id, 'preview', live);
  });
  // A page may report how tall it is; a page that fits gets a snug frame and no fade.
  window.addEventListener('message', function (e) {
    if (!e.data || e.data.id !== 'artifact-size') return;
    document.querySelectorAll('.artifact-render').forEach(function (w) {
      var f = w.querySelector('iframe');
      if (!f || f.contentWindow !== e.source) return;
      var h = Number(e.data.h) || 320;
      w.querySelector('.artifact-render-view').style.height = Math.max(120, Math.min(320, h)) + 'px';
      w.classList.toggle('snug', h <= 320);
    });
  });
  syncControls();

  renderAll();
})();
