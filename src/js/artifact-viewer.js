// The full preview of a page: the sealed frame at reading size, its code, and its earlier
// versions. Extends Constellation.artifacts with openDrawer / closeDrawer. The page shown
// here is the one exactly as written; the frame that shows it is sandboxed with scripts and
// nothing else, and it is removed the moment the preview closes, which ends the page.
var Constellation = window.Constellation || (window.Constellation = {});

Constellation.artifactViewer = (function () {
  const DOT = String.fromCharCode(183);
  const APPROX = String.fromCharCode(8776);
  let current = null;   // the page on show: { key, title, code, lines, m }

  function $(id) { return document.getElementById(id); }
  function toast(text) { if (window.Constellation.toast) window.Constellation.toast(text); }
  function isOpen() { const ov = $('artifactOverlay'); return !!(ov && ov.classList.contains('open')); }

  function clearFrame() {
    const stage = $('artifactStage');
    if (!stage) return;
    stage.querySelectorAll('iframe').forEach((f) => {
      f.remove();   // removing the frame ends the page
      if (f.__id && window.api && window.api.artifactRelease) window.api.artifactRelease({ id: f.__id });
    });
  }
  function loadFrame() {
    clearFrame();
    const a = current;
    if (!a || !window.api || !window.api.artifactPut) return;
    window.api.artifactPut(a.code).then((r) => {
      if (!r || !r.ok) return;
      if (current !== a || !isOpen()) { window.api.artifactRelease({ id: r.id }); return; }
      const f = document.createElement('iframe');
      f.className = 'artifact-frame';
      f.setAttribute('sandbox', 'allow-scripts');   // scripts and nothing else: an opaque origin with no reach into the app
      f.setAttribute('referrerpolicy', 'no-referrer');
      f.title = a.title;
      f.__id = r.id;
      f.src = r.url;
      $('artifactStage').appendChild(f);
    }).catch(() => {});
  }
  function setTab(next) {
    const frame = $('artifactStage').querySelector('iframe');
    $('segPreview').classList.toggle('active', next !== 'code');
    $('segCode').classList.toggle('active', next === 'code');
    $('artifactStage').hidden = next === 'code';
    $('artifactCodeWrap').hidden = next !== 'code';
    if (next !== 'code' && !frame) loadFrame();
  }
  function fill(a) {
    const versions = Constellation.artifacts.versionsOf(a);
    const at = Math.max(0, versions.findIndex((v) => v.code === a.code));
    current = versions[at];
    $('artifactTitle').textContent = current.title;
    $('artifactSub').textContent = 'HTML ' + DOT + ' ' + current.lines + ' lines ' + DOT + ' version ' + (at + 1) + ' of ' + versions.length;
    const sel = $('artifactVersion');
    sel.replaceChildren();
    versions.forEach((v, i) => {
      const o = document.createElement('option');
      o.value = String(i);
      o.textContent = 'Version ' + (i + 1) + ' of ' + versions.length;
      sel.appendChild(o);
    });
    sel.value = String(at);
    sel.hidden = versions.length < 2;
    $('artifactCost').textContent = APPROX + ' ' + current.m.label + ' tokens when it was written ' + DOT + ' one line on later sends';
    $('artifactCode').textContent = current.code;
  }
  // The panel grows out of the page that was clicked (skipped when motion is reduced).
  function expandFrom(panel, srcEl) {
    if (!panel || !srcEl || !srcEl.querySelector || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const view = srcEl.querySelector('.artifact-render-view');
    const s = (view || srcEl).getBoundingClientRect();
    if (!s.width || !s.height) return;
    const r = panel.getBoundingClientRect();
    panel.style.transformOrigin = '0 0';
    panel.style.transition = 'none';
    panel.style.transform = 'translate(' + (s.left - r.left) + 'px,' + (s.top - r.top) + 'px) scale(' + (s.width / r.width) + ',' + (s.height / r.height) + ')';
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        panel.style.transition = 'transform .3s cubic-bezier(.2,.7,.3,1)';
        panel.style.transform = 'none';
        setTimeout(() => {
          panel.style.transition = '';
          panel.style.transform = '';
          panel.style.transformOrigin = '';
        }, 340);
      });
    });
  }
  function openDrawer(a, srcEl, tab) {
    const ov = $('artifactOverlay');
    if (!ov || !a) return;
    const wasOpen = isOpen();
    fill(a);
    ov.classList.add('open');
    setTab(tab || 'preview');
    if (!wasOpen) expandFrom(ov.querySelector('.settings-panel'), srcEl);
  }
  function closeDrawer() {
    const ov = $('artifactOverlay');
    if (!ov || !isOpen()) return;
    ov.classList.remove('open');
    clearFrame();
    current = null;
  }
  function safeName(title) {
    return String(title || '').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-').slice(0, 60) || 'artifact';
  }
  function init() {
    const ov = $('artifactOverlay');
    if (!ov) return;
    $('segPreview').addEventListener('click', () => setTab('preview'));
    $('segCode').addEventListener('click', () => setTab('code'));
    $('artifactVersion').addEventListener('change', (e) => {
      if (!current) return;
      const v = Constellation.artifacts.versionsOf(current)[parseInt(e.target.value, 10)];
      if (v) openDrawer(v, null, $('segCode').classList.contains('active') ? 'code' : 'preview');
    });
    $('artifactClose').addEventListener('click', closeDrawer);
    $('artifactCloseFoot').addEventListener('click', closeDrawer);
    ov.addEventListener('mousedown', (e) => { if (e.target === ov) closeDrawer(); });   // click the backdrop to close
    $('artifactCopy').addEventListener('click', () => {
      if (!current) return;
      window.api.writeClipboard(current.code).then(() => toast('Code copied.'), () => toast('The clipboard is not available.'));
    });
    $('artifactSave').addEventListener('click', async () => {
      if (!current || !window.api.artifactSave) return;
      try {
        const r = await window.api.artifactSave(safeName(current.title) + '.html', current.code);
        if (r && r.saved) toast('Page saved.');
      } catch (err) { toast('Could not save the page.'); }
    });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && isOpen()) closeDrawer(); });
    Constellation.artifacts.openDrawer = openDrawer;
  }

  return { init, close: closeDrawer };
})();
