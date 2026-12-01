// Settings overlay: presets, prompts, project instructions, connection, and generation.
// Opened by clicking the ✦ star (bound here, markup in index.html).
var Constellation = window.Constellation || (window.Constellation = {});

Constellation.settings = (function () {
  function $(id) { return document.getElementById(id); }
  let selectedPreset = null;
  let edSystemFiles = [];   // file attachments staged for the system editor while the overlay is open
  let edProjectFiles = [];

  async function open() {
    $('settingsOverlay').classList.add('open');
    // Editors show THIS chat's active instructions (each chat carries its own).
    const p = (Constellation.chat.getPrompts ? Constellation.chat.getPrompts() : { roleplay: '', project: '' });
    $('promptEditor').value = p.roleplay || '';
    $('projectEditor').value = p.project || '';
    if ($('projectDepthInput')) $('projectDepthInput').value = (window.Constellation && window.Constellation.chat && window.Constellation.chat.getOptions) ? (window.Constellation.chat.getOptions().projectDepth || 0) : 0;
    if ($('projectFenceInput')) $('projectFenceInput').value = (p && p.projectFenceTag) || 'project_instructions';
    if ($('loreTagInput')) $('loreTagInput').value = (window.Constellation && window.Constellation.chat && window.Constellation.chat.getOptions) ? (window.Constellation.chat.getOptions().loreTag || 'lore') : 'lore';
    if ($('cardReinjectInput')) $('cardReinjectInput').value = (p && p.cardReinject) || 0;
    if ($('cardReinjectAtInput')) $('cardReinjectAtInput').value = (p && p.cardReinjectAt) || 0;
    edSystemFiles = (p.systemFiles || []).map((f) => ({ name: f.name, text: f.text }));
    edProjectFiles = (p.projectFiles || []).map((f) => ({ name: f.name, text: f.text }));
    renderFileTray('systemFilesTray', edSystemFiles);
    renderFileTray('projectFilesTray', edProjectFiles);
    // Generation + model reflect THIS chat (per-chat).
    const o = Constellation.chat.getOptions ? Constellation.chat.getOptions() : {};
    const msel = $('modelInput');
    if (msel) {
      const cur = o.model || 'glm-5.3';
      if (Array.from(msel.options).some((op) => op.value === cur)) { msel.value = cur; $('customModelField').hidden = true; }
      else { msel.value = '__custom__'; $('customModelField').hidden = false; $('customModelInput').value = cur; }
    }
    if ($('tempInput')) { const tv = o.temperature != null ? o.temperature : 0.8; $('tempInput').value = tv; $('tempVal').textContent = Number(tv).toFixed(2); if ($('tempNum')) $('tempNum').value = Number(tv).toFixed(2); }
    if ($('topPInput')) { const tpv = o.topP != null ? o.topP : 0.95; $('topPInput').value = tpv; $('topPVal').textContent = Number(tpv).toFixed(2); if ($('topPNum')) $('topPNum').value = Number(tpv).toFixed(2); }
    if ($('maxInput')) { $('maxInput').value = maxTokensToPos(o.maxTokens || 65536); $('maxVal').textContent = posToMaxTokens($('maxInput').value); if ($('maxNum')) $('maxNum').value = posToMaxTokens($('maxInput').value); }
    if ($('thinkingInput')) $('thinkingInput').checked = !!o.thinking;
    if ($('effortInput')) $('effortInput').value = o.reasoningEffort || 'max';
    syncEffortOptions();
    const cps = o.streamCps != null ? o.streamCps : 0;
    if ($('streamInput')) { $('streamInput').value = cpsToSlider(cps); $('streamVal').textContent = cpsLabel(cps); }
    const cwin = o.contextWindow != null ? o.contextWindow : 0;
    if ($('contextWindowInput')) { $('contextWindowInput').value = cwin; $('contextWindowVal').textContent = cwLabel(cwin); }
    if ($('cwNum')) $('cwNum').value = cwin;
    // Connection (multi) + Appearance are global.
    try {
      const cfg = await window.api.loadConfig();
      await loadConnectionsUI();
      const fs2 = cfg.fontScale != null ? cfg.fontScale : 1;
      const chatW = cfg.chatWidth != null ? cfg.chatWidth : 880;
      $('fontInput').value = fs2;
      $('widthInput').value = chatW;
      $('fontVal').textContent = Number(fs2).toFixed(2) + '×';
      $('widthVal').textContent = chatW + 'px';
      $('accentInput').value = cfg.accent || '#9fb8ff';
      if ($('phraseBansEditor')) $('phraseBansEditor').value = cfg.phraseBans || '';
      if ($('cliServerInput')) $('cliServerInput').checked = !!cfg.cliServer;
      const sd = cfg.starDensity != null ? cfg.starDensity : 1;
      const tw = cfg.twinkleSpeed != null ? cfg.twinkleSpeed : 1;
      $('starDensityInput').value = Math.round(sd * 100);
      $('twinkleInput').value = Math.round(tw * 100);
      $('starDensityVal').textContent = sd.toFixed(2) + '×';
      $('twinkleVal').textContent = tw <= 0.001 ? 'Off' : tw.toFixed(2) + '×';
      const fi = cfg.flareIntensity != null ? cfg.flareIntensity : 0.5;
      if ($('flareIntensityInput')) { $('flareIntensityInput').value = Math.round(fi * 100); $('flareIntensityVal').textContent = Math.round(fi * 100) + '%'; }
      if ($('flareRangeInput')) { $('flareRangeInput').value = cfg.flareRange || 140; $('flareRangeVal').textContent = (cfg.flareRange || 140) + 'px'; }
      if ($('flareSizeInput')) { $('flareSizeInput').value = cfg.flareSize || 60; $('flareSizeVal').textContent = (cfg.flareSize || 60) + '%'; }
      if ($('flareBlendInput')) $('flareBlendInput').value = cfg.flareBlend || 'screen';
      if ($('fxEventsInput')) $('fxEventsInput').checked = cfg.fxEvents !== false;
      if ($('colorWordsInput')) $('colorWordsInput').checked = cfg.colorWords !== false;
      if ($('moodSkyInput')) $('moodSkyInput').checked = cfg.moodSky !== false;
      if ($('fontFamilyInput')) $('fontFamilyInput').value = cfg.fontFamily || 'Literata';
      if ($('uiFontInput')) $('uiFontInput').value = cfg.uiFont || 'Literata';
      if ($('chatLayoutInput')) $('chatLayoutInput').value = cfg.chatLayout || 'folio';
      if ($('glassStyleInput')) $('glassStyleInput').value = cfg.glassStyle || 'gradient';
      if ($('responseWindowInput')) $('responseWindowInput').value = cfg.responseWindow || 'none';
      if ($('codePaneStyleInput')) $('codePaneStyleInput').value = cfg.codePaneStyle || 'recessed';
      applyUiChrome();
      const lh = cfg.lineHeight != null ? cfg.lineHeight : 1.65;
      if ($('lineHeightInput')) { $('lineHeightInput').value = lh; $('lineHeightVal').textContent = Number(lh).toFixed(2); }
      if ($('measureInput')) $('measureInput').value = cfg.proseMeasure || 'off';
      if ($('dialogueStyleInput')) $('dialogueStyleInput').value = cfg.dialogueStyle || 'off';
      if ($('vividnessInput')) $('vividnessInput').value = cfg.dialogueVividness || 'balanced';
      if ($('speakerAccentInput')) $('speakerAccentInput').checked = cfg.speakerAccent === true;
      if ($('grammarStyleInput')) $('grammarStyleInput').value = cfg.grammarStyle || 'literary';
      if ($('redactStyleInput')) $('redactStyleInput').value = cfg.redactStyle || 'bar';
      if ($('cadenceMarksInput')) $('cadenceMarksInput').checked = cfg.cadenceMarks === true;
      if ($('streamInkInput')) $('streamInkInput').checked = cfg.streamInk === true;
      loadDisplayFiltersPane();
      applyTypography(cfg.fontFamily || 'Literata', lh, cfg.proseMeasure || 'off');
      if ($('teachEditsInput')) $('teachEditsInput').checked = cfg.teachEdits === true;
      if ($('preservedThinkingInput')) $('preservedThinkingInput').checked = cfg.preservedThinking !== false;
      if ($('preservedThinkingDepthInput')) $('preservedThinkingDepthInput').value = cfg.preservedThinkingDepth || 0;
      if ($('immersionInput')) $('immersionInput').checked = cfg.immersion === true;
      if ($('paneTeachInput')) $('paneTeachInput').checked = cfg.paneTeach !== false;
      if ($('enableMacrosInput')) $('enableMacrosInput').checked = cfg.enableMacros === true;
      if ($('loreBudgetInput')) $('loreBudgetInput').value = Math.max(2000, Math.min(65536, parseInt(cfg.loreBudget, 10) || 8000));
      if ($('cacheLoreInput')) $('cacheLoreInput').checked = cfg.cacheSafeLore === true;
      fillArtifacts(cfg);
      if ($('sendAttachmentsInput')) $('sendAttachmentsInput').checked = cfg.sendAttachments !== false;
      if ($('mdThinkingInput')) $('mdThinkingInput').checked = cfg.mdThinking !== false;
      if ($('backupDate')) {
        const t = cfg.lastBackup || 0;
        $('backupDate').textContent = t
          ? ('Last backed up ' + relTime(t) + ' — ' + new Date(t).toLocaleDateString())
          : 'Never backed up. One click below bundles every chat, lorebook, chronicle and setting into one file.';
      }
      renderAppearancePreview();
      if ($('fxSizeInput')) { const fx = cfg.fxSize != null ? cfg.fxSize : 1; $('fxSizeInput').value = Math.round(fx * 100); $('fxSizeVal').textContent = fx.toFixed(1) + '×'; }
      syncFxSize();   // event size only means something while cosmic events are on
    } catch (e) { console.warn('[constellation]', e && e.message || e); }
    await refreshPresets();
  }

  // Event size is subordinate to the events checkbox — grey it out while events are off.
  function syncFxSize() {
    const cb = $('fxEventsInput'), sz = $('fxSizeInput');
    if (cb && sz) { sz.disabled = !cb.checked; if (sz.parentElement) sz.parentElement.classList.toggle('dim', !cb.checked); }
  }

  function close() { $('settingsOverlay').classList.remove('open'); }

  function relTime(t) {
    const d = Date.now() - t;
    const mins = Math.round(d / 60000);
    if (mins < 1) return 'just now';
    if (mins < 60) return mins + ' minutes ago';
    const hrs = Math.round(mins / 60);
    if (hrs < 24) return hrs + (hrs === 1 ? ' hour ago' : ' hours ago');
    const days = Math.round(hrs / 24);
    return days + (days === 1 ? ' day ago' : ' days ago');
  }

  // Artifacts (Generation tab): four global switches that save the moment they change.
  function fillArtifacts(cfg) {
    if ($('artifactsEnabledInput')) $('artifactsEnabledInput').checked = cfg.artifactsEnabled === true;
    if ($('artifactLookInput')) $('artifactLookInput').value = cfg.artifactLook === 'card' ? 'card' : 'render';
    if ($('artifactSwitchInput')) $('artifactSwitchInput').value = cfg.artifactSwitch === 'oneshot' ? 'oneshot' : 'chat';
    if ($('artifactAutoOpenInput')) $('artifactAutoOpenInput').checked = cfg.artifactAutoOpen === true;
  }
  async function saveArtifacts() {
    const on = (id) => { const e = $(id); return !!(e && e.checked); };
    const val = (id, fallback) => { const e = $(id); return e && e.value ? e.value : fallback; };
    const patch = {
      artifacts_enabled: on('artifactsEnabledInput') ? 'on' : 'off',
      artifact_look: val('artifactLookInput', 'render'),
      artifact_switch: val('artifactSwitchInput', 'chat'),
      artifact_auto_open: on('artifactAutoOpenInput') ? 'on' : 'off',
    };
    try {
      await window.api.saveConfig(patch);
      if (window.Constellation && window.Constellation.chat && window.Constellation.chat.setOptions) {
        window.Constellation.chat.setOptions({ artifactsEnabled: patch.artifacts_enabled === 'on', artifactLook: patch.artifact_look, artifactSwitch: patch.artifact_switch, artifactAutoOpen: patch.artifact_auto_open === 'on' });
      }
      flash('artifactsSaved');
    } catch (e) { console.warn('[constellation]', e && e.message || e); }
  }
  function flash(id) {
    const el = $(id);
    if (!el) return;
    el.classList.add('show');
    setTimeout(() => el.classList.remove('show'), 1200);
  }

  // ---- Display filters pane: rules as checkboxes (toggling persists into the file itself
  // and re-renders instantly — no Notepad, no restart) + a plain editor for authoring.
  function loadDisplayFiltersPane() {
    const chat = window.Constellation && window.Constellation.chat;
    if (!chat) return;
    const list = $('filterRulesList');
    if (list) {
      list.replaceChildren();
      const rules = chat.displayFiltersRules ? chat.displayFiltersRules() : [];
      if (!rules.length) {
        const none = document.createElement('div');
        none.className = 'filter-none';
        none.textContent = 'No rules yet — write one below (or in config\\display-filters.txt) and it appears here.';
        list.appendChild(none);
      }
      rules.forEach((r, i) => {
        const row = document.createElement('label');
        row.className = 'filter-rule' + (r.valid ? '' : ' invalid');
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.checked = !!r.enabled;
        if (!r.valid) cb.disabled = true;
        cb.addEventListener('change', async () => {
          if (chat.toggleDisplayFilter) { await chat.toggleDisplayFilter(i); flash('displayFiltersSaved'); }
          loadDisplayFiltersEditor();   // the file changed — keep the editor honest
        });
        const label = document.createElement('span');
        label.className = 'filter-rule-src';
        label.textContent = r.src.trim();
        row.appendChild(cb);
        row.appendChild(label);
        if (!r.valid) { const w = document.createElement('em'); w.className = 'filter-rule-warn'; w.textContent = 'invalid regex — skipped'; row.appendChild(w); }
        list.appendChild(row);
      });
    }
    loadDisplayFiltersEditor();
  }
  async function loadDisplayFiltersEditor() {
    const ed = $('displayFiltersEditor');
    if (!ed) return;
    try { ed.value = await window.api.loadDisplayFilters(); } catch (e) { ed.value = ''; }
  }

  // Persist the current editors to the active roleplay/project files and apply them live.
  async function applyEditors() {
    const sys = $('promptEditor').value;
    const proj = $('projectEditor').value;
    const pTag = $('projectFenceInput') ? $('projectFenceInput').value : '';
    Constellation.chat.setPrompts({
      roleplay: sys, project: proj, systemFiles: edSystemFiles, projectFiles: edProjectFiles, projectFenceTag: pTag,
      cardReinject: $('cardReinjectInput') ? $('cardReinjectInput').value : 0,
      cardReinjectAt: $('cardReinjectAtInput') ? $('cardReinjectAtInput').value : 0,
    });
    // Project depth is global (which floor the fence rides) — persist + apply live.
    const depth = Math.max(0, Math.min(12, parseInt($('projectDepthInput') ? $('projectDepthInput').value : '0', 10) || 0));
    const loreTag = $('loreTagInput') ? $('loreTagInput').value : 'lore';
    const loreBudget = Math.max(2000, Math.min(65536, parseInt($('loreBudgetInput') ? $('loreBudgetInput').value : '8000', 10) || 8000));
    const cacheLore = $('cacheLoreInput') ? $('cacheLoreInput').checked : false;
    await window.api.saveConfig({ project_depth: depth, lore_tag: loreTag, lore_budget: loreBudget, cache_safe_lore: cacheLore });
    if (window.Constellation && window.Constellation.chat && window.Constellation.chat.setOptions) window.Constellation.chat.setOptions({ projectDepth: depth, loreTag: loreTag, loreBudget: loreBudget, cacheSafeLore: cacheLore });
    Constellation.chat.persist();
  }

  // ---- file attachments for the system/project editors (contents inlined into the system prompt) ----
  function fmtChars(n) { n = Number(n) || 0; return n >= 1000 ? (Math.round(n / 100) / 10) + 'k chars' : n + ' chars'; }
  function renderFileTray(trayId, files) {
    const tray = $(trayId); if (!tray) return;
    tray.replaceChildren();
    for (const f of files) {
      const chip = document.createElement('div'); chip.className = 'attach-chip';
      const ico = document.createElement('span'); ico.className = 'attach-ico'; ico.textContent = '📄';
      const nm = document.createElement('span'); nm.className = 'attach-name'; nm.textContent = f.name; nm.title = f.name;
      const sz = document.createElement('span'); sz.className = 'attach-size'; sz.textContent = fmtChars((f.text || '').length);
      const x = document.createElement('button'); x.className = 'attach-x'; x.type = 'button'; x.title = 'Remove'; x.textContent = '×';
      x.addEventListener('click', () => { const i = files.indexOf(f); if (i !== -1) { files.splice(i, 1); renderFileTray(trayId, files); applyEditors(); } });
      chip.appendChild(ico); chip.appendChild(nm); chip.appendChild(sz); chip.appendChild(x);
      tray.appendChild(chip);
    }
    tray.hidden = files.length === 0;
  }
  // Transient file input: read each selected .md/.txt into the target list, then persist.
  function pickFiles(target, trayId) {
    const inp = document.createElement('input');
    inp.type = 'file'; inp.multiple = true; inp.accept = '.md,.markdown,.mdown,.txt,.text,.json,.csv,.log,.org,.rst';
    inp.addEventListener('change', () => {
      const arr = Array.from(inp.files || []);
      let remaining = arr.length;
      if (!remaining) return;
      const done = () => { if (--remaining === 0) { renderFileTray(trayId, target); applyEditors(); } };
      for (const file of arr) {
        const reader = new FileReader();
        reader.onload = () => { target.push({ name: file.name, text: String(reader.result || '') }); done(); };
        reader.onerror = done;
        reader.readAsText(file);
      }
    });
    inp.click();
  }

  async function savePrompt() { await applyEditors(); flash('promptSaved'); }
  async function saveProject() { await applyEditors(); flash('projectSaved'); }

  // ---- connections manager ----
  let conns = { active: '', list: [] };          // working copy (hasKey flags, never keys)
  let editingConn = null;                        // connection id being edited
  let connKeyDraft = {};                         // { connId: typedKey } — sent once on save

  async function loadConnectionsUI() {
    try { conns = await window.api.loadConnections() || { active: '', list: [] }; } catch (e) { console.warn('[constellation]', e && e.message || e); }
    renderConnRows();
  }
  function renderConnRows() {
    const host = $('connRows');
    if (!host) return;
    host.innerHTML = '';
    conns.list.forEach((c) => {
      const row = document.createElement('div');
      row.className = 'conn-row' + (c.id === conns.active ? ' active' : '');
      row.title = c.id === conns.active ? 'Default connection — where unknown models route' : 'Click to make this the default';
      const name = document.createElement('span');
      name.className = 'conn-name';
      name.textContent = c.name;
      row.appendChild(name);
      const keyChip = document.createElement('span');
      keyChip.className = 'conn-key ' + (c.hasKey ? 'has' : 'none');
      keyChip.textContent = c.hasKey ? 'key ✓' : 'no key';
      keyChip.title = c.hasKey ? 'API key stored encrypted (config\\keys.json)' : 'No API key stored — Edit to add one';
      row.appendChild(keyChip);
      if (c.id === conns.active) {
        const dflt = document.createElement('em');
        dflt.className = 'conn-default';
        dflt.textContent = 'default';
        row.appendChild(dflt);
      }
      const meta = document.createElement('span');
      meta.className = 'conn-meta';
      meta.textContent = (c.models || []).length + ' model' + ((c.models || []).length === 1 ? '' : 's');
      row.appendChild(meta);
      row.addEventListener('click', () => { conns.active = c.id; renderConnRows(); });   // pick active (applies on save)
      const edit = document.createElement('button');
      edit.className = 'btn ghost conn-edit'; edit.type = 'button'; edit.textContent = 'Edit';
      edit.addEventListener('click', (e) => { e.stopPropagation(); openConnEditor(c.id); });
      row.appendChild(edit);
      const del = document.createElement('button');
      del.className = 'btn ghost conn-del'; del.type = 'button'; del.textContent = 'Remove';
      del.addEventListener('click', (e) => {
        e.stopPropagation();
        conns.list = conns.list.filter((x) => x.id !== c.id);
        if (conns.active === c.id) conns.active = conns.list.length ? conns.list[0].id : '';
        if (editingConn === c.id) { editingConn = null; $('connEditor').hidden = true; }
        renderConnRows();
      });
      row.appendChild(del);
      host.appendChild(row);
    });
  }
  function openConnEditor(id) {
    const c = conns.list.find((x) => x.id === id);
    if (!c) return;
    editingConn = id;
    $('connEditor').hidden = false;
    $('connNameInput').value = c.name || '';
    const ep = $('connEndpointInput');
    const cur = (c.baseUrl || '').replace(/\/+$/, '');
    const known = Array.from(ep.options).some((o) => o.value === cur);
    ep.value = known ? cur : 'custom';
    $('connCustomEndpointField').hidden = known;
    if (!known) $('connCustomEndpointInput').value = cur;
    $('connKeyInput').value = '';
    $('connKeyState').textContent = c.hasKey ? 'key saved — blank keeps it' : 'no key yet';
    renderConnModels(c);
    $('connRows').querySelectorAll('.conn-row').forEach((r) => r.classList.toggle('editing', r.dataset.cid === id));
    renderConnRows();   // refresh editing highlight via active state
  }
  function renderConnModels(c) {
    const host = $('connModels');
    if (!host) return;
    host.innerHTML = '';
    (c.models || []).forEach((m, i) => {
      const row = document.createElement('div');
      row.className = 'conn-model-row';
      const label = document.createElement('span');
      label.className = 'conn-model-name';
      label.textContent = m.label || m.id;
      label.title = m.id + (m.provider ? ' · pinned to ' + m.provider : '');
      row.appendChild(label);
      if (m.provider) { const pin = document.createElement('em'); pin.className = 'conn-model-pin'; pin.textContent = '⚑ ' + m.provider; row.appendChild(pin); }
      const del = document.createElement('button');
      del.className = 'btn ghost'; del.type = 'button'; del.textContent = '✕';
      del.title = 'Remove model';
      del.addEventListener('click', () => { c.models.splice(i, 1); renderConnModels(c); });
      row.appendChild(del);
      host.appendChild(row);
    });
  }
  async function saveConnection() {
    // fold the open editor into the working copy
    if (editingConn) {
      const c = conns.list.find((x) => x.id === editingConn);
      if (c) {
        c.name = $('connNameInput').value.trim() || c.name;
        const sel = $('connEndpointInput').value;
        c.baseUrl = sel === 'custom' ? ($('connCustomEndpointInput').value.trim().replace(/\/+$/, '') || c.baseUrl) : sel;
        const typed = $('connKeyInput').value;
        if (typed) connKeyDraft[c.id] = typed;   // blank = keep existing
      }
    }
    if (!conns.list.length) { if (window.Constellation && window.Constellation.toast) window.Constellation.toast('Keep at least one connection'); return; }
    if (!conns.active) conns.active = conns.list[0].id;
    const keyUpdates = Object.keys(connKeyDraft).map((cid) => ({ connId: cid, key: connKeyDraft[cid] }));
    connKeyDraft = {};
    const r = await window.api.saveConnections({ active: conns.active, list: conns.list, keyUpdates });
    if (r && r.ok) {
      flash('connSaved');
      const nKeys = keyUpdates.length;
      await loadConnectionsUI();
      window.dispatchEvent(new Event('constellation:connections'));   // app.js rebuilds all model dropdowns
      if (window.Constellation && window.Constellation.toast) {
        window.Constellation.toast('Connections saved' + (nKeys ? ' — ' + nKeys + ' key' + (nKeys === 1 ? '' : 's') + ' stored encrypted' : ''));
      }
    } else if (window.Constellation && window.Constellation.toast) {
      window.Constellation.toast('Save failed — ' + ((r && r.error) || 'unknown'), 9000);
    }
  }
  async function savePhraseBans() {
    const text = $('phraseBansEditor').value;
    await window.api.savePhraseBans(text);
    if (window.Constellation && window.Constellation.chat && Constellation.chat.setPhraseBans) Constellation.chat.setPhraseBans(text);
    flash('phraseBansSaved');
  }

  // Map the 0–100 flow slider to chars/sec (100 = Instant, stored as 0).
  function sliderToCps(v) {
    v = parseInt(v, 10); if (isNaN(v)) v = 100;
    if (v >= 100) return 0;
    return Math.round(25 * Math.pow(700 / 25, v / 99));
  }
  function cpsToSlider(cps) {
    if (!cps) return 100;
    const v = Math.round(99 * Math.log(cps / 25) / Math.log(700 / 25));
    return Math.max(0, Math.min(99, v));
  }
  // Reply length uses a log scale: slider position 0–700 maps 512 → 65536 tokens
  // (512 * 2^(pos/100)), so the low end stays easy to aim while the ceiling is reachable;
  // powers of two land exactly on positions 0, 100, … 700. Values snap to multiples of 256.
  function posToMaxTokens(v) {
    v = parseInt(v, 10); if (isNaN(v)) v = 300;
    v = Math.max(0, Math.min(700, v));
    return Math.max(512, Math.round(512 * Math.pow(2, v / 100) / 256) * 256);
  }
  function maxTokensToPos(t) {
    t = Number(t) || 4096;
    t = Math.max(512, Math.min(65536, t));
    return Math.round(100 * Math.log2(t / 512));
  }
  function cpsLabel(cps) {
    if (!cps) return 'Instant';
    return cps + ' chars/s';
  }
  function cwLabel(v) {
    v = Number(v) || 0;
    return v <= 0 ? 'Off' : Math.round(v / 1000) + 'k';
  }

  async function saveGeneration() {
    const model = $('modelInput').value === '__custom__'
      ? ($('customModelInput').value.trim() || 'glm-5.3')
      : ($('modelInput').value.trim() || 'glm-5.3');
    const temperature = parseFloat($('tempInput').value);
    const topP = parseFloat($('topPInput').value);
    const maxTokens = posToMaxTokens($('maxInput').value);
    const thinking = $('thinkingInput').checked;
    const reasoningEffort = $('effortInput').value;
    const teachEdits = $('teachEditsInput') ? $('teachEditsInput').checked : false;
    const preservedThinking = $('preservedThinkingInput') ? $('preservedThinkingInput').checked : true;
    const preservedThinkingDepth = Math.max(0, Math.min(99, parseInt($('preservedThinkingDepthInput') ? $('preservedThinkingDepthInput').value : '0', 10) || 0));
    const immersion = $('immersionInput') ? $('immersionInput').checked : false;
    const paneTeach = $('paneTeachInput') ? $('paneTeachInput').checked : true;
    const enableMacros = $('enableMacrosInput') ? $('enableMacrosInput').checked : false;
    const sendAttachments = $('sendAttachmentsInput') ? $('sendAttachmentsInput').checked : true;
    const streamCps = sliderToCps($('streamInput').value);
    const contextWindow = parseInt($('contextWindowInput').value, 10) || 0;
    // Per-chat: apply to this chat and persist with it.
    Constellation.chat.setOptions({ model, temperature, topP, maxTokens, thinking, reasoningEffort, streamCps, contextWindow, teachEdits, preservedThinking, preservedThinkingDepth, immersion, paneTeach, enableMacros, sendAttachments });
    Constellation.chat.persist();
    // Also update the global default so new chats inherit these preferences.
    await window.api.saveConfig({ model, temperature, top_p: topP, max_tokens: maxTokens, thinking, reasoning_effort: reasoningEffort, stream_cps: streamCps, context_window: contextWindow, teach_edits: teachEdits ? 'on' : 'off', preserved_thinking: preservedThinking ? 'on' : 'off', preserved_thinking_depth: preservedThinkingDepth, immersion: immersion ? 'on' : 'off', pane_teach: paneTeach ? 'on' : 'off', enable_macros: enableMacros ? 'on' : 'off', send_attachments: sendAttachments ? 'on' : 'off' });
    flash('genSaved');
  }

  // ---- Appearance live preview: a fixed sample passage rendered through the real pipeline,
  // so Dialogue voice / Vividness / Grammar style / Redaction style changes land instantly.
  function renderAppearancePreview() {
    const host = document.getElementById('appearancePreview');
    if (!host || !window.Constellation || !window.Constellation.chat) return;
    const sample = [
      '@ The Hold \u00B7 Third Watch',
      '',
      'She said "Wait\u2014" [steps back] "\u2014it\'s awake?"',
      '',
      '**"It heard us."** The hull ticks \u2014 "nothing ~machine-made~ sleeps that quietly."',
      '',
      '++No.++ Something ::v e r y:: slow turns over.',
      '',
      '!! the seam answers first',
      '',
      'Do not re-align it ||on your watch|| \u2014 {{a whisper}} \u2014 \u2026',
      '',
      '...',
      '',
      '```hud',
      'HULL: nominal',
      'DRIFT: 0.02deg',
      '[|||....]',
      '[WATCHING]',
      '```',
    ].join('\n');
    const inner = window.Constellation.chat.renderBodyHTML(sample);
    host.replaceChildren();
    const msg = document.createElement('div');
    msg.className = 'msg assistant';
    const body = document.createElement('div');
    body.className = 'body md';
    body.innerHTML = inner;
    if (window.Constellation.chat.enhanceCodeBlocks) window.Constellation.chat.enhanceCodeBlocks(body);
    msg.appendChild(body);
    host.appendChild(msg);
  }

  // GLM-5.3+ accepts only max/high/low — hide Minimal there and fall back to Low if it was set.
  function syncEffortOptions() {
    const msel = $('modelInput'), e = $('effortInput');
    if (!msel || !e) return;
    const mv = msel.value === '__custom__' ? (($('customModelInput') && $('customModelInput').value) || '') : msel.value;
    const restricted = /^glm-5\.[3-9]/i.test(String(mv));
    Array.from(e.options).forEach((o) => { if (o.value === 'minimal') o.hidden = restricted; });
    if (restricted && e.value === 'minimal') e.value = 'low';
  }

  // Reading typography: font family, line height, prose measure — live-applied CSS vars.
  function applyTypography(family, lineH, measure) {
    const root = document.documentElement;
    root.style.setProperty('--font-prose-live', "'" + String(family || 'Literata').replace(/'/g, '') + "'");
    root.style.setProperty('--line-height-live', String(lineH || 1.65));
    root.style.setProperty('--prose-measure-live', (!measure || measure === 'off') ? '100%' : measure);
  }

  function applyAppearanceVars(fontScale, chatWidth) {
    document.documentElement.style.setProperty('--font-scale', fontScale);
    document.documentElement.style.setProperty('--chat-col', chatWidth + 'px');
  }

  // Interface chrome: which font the controls wear, and how replies sit in the column.
  // (Reading font / measure are the prose's own settings — these are the room they live in.)
  const GLASS_CLASSES = ['glass-gradient', 'glass-frost', 'glass-tinted', 'glass-smoked', 'glass-shelf', 'glass-vignette'];
  const RW_CLASSES = ['rw-none', 'rw-void', 'rw-soft', 'rw-glass'];
  const PANE_CLASSES = ['pane-recessed', 'pane-floating', 'pane-hairline', 'pane-classic'];
  function applyUiChrome() {
    const f = $('uiFontInput') ? $('uiFontInput').value : 'Literata';
    document.documentElement.style.setProperty('--font-ui', f === 'Literata'
      ? "'Literata', Georgia, 'Times New Roman', serif"
      : "'Atkinson Hyperlegible', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif");
    document.body.classList.toggle('layout-folio', ($('chatLayoutInput') ? $('chatLayoutInput').value : 'folio') === 'folio');
    document.body.classList.remove.apply(document.body.classList, GLASS_CLASSES);
    document.body.classList.add('glass-' + (($('glassStyleInput') ? $('glassStyleInput').value : 'gradient') || 'gradient'));
    // response window + code panes: body classes drive the CSS, so switching is live with
    // no re-render — every existing pane and window restyles itself
    document.body.classList.remove.apply(document.body.classList, RW_CLASSES);
    document.body.classList.add('rw-' + (($('responseWindowInput') ? $('responseWindowInput').value : 'none') || 'none'));
    document.body.classList.remove.apply(document.body.classList, PANE_CLASSES);
    document.body.classList.add('pane-' + (($('codePaneStyleInput') ? $('codePaneStyleInput').value : 'recessed') || 'recessed'));
  }

  // Push starfield density/twinkle live (boot, slider drag, and save all use this).
  function applyStarfield(density, twinkle) {
    if (window.Constellation && window.Constellation.starfield) {
      window.Constellation.starfield.setDensity(density);
      window.Constellation.starfield.setTwinkle(twinkle);
    }
  }

  // Recolor the accent (and the bubble/glow derived from it) from one hex. Falsy = theme default.
  function applyAccent(hex) {
    const root = document.documentElement.style;
    const m = /^#([0-9a-f]{6})$/i.exec(String(hex || ''));
    if (!m) {
      root.removeProperty('--accent');
      root.removeProperty('--accent-dim');
      root.removeProperty('--user-bubble');
      root.removeProperty('--glow');
      if (window.Constellation.starfield) window.Constellation.starfield.setAccent(null);
      return;
    }
    const r = parseInt(m[1].slice(0, 2), 16);
    const g = parseInt(m[1].slice(2, 4), 16);
    const b = parseInt(m[1].slice(4, 6), 16);
    root.setProperty('--accent', hex);
    root.setProperty('--accent-dim', `rgba(${r}, ${g}, ${b}, 0.5)`);
    root.setProperty('--user-bubble', `rgba(${r}, ${g}, ${b}, 0.16)`);
    root.setProperty('--glow', `0 0 18px rgba(${r}, ${g}, ${b}, 0.25)`);
    if (window.Constellation.starfield) window.Constellation.starfield.setAccent(hex);   // the sky takes a whisper of the accent
  }

  async function saveAppearance() {
    applyTypography($('fontFamilyInput') ? $('fontFamilyInput').value : 'Literata', parseFloat($('lineHeightInput') ? $('lineHeightInput').value : 1.65), $('measureInput') ? $('measureInput').value : 'off');
    const fontScale = parseFloat($('fontInput').value);
    const chatWidth = parseInt($('widthInput').value, 10);
    const accent = $('accentInput').value;
    const starDensity = Number($('starDensityInput').value) / 100;
    const twinkleSpeed = Number($('twinkleInput').value) / 100;
    await window.api.saveConfig({ font_scale: fontScale, chat_width: chatWidth, accent, star_density: starDensity, twinkle_speed: twinkleSpeed , font_family: ($('fontFamilyInput') ? $('fontFamilyInput').value : 'Literata'), line_height: parseFloat(($('lineHeightInput') ? $('lineHeightInput').value : 1.65)), prose_measure: ($('measureInput') ? $('measureInput').value : 'off'), dialogue_style: ($('dialogueStyleInput') ? $('dialogueStyleInput').value : 'off'), dialogue_vividness: ($('vividnessInput') ? $('vividnessInput').value : 'balanced'), speaker_accent_quotes: ($('speakerAccentInput') ? $('speakerAccentInput').checked : false), grammar_style: ($('grammarStyleInput') ? $('grammarStyleInput').value : 'literary'), redact_style: ($('redactStyleInput') ? $('redactStyleInput').value : 'bar'), ui_font: ($('uiFontInput') ? $('uiFontInput').value : 'Atkinson'), chat_layout: ($('chatLayoutInput') ? $('chatLayoutInput').value : 'folio'), glass_style: ($('glassStyleInput') ? $('glassStyleInput').value : 'gradient'), response_window: ($('responseWindowInput') ? $('responseWindowInput').value : 'none'), code_pane_style: ($('codePaneStyleInput') ? $('codePaneStyleInput').value : 'recessed') });
    if (window.Constellation && window.Constellation.chat && window.Constellation.chat.applyDialogue) window.Constellation.chat.applyDialogue({ dialogueStyle: ($('dialogueStyleInput') ? $('dialogueStyleInput').value : 'off'), dialogueVividness: ($('vividnessInput') ? $('vividnessInput').value : 'balanced'), speakerAccent: $('speakerAccentInput') ? $('speakerAccentInput').checked : false, grammarStyle: ($('grammarStyleInput') ? $('grammarStyleInput').value : 'literary'), redactStyle: ($('redactStyleInput') ? $('redactStyleInput').value : 'bar') });
    applyAppearanceVars(fontScale, chatWidth);
    applyAccent(accent);
    applyStarfield(starDensity, twinkleSpeed);
    flash('appearSaved');
  }
  // Checkbox preferences persist the moment they are toggled (sliders stay live-preview + Save —
  // toggles are decisions, not experiments).
  async function saveTogglesNow() {
    await window.api.saveConfig({
      color_words: ($('colorWordsInput') && $('colorWordsInput').checked) ? 'on' : 'off',
      mood_sky: ($('moodSkyInput') && $('moodSkyInput').checked) ? 'on' : 'off',
      fx_events: ($('fxEventsInput') && $('fxEventsInput').checked) ? 'on' : 'off',
      md_thinking: ($('mdThinkingInput') && $('mdThinkingInput').checked) ? 'on' : 'off',
      cadence_marks: ($('cadenceMarksInput') && $('cadenceMarksInput').checked) ? 'on' : 'off',
      stream_ink: ($('streamInkInput') && $('streamInkInput').checked) ? 'on' : 'off',
    });
    if (window.Constellation && window.Constellation.chat && window.Constellation.chat.applyDialogue) {
      window.Constellation.chat.applyDialogue({
        cadenceMarks: !!($('cadenceMarksInput') && $('cadenceMarksInput').checked),
        streamInk: !!($('streamInkInput') && $('streamInkInput').checked),
      });
    }
  }

  // Push the current Color-atmosphere inputs to the live engine (used by every live slider + Save).
  function applyColorFx() {
    if (!(window.Constellation && window.Constellation.colorfx)) return;
    window.Constellation.colorfx.setParams({
      intensity: Number($('flareIntensityInput').value) / 100,
      range: parseInt($('flareRangeInput').value, 10),
      size: parseInt($('flareSizeInput').value, 10),
      falloff: $('flareBlendInput').value,
      events: $('fxEventsInput').checked,
      fxSize: Number($('fxSizeInput').value) / 100,
      colorWords: $('colorWordsInput') ? $('colorWordsInput').checked : true,
    });
    var mm = document.getElementById('messages');
    if (mm) window.Constellation.colorfx.retint(mm);   // live: retint or clear what is on screen
  }
  async function saveColorFx() {
    await window.api.saveConfig({
      flare_intensity: Number($('flareIntensityInput').value) / 100,
      flare_range: parseInt($('flareRangeInput').value, 10),
      flare_size: parseInt($('flareSizeInput').value, 10),
      flare_blend: $('flareBlendInput').value,
      fx_events: $('fxEventsInput').checked ? 'on' : 'off',
      color_words: ($('colorWordsInput') && $('colorWordsInput').checked) ? 'on' : 'off',
      mood_sky: ($('moodSkyInput') && $('moodSkyInput').checked) ? 'on' : 'off',
      fx_size: Number($('fxSizeInput').value) / 100,
    });
    applyColorFx();
    flash('colorFxSaved');
  }

  async function resetAccent() {
    $('accentInput').value = '#9fb8ff';
    applyAccent(null);   // clear override → back to the theme default
    await window.api.saveConfig({ accent: '' });
    flash('appearSaved');
  }

  async function backupExport() {
    try {
      const r = await window.api.backupExport();
      if (r && r.ok) { if (window.Constellation && window.Constellation.toast) window.Constellation.toast('Backed up ' + (r.sessions || 0) + ' chats'); }
      else if (r && r.error) { if (window.Constellation && window.Constellation.toast) window.Constellation.toast('Backup failed: ' + r.error); }
    } catch (e) { console.warn('[constellation]', e && e.message || e); }
  }
  async function backupExportMarkdown() {
    try {
      const r = await window.api.backupExportMarkdown();
      if (r && r.ok) { if (window.Constellation && window.Constellation.toast) window.Constellation.toast('Markdown backup: ' + (r.count || 0) + ' chats → ' + r.path); }
      else if (r && r.error) { if (window.Constellation && window.Constellation.toast) window.Constellation.toast('Backup failed: ' + r.error); }
    } catch (e) { console.warn('[constellation]', e && e.message || e); }
  }
  async function backupRestore() {
    try {
      const r = await window.api.backupRestore();
      if (r && r.ok) {
        if (window.Constellation && window.Constellation.toast) window.Constellation.toast('Restored ' + (r.sessions || 0) + ' chats — reloading…');
        setTimeout(() => location.reload(), 1200);   // reload to fully apply the restored data
      } else if (r && r.error) {
        if (window.Constellation && window.Constellation.toast) window.Constellation.toast('Restore failed: ' + r.error);
      }
    } catch (e) { console.warn('[constellation]', e && e.message || e); }
  }

  // ---- Presets (saved sets of system + project instructions) ----

  async function refreshPresets() {
    let list = [];
    try { list = await window.api.listPresets(); } catch (e) { console.warn('[constellation]', e && e.message || e); }
    const el = $('presetList');
    if (!el) return;
    el.replaceChildren();
    if (!list.length) {
      const empty = document.createElement('div');
      empty.className = 'preset-empty';
      empty.textContent = 'No presets yet — save one below.';
      el.appendChild(empty);
      return;
    }
    for (const p of list) {
      const row = document.createElement('div');
      row.className = 'preset-item' + (p.id === selectedPreset ? ' active' : '');
      row.dataset.id = p.id;
      const name = document.createElement('span');
      name.className = 'preset-name';
      name.textContent = p.name || 'Untitled';
      const del = document.createElement('button');
      del.className = 'preset-del';
      del.type = 'button';
      del.textContent = '×';
      del.title = 'Delete preset';
      row.appendChild(name);
      row.appendChild(del);
      el.appendChild(row);
    }
  }

  async function loadPreset(id) {
    if (!id) return;
    let p;
    try { p = await window.api.loadPreset(id); } catch (e) { return; }
    selectedPreset = p.id;
    $('promptEditor').value = p.system || '';
    $('projectEditor').value = p.project || '';
    if ($('projectDepthInput')) $('projectDepthInput').value = (window.Constellation && window.Constellation.chat && window.Constellation.chat.getOptions) ? (window.Constellation.chat.getOptions().projectDepth || 0) : 0;
    if ($('projectFenceInput')) $('projectFenceInput').value = (window.Constellation && window.Constellation.chat && window.Constellation.chat.getOptions) ? (window.Constellation.chat.getOptions().projectFenceTag || 'project_instructions') : 'project_instructions';
    if ($('loreTagInput')) $('loreTagInput').value = (window.Constellation && window.Constellation.chat && window.Constellation.chat.getOptions) ? (window.Constellation.chat.getOptions().loreTag || 'lore') : 'lore';
    if ($('cardReinjectInput')) $('cardReinjectInput').value = (p && p.cardReinject) || 0;
    if ($('cardReinjectAtInput')) $('cardReinjectAtInput').value = (p && p.cardReinjectAt) || 0;
    $('presetName').value = p.name || '';
    await applyEditors();
    refreshPresets();
    if (window.Constellation && window.Constellation.toast) window.Constellation.toast('Loaded "' + (p.name || 'preset') + '"');
  }

  async function savePreset() {
    const name = $('presetName').value.trim();
    if (!name) { flash('presetSaved'); return; }   // need a name to save
    const system = $('promptEditor').value;
    const project = $('projectEditor').value;
    // Reuse a preset that already has this exact name (update it); otherwise create a brand-new one.
    let id = null;
    let list = [];
    try { list = await window.api.listPresets(); } catch (e) { console.warn('[constellation]', e && e.message || e); }
    const match = list.find((p) => p.name === name);
    if (match) id = match.id;
    const res = await window.api.savePreset({ id, name, system, project });
    selectedPreset = res.id;
    await refreshPresets();
    flash('presetSaved');
  }

  async function deletePreset(id) {
    if (!id) return;
    await window.api.deletePreset(id);
    if (id === selectedPreset) { selectedPreset = null; $('presetName').value = ''; }
    refreshPresets();
  }

  function init() {
    $('brandBtn').addEventListener('click', () => {
      if ($('settingsOverlay').classList.contains('open')) close(); else open();
    });
    $('closeSettings').addEventListener('click', close);
    const px = $('settingsClose'); if (px) px.addEventListener('click', close);   // header ×, same close
    $('savePrompt').addEventListener('click', savePrompt);
    $('saveProject').addEventListener('click', saveProject);
    const sfb = $('systemFileBtn'); if (sfb) sfb.addEventListener('click', () => pickFiles(edSystemFiles, 'systemFilesTray'));
    const pfb = $('projectFileBtn'); if (pfb) pfb.addEventListener('click', () => pickFiles(edProjectFiles, 'projectFilesTray'));
    $('saveConnection').addEventListener('click', saveConnection);
    const spb = $('savePhraseBans'); if (spb) spb.addEventListener('click', savePhraseBans);
    const cli = $('cliServerInput'); if (cli) cli.addEventListener('change', () => window.api.saveConfig({ cli_server: cli.checked ? 'on' : 'off' }));
    const cnBtn = $('connNew');
    if (cnBtn) cnBtn.addEventListener('click', () => {
      const id = 'c_' + Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36);
      conns.list.push({ id, name: 'New connection', baseUrl: 'https://openrouter.ai/api/v1', models: [], activeModel: '', hasKey: false });
      renderConnRows();
      openConnEditor(id);
    });
    const ceSel = $('connEndpointInput');
    if (ceSel) ceSel.addEventListener('change', () => {
      const custom = ceSel.value === 'custom';
      $('connCustomEndpointField').hidden = !custom;
      if (custom) $('connCustomEndpointInput').focus();
    });
    const cmAdd = $('connModelAdd');
    if (cmAdd) cmAdd.addEventListener('click', () => {
      const c = conns.list.find((x) => x.id === editingConn);
      if (!c) return;
      const id = $('connModelId').value.trim();
      if (!id) return;
      if (!(c.models || []).some((m) => m.id === id)) {
        const m = { id };
        const lbl = $('connModelLabel').value.trim(); if (lbl) m.label = lbl;
        const prov = $('connModelProvider').value.trim(); if (prov) m.provider = prov;
        c.models = c.models || []; c.models.push(m);
      }
      $('connModelId').value = ''; $('connModelLabel').value = ''; $('connModelProvider').value = '';
      renderConnModels(c);
    });
    const mSel2 = $('modelInput');
    if (mSel2) mSel2.addEventListener('change', () => {
      const custom = mSel2.value === '__custom__';
      $('customModelField').hidden = !custom;
      if (custom) { $('customModelInput').focus(); }
      syncEffortOptions();   // 5.3+ models accept only max/high/low
    });
    $('saveGeneration').addEventListener('click', saveGeneration);
    $('savePreset').addEventListener('click', savePreset);
    const pl = $('presetList');
    if (pl) pl.addEventListener('click', (e) => {
      const row = e.target.closest('.preset-item');
      if (!row) return;
      const id = row.dataset.id;
      if (e.target.closest('.preset-del')) deletePreset(id);
      else loadPreset(id);
    });
    // Slider ↔ exact-value number pairs: dragging updates the box, typing moves the slider.
    // Values pass through one canonical side (the slider) so saving reads a single source.
    $('tempInput').addEventListener('input', () => { $('tempVal').textContent = Number($('tempInput').value).toFixed(2); if ($('tempNum')) $('tempNum').value = Number($('tempInput').value).toFixed(2); });
    $('topPInput').addEventListener('input', () => { $('topPVal').textContent = Number($('topPInput').value).toFixed(2); if ($('topPNum')) $('topPNum').value = Number($('topPInput').value).toFixed(2); });
    $('maxInput').addEventListener('input', () => { const t = posToMaxTokens($('maxInput').value); $('maxVal').textContent = t; if ($('maxNum')) $('maxNum').value = t; });
    $('contextWindowInput').addEventListener('input', () => { $('contextWindowVal').textContent = cwLabel($('contextWindowInput').value); if ($('cwNum')) $('cwNum').value = parseInt($('contextWindowInput').value, 10) || 0; });
    const bindNum = (numId, sliderId, apply) => {
      const n = $(numId); if (!n) return;
      n.addEventListener('input', () => {
        if (n.value === '' || isNaN(parseFloat(n.value))) return;   // half-typed — wait for more
        apply(parseFloat(n.value));
      });
      n.addEventListener('change', () => {   // blur/Enter: clamp what was typed into the legal range
        if (n.value === '' || isNaN(parseFloat(n.value))) { n.dispatchEvent(new Event('input')); return; }
        apply(parseFloat(n.value));
      });
    };
    bindNum('tempNum', 'tempInput', (v) => { v = Math.max(0, Math.min(1, v)); $('tempInput').value = v; $('tempVal').textContent = v.toFixed(2); $('tempNum').value = v.toFixed(2); });
    bindNum('topPNum', 'topPInput', (v) => { v = Math.max(0, Math.min(1, v)); $('topPInput').value = v; $('topPVal').textContent = v.toFixed(2); $('topPNum').value = v.toFixed(2); });
    bindNum('maxNum', 'maxInput', (v) => { v = Math.max(512, Math.min(65536, Math.round(v / 256) * 256)); $('maxInput').value = maxTokensToPos(v); $('maxVal').textContent = v; $('maxNum').value = v; });
    bindNum('cwNum', 'contextWindowInput', (v) => { v = Math.max(0, Math.min(1000000, Math.round(v / 1024) * 1024)); const s = $('contextWindowInput'); s.value = v; const eff = parseInt(s.value, 10) || 0;   // the slider clamps to its own max — adopt whatever it kept
      $('contextWindowVal').textContent = cwLabel(eff); $('cwNum').value = eff; });
    $('streamInput').addEventListener('input', () => {
      $('streamVal').textContent = cpsLabel(sliderToCps($('streamInput').value));
    });
    if ($('fontFamilyInput')) $('fontFamilyInput').addEventListener('change', () => { applyTypography($('fontFamilyInput').value, parseFloat($('lineHeightInput').value), $('measureInput').value); });
    if ($('dialogueStyleInput')) $('dialogueStyleInput').addEventListener('change', () => { if (window.Constellation && window.Constellation.chat && window.Constellation.chat.applyDialogue) window.Constellation.chat.applyDialogue({ dialogueStyle: $('dialogueStyleInput').value }); renderAppearancePreview(); });   // live preview — Save persists
    for (const id of ['vividnessInput', 'speakerAccentInput', 'grammarStyleInput', 'redactStyleInput']) {
      const el = document.getElementById(id);
      if (el) el.addEventListener('change', () => {
        if (window.Constellation && window.Constellation.chat && window.Constellation.chat.applyDialogue) {
          window.Constellation.chat.applyDialogue({
            dialogueVividness: ($('vividnessInput') ? $('vividnessInput').value : 'balanced'),
            speakerAccent: $('speakerAccentInput') ? $('speakerAccentInput').checked : false,
            grammarStyle: ($('grammarStyleInput') ? $('grammarStyleInput').value : 'literary'),
            redactStyle: ($('redactStyleInput') ? $('redactStyleInput').value : 'bar'),
          });
        }
        renderAppearancePreview();
      });
    }
    if ($('uiFontInput')) $('uiFontInput').addEventListener('change', applyUiChrome);   // live preview — Save persists
    if ($('chatLayoutInput')) $('chatLayoutInput').addEventListener('change', applyUiChrome);
    if ($('glassStyleInput')) $('glassStyleInput').addEventListener('change', applyUiChrome);
    if ($('responseWindowInput')) $('responseWindowInput').addEventListener('change', applyUiChrome);
    if ($('codePaneStyleInput')) $('codePaneStyleInput').addEventListener('change', applyUiChrome);
    if ($('cadenceMarksInput')) $('cadenceMarksInput').addEventListener('change', saveTogglesNow);
    for (const id of ['artifactsEnabledInput', 'artifactLookInput', 'artifactSwitchInput', 'artifactAutoOpenInput']) if ($(id)) $(id).addEventListener('change', saveArtifacts);   // Artifacts save on change   // toggles apply live AND persist immediately
    if ($('streamInkInput')) $('streamInkInput').addEventListener('change', saveTogglesNow);
    if ($('lineHeightInput')) $('lineHeightInput').addEventListener('input', () => { $('lineHeightVal').textContent = Number($('lineHeightInput').value).toFixed(2); applyTypography($('fontFamilyInput').value, parseFloat($('lineHeightInput').value), $('measureInput').value); });
    if ($('measureInput')) $('measureInput').addEventListener('change', () => { applyTypography($('fontFamilyInput').value, parseFloat($('lineHeightInput').value), $('measureInput').value); });
    const tabsRail = $('settingsTabs');
    if (tabsRail) {
      const activate = (name) => {
        tabsRail.querySelectorAll('.settings-tab').forEach((b) => b.classList.toggle('active', b.dataset.tab === name));
        document.querySelectorAll('.settings-pane').forEach((pn) => pn.classList.toggle('active', pn.dataset.pane === name));
        try { localStorage.setItem('settings_tab', name); } catch (e) { console.warn('[constellation]', e && e.message || e); }
      };
      tabsRail.addEventListener('click', (e) => { const b = e.target.closest('.settings-tab'); if (b) activate(b.dataset.tab); });
      let remembered = 'writing';
      try { remembered = localStorage.getItem('settings_tab') || 'writing'; } catch (e) { console.warn('[constellation]', e && e.message || e); }
      activate(remembered);
    }
    $('fontInput').addEventListener('input', () => {
      $('fontVal').textContent = Number($('fontInput').value).toFixed(2) + '×';
      applyAppearanceVars(Number($('fontInput').value), Number($('widthInput').value));   // live preview
    });
    $('widthInput').addEventListener('input', () => {
      $('widthVal').textContent = $('widthInput').value + 'px';
      applyAppearanceVars(Number($('fontInput').value), Number($('widthInput').value));   // live preview
    });
    $('accentInput').addEventListener('input', () => {
      applyAccent($('accentInput').value);
      const hexEl = $('accentHex'); if (hexEl) hexEl.textContent = $('accentInput').value;   // live hex readout
    });
    $('starDensityInput').addEventListener('input', () => {
      const v = Number($('starDensityInput').value) / 100;
      $('starDensityVal').textContent = v.toFixed(2) + '×';
      applyStarfield(v, Number($('twinkleInput').value) / 100);
    });
    $('twinkleInput').addEventListener('input', () => {
      const v = Number($('twinkleInput').value) / 100;
      $('twinkleVal').textContent = v <= 0.001 ? 'Off' : v.toFixed(2) + '×';
      applyStarfield(Number($('starDensityInput').value) / 100, v);
    });
    const liveFlare = applyColorFx;
    if ($('flareIntensityInput')) $('flareIntensityInput').addEventListener('input', () => { $('flareIntensityVal').textContent = $('flareIntensityInput').value + '%'; liveFlare(); });
    if ($('flareRangeInput')) $('flareRangeInput').addEventListener('input', () => { $('flareRangeVal').textContent = $('flareRangeInput').value + 'px'; liveFlare(); });
    if ($('flareSizeInput')) $('flareSizeInput').addEventListener('input', () => { $('flareSizeVal').textContent = $('flareSizeInput').value + '%'; liveFlare(); });
    if ($('flareBlendInput')) $('flareBlendInput').addEventListener('change', liveFlare);
    if ($('fxEventsInput')) $('fxEventsInput').addEventListener('change', () => { syncFxSize(); liveFlare(); saveTogglesNow(); });
    if ($('fxSizeInput')) $('fxSizeInput').addEventListener('input', () => { $('fxSizeVal').textContent = (Number($('fxSizeInput').value) / 100).toFixed(1) + '×'; liveFlare(); });
    if ($('colorWordsInput')) $('colorWordsInput').addEventListener('change', function () { applyColorFx(); saveTogglesNow(); });   // toggles apply live AND persist immediately
    if ($('moodSkyInput')) $('moodSkyInput').addEventListener('change', function () {
      if (window.Constellation.mood) window.Constellation.mood.setEnabled($('moodSkyInput').checked);   // live: off snaps to neutral, on resumes with the next reply
      saveTogglesNow();
    });
    const scf = $('saveColorFx'); if (scf) scf.addEventListener('click', saveColorFx);
    $('resetAccent').addEventListener('click', resetAccent);
    $('saveAppearance').addEventListener('click', saveAppearance);
    $('backupBtn').addEventListener('click', backupExport);
    $('restoreBtn').addEventListener('click', backupRestore);
    const bmdb = $('backupMdBtn'); if (bmdb) bmdb.addEventListener('click', backupExportMarkdown);
    const dfb = $('saveDisplayFiltersBtn'); if (dfb) dfb.addEventListener('click', async () => {
      const ed = $('displayFiltersEditor');
      if (!ed) return;
      await window.api.saveDisplayFilters(ed.value);
      const chat = window.Constellation && window.Constellation.chat;
      if (chat && chat.reloadDisplayFilters) await chat.reloadDisplayFilters();
      loadDisplayFiltersPane();
      flash('displayFiltersSaved');
    });
    const dbg = $('diagBtn'); if (dbg) dbg.addEventListener('click', () => { if (window.Constellation && window.Constellation.diag) window.Constellation.diag.captureAndSave(); });
    if ($('mdThinkingInput')) $('mdThinkingInput').addEventListener('change', saveTogglesNow);
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && $('settingsOverlay').classList.contains('open')) close();
    });
    // Chrome (interface font + layout) applies at BOOT, not only when the overlay opens —
    // the open() path re-populates the selects from config each time, but the look must be
    // right before Settings is ever touched.
    (async () => {
      try {
        const cfg = await window.api.loadConfig();
        if ($('uiFontInput')) $('uiFontInput').value = cfg.uiFont || 'Literata';
        if ($('chatLayoutInput')) $('chatLayoutInput').value = cfg.chatLayout || 'folio';
        if ($('glassStyleInput')) $('glassStyleInput').value = cfg.glassStyle || 'gradient';
        if ($('responseWindowInput')) $('responseWindowInput').value = cfg.responseWindow || 'none';
        if ($('codePaneStyleInput')) $('codePaneStyleInput').value = cfg.codePaneStyle || 'recessed';
      } catch (e) { console.warn('[constellation]', e && e.message || e); }
      applyUiChrome();
    })();
  }

  return { init, syncEffortOptions };
})();
