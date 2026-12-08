// Attachment rail: a star beside the scroll bar for every message that carries a file, set
// where that message sits in the chat. Hover a star to see what the file is; click to travel
// to the message. A star whose message is on screen rests dim, the others burn: those are the
// ones worth travelling to. Nothing is stored, and there is no setting.
var Constellation = (typeof window !== 'undefined' ? window : globalThis).Constellation || (typeof window !== 'undefined' ? (window.Constellation = {}) : (globalThis.Constellation = {}));

Constellation.attachmentRail = (function () {
  const SIZE = 22;   // the mark's box, drawn smaller than its hit area
  const GAP = 14;    // the closest two stars may sit
  const PAD = 11;    // keeps a star's whole box inside the rail

  // Pure: where each star sits. `tops` are the wanted positions in pixels, in chat order;
  // `height` is the rail's. Neighbours that would overlap are eased apart, a cluster keeps the
  // centre of the messages it stands for, and the first and the last stay inside the rail.
  function layout(tops, height, gap, pad) {
    const g = gap || GAP;
    const p = pad || PAD;
    const list = Array.isArray(tops) ? tops : [];
    const n = list.length;
    if (!n || !(height > 0)) return [];
    const inside = (y) => Math.max(p, Math.min(height - p, y));
    const out = list.map((t) => inside(Number(t) || 0));
    const separate = () => {
      for (let i = 1; i < n; i++) if (out[i] - out[i - 1] < g) out[i] = out[i - 1] + g;
      for (let i = n - 2; i >= 0; i--) if (out[i + 1] - out[i] < g) out[i] = out[i + 1] - g;
    };
    separate();
    const middle = (arr) => arr.reduce((s, y) => s + y, 0) / n;
    const shift = middle(out.map((_, i) => inside(Number(list[i]) || 0))) - middle(out);
    for (let i = 0; i < n; i++) out[i] += shift;
    separate();
    for (let i = 0; i < n; i++) out[i] = inside(out[i]);
    return out;
  }

  let rail = null;
  let tip = null;
  let seen = null;      // watches which messages with files are on screen
  let items = [];       // [{ el, files, index, kind, star, top }]
  let frame = 0;
  let lastRun = 0;

  function messagesEl() { return document.getElementById('messages'); }
  function kindOf(files) {
    if (files.some((f) => f.kind === 'image')) return 'image';
    if (files.some((f) => f.kind === 'audio')) return 'audio';
    return 'text';
  }
  function sizeText(n) {
    const b = Number(n) || 0;
    if (b >= 1048576) return (b / 1048576).toFixed(1) + ' MB';
    if (b >= 1024) return Math.round(b / 1024) + ' KB';
    return b ? b + ' B' : '';
  }
  const kindLabel = (kind) => (kind === 'image' ? 'image' : kind === 'audio' ? 'audio' : 'text file');

  // One star per message that carries a file. Built as text, never as markup: file names and
  // the message's own words are the user's.
  function build() {
    const m = messagesEl();
    if (!m || !rail) return;
    const fresh = [];
    Array.from(m.querySelectorAll('.msg')).forEach((el, index) => {
      const files = Array.isArray(el.__files) ? el.__files.filter((f) => f && f.name) : [];
      if (!files.length) return;
      const kind = kindOf(files);
      const names = files.map((f) => f.name).join(', ');
      const star = document.createElement('button');
      star.type = 'button';
      star.className = 'rail-star ' + kind;
      star.innerHTML = '<b></b><i></i><i class="h"></i>';
      star.title = names;
      const item = { el, files, index, kind, star, top: 0 };
      star.addEventListener('mouseenter', () => showTip(item));
      star.addEventListener('mouseleave', hideTip);
      star.addEventListener('focus', () => showTip(item));
      star.addEventListener('blur', hideTip);
      star.addEventListener('click', () => { hideTip(); Constellation.chat.scrollToMessage(index); });
      fresh.push(item);
    });
    items = fresh;
    rail.replaceChildren.apply(rail, fresh.map((it) => it.star));
    rail.hidden = !fresh.length;
    if (seen) { seen.disconnect(); fresh.forEach((it) => seen.observe(it.el)); }
  }

  // The rail hugs the scroll bar, stopping short of the Chronicle tab when that is showing.
  function place() {
    const m = messagesEl();
    if (!m || !rail || !items.length) return;
    const box = m.getBoundingClientRect();
    const railH = m.clientHeight;
    const barW = m.offsetWidth - m.clientWidth;
    const tab = document.querySelector('.chronicle-tab');
    const tr = tab ? tab.getBoundingClientRect() : null;
    const edge = tr && tr.width ? tr.left : box.right - barW;
    rail.style.left = Math.round(edge - SIZE - 10) + 'px';
    rail.style.top = Math.round(box.top) + 'px';
    rail.style.height = railH + 'px';
    const total = m.scrollHeight || railH;
    const tops = items.map((it) => {
      const r = it.el.getBoundingClientRect();
      const chip = it.el.querySelector('.attach-chip');
      const c = chip ? chip.getBoundingClientRect() : r;
      const mid = c.height ? c.top + c.height / 2 : r.top + Math.min(r.height, 60) / 2;
      return (mid - box.top + m.scrollTop) / total * railH;
    });
    const ys = layout(tops, railH);
    items.forEach((it, i) => { it.top = ys[i]; it.star.style.top = (ys[i] - SIZE / 2) + 'px'; });
  }

  function update() {
    frame = 0;
    build();
    place();
    lastRun = Date.now();
  }
  // Coalesced to one run a frame, and never more than one in 120 ms while a reply streams in.
  function schedule() {
    if (frame) return;
    const wait = Math.max(0, 120 - (Date.now() - lastRun));
    frame = requestAnimationFrame(() => { if (wait) setTimeout(update, wait); else update(); });
  }

  function showTip(it) {
    if (!tip) return;
    const one = it.files.length === 1 ? it.files[0] : null;
    const pic = it.kind === 'image' ? it.files.find((f) => f.kind === 'image' && f.dataUrl) : null;
    tip.replaceChildren();
    if (pic) { const img = document.createElement('img'); img.alt = ''; img.src = pic.dataUrl; tip.appendChild(img); }
    const head = document.createElement('div');
    head.className = 'tip-kind';
    head.textContent = one ? kindLabel(it.kind) : it.files.length + ' files';
    if (one && one.size) { const em = document.createElement('em'); em.textContent = '\u00B7 ' + sizeText(one.size); head.appendChild(em); }
    const name = document.createElement('div');
    name.className = 'tip-name';
    name.textContent = it.files.map((f) => f.name).join(', ');
    const text = document.createElement('div');
    text.className = 'tip-text';
    text.appendChild(head);
    text.appendChild(name);
    const words = String(it.el.__raw || '').replace(/\s+/g, ' ').trim().slice(0, 70);
    if (words) { const from = document.createElement('div'); from.className = 'tip-from'; from.textContent = words; text.appendChild(from); }
    tip.appendChild(text);
    tip.hidden = false;
    const r = it.star.getBoundingClientRect();
    tip.style.left = Math.max(8, Math.round(r.left - tip.offsetWidth - 10)) + 'px';
    tip.style.top = Math.round(Math.min(Math.max(8, r.top + r.height / 2 - tip.offsetHeight / 2), window.innerHeight - tip.offsetHeight - 8)) + 'px';
  }
  function hideTip() { if (tip) tip.hidden = true; }

  function init() {
    const m = messagesEl();
    if (!m) return;
    rail = document.createElement('div');
    rail.id = 'attachRail';
    rail.hidden = true;
    document.body.appendChild(rail);
    tip = document.createElement('div');
    tip.id = 'railTip';
    tip.hidden = true;
    document.body.appendChild(tip);
    if (window.IntersectionObserver) {
      seen = new IntersectionObserver((entries) => {
        for (const e of entries) {
          const it = items.find((x) => x.el === e.target);
          if (it) it.star.classList.toggle('onscreen', e.isIntersecting);
        }
      }, { root: m, threshold: 0 });
    }
    new MutationObserver(schedule).observe(m, { childList: true });
    if (window.ResizeObserver) new ResizeObserver(schedule).observe(m);
    window.addEventListener('resize', schedule);
    schedule();
  }

  return {
    init: init,
    update: update,
    layout: layout,
    marks: () => items.map((it) => ({ kind: it.kind, top: it.top, index: it.index, files: it.files.length, onscreen: it.star.classList.contains('onscreen'), title: it.star.title })),
  };
})();

// Node-side export for the unit suite (additive, as compose.js does it).
if (typeof module !== 'undefined' && module.exports) module.exports = Constellation.attachmentRail;
