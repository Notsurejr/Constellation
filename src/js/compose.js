// Compose: everything that turns the stored conversation into the exact message array
// handed to the API — the system message, attachments, preserved thinking, lore context,
// the project-instruction fence, send-time macros, and the sliding context window.
//
// PURE BY CONTRACT: all state arrives as arguments (opts, conversation/list, prompts,
// loreCtx). No closure state, no DOM, no IPC. The same inputs always compose the same
// request. This module was extracted from chat.js (v0.11.5-era split) so the request
// pipeline can be read, tested, and modified without loading the whole chat — and so
// closure-local values can never be referenced across a boundary by accident.
// (Environment-safe header: the browser path is unchanged; Node resolves the global so the
// unit suite can require this module.)
var Constellation = (typeof window !== 'undefined' ? window : globalThis).Constellation || (typeof window !== 'undefined' ? (window.Constellation = {}) : (globalThis.Constellation = {}));

Constellation.compose = (function () {
  // Does this text carry any macro we substitute? (Exported: the send path gates
  // freeze-at-send on this.)
  const MACRO_HINT = /\{\{\s*(turn|roll|random|time|date)/i;

  // The newest user message — the one whose attachments still go out when "send
  // attachments" is off. One shared rule so the composer and the context meter can't drift.
  function lastUserIndex(list) {
    for (let i = list.length - 1; i >= 0; i--) { if (list[i].role === 'user') return i; }
    return -1;
  }

  // Rough token estimate (chars/4) of a message array — the usage tracker + wire estimates.
  function estTokens(msgs) {
    let c = 0;
    for (const m of msgs) { c += (m.content || '').length; if (m.reasoning_content) c += m.reasoning_content.length; }
    return Math.round(c / 4);
  }

  // ---- the system message ----

  // Render attached .md/.txt files as delimited blocks (the model sees these as reference context).
  function filesBlock(files) {
    if (!files || !files.length) return '';
    return files.map((f) => '===== ' + f.name + ' (' + (f.text || '').length + ' chars) =====\n' + (f.text || '')).join('\n\n');
  }
  // The immersion grammar, taught to the model when the toggle is on. Restraint is the whole
  // game: the mandate is a few devices per story, chosen by the moment, never explained.
  function immersionBlock() {
    return [
      '# Prose typography — immersion grammar',
      'You shape this story with typographic registers. They are part of the prose, never mentioned by you.',
      'Rules of restraint: plain prose is the default. Use at most one or two devices per scene, and only when the moment earns it. Never stack everything. Never explain the marks.',
      "Timing and layout are acoustic staging — the reader's eye should hear volume, interruption and body language before any narrator line explains it: an em-dash at the end of spoken dialogue (`\u2014\"`) is a hard interruption and the next voice answers immediately; a lone `...` on its own line is dead air; `~~slipped words~~` are real-time self-corrections; two-to-three-word `[micro-beats]` tucked between spoken lines carry body language instead of a whole narration paragraph.",
      '- `<< line` — the origin/self world (flush left, italic). `>> line` — the present/other world (flush right, bold). For montages, contrasts, thesis couplets. The axis is origin vs here, NOT good vs bad — painful memories still belong to the self column.',
      '- Pacing: collapse to short fragments at peak stress; open into long connected sentences at calm. White space is a tempo instrument.',
      '- `!!words!!` — compressed panic. `::words::` — dissociation, reality thinning (the letters space themselves). Mirror images; never both at once, and rarely.',
      '- `++words++` — projected/booming speech: a command, a shout, a name carried across a hall.',
      '- `^^words^^` — lifted, melodic, drawn delivery: singing, lilting, a slow careful line.',
      '- `{{word}}` — a whisper, the barely-said. `~words~` — speech the POV character does not truly understand (foreign, machine, dream).',
      '- `==word==` — the single word a scene turns on. At most once per scene.',
      '- `||text||` — gated content the reader chooses to reveal (hover/click). Reserve for the worst moments.',
      '- A line starting `@ ` — a cinematic establisher of time/place, like a shot change (`@ The Hold \u00B7 Third Watch`).',
      '- A paragraph starting `^` opens with a drop cap — scene or chapter openings only.',
      '- A block between `%%` lines is a centered interlude (verse, ritual, refrain).',
      '- `[[message]]` — an on-screen text or written note; `[[!text]]` — an urgent one; `[[>message]]` — one the POV character sends.',
      '- A fenced code block tagged `file` renders as a flat document or dossier.',
    ].join('\n');
  }

  // The diegetic panes, taught when the toggle is on: fenced blocks render as physical props
  // of the scene — screens, signs, letters, threads, records. Same restraint discipline as
  // the grammar, plus the division of labor between the two systems.
  function panesBlock() {
    return [
      '# In-scene documents — diegetic panes',
      'Fenced blocks render as physical props of the scene: text a character can SEE or HOLD. Never fence narration or dialogue.',
      'Restraint: at most one or two panes per scene, kept short — a pane is a prop, not a set piece.',
      '- Screens, readouts, logs, transcripts: a plain fenced block. Dotted leaders for readouts (`hull ............ nominal`); timestamps where a machine would log them (`[04:19:02] relay :: message`).',
      '- Actual code: fence it with its language tag (`ts`, `py`, …).',
      '- Changed records, edited drafts, corrupted logs: fence as `diff` — standard +/− lines.',
      '- Text threads, hails, intercom transcripts: fence as `comms` — one exchange per line: `Name: message`, optional `[hh:mm]` timestamps.',
      '- Signs, notices, manifest plates, inscriptions: fence as `placard` — first line the title (short), second line the subtitle, then the body.',
      '- Letters, notes, scrawled warnings, diary pages: fence as `note` — body paragraphs; the last line is a signature starting with a dash (`— M., third shift`).',
      '- Torn articles, newsfeeds, broadsheets: fence as `news` — first line the publication and date, second line the headline, then the body.',
      '- Instrument readouts: fence as `hud` — `KEY: value` lines, `[|||...]` ratio bars, and `[STATUS CHIP]` lines.',
      '- Songs, epigraphs, prophecies, chants: fence as `verse` — short centered lines.',
      '- Flashbacks, dream logs, sensory recordings: fence as `memory` — soft, misty prose.',
      '- Damaged text: `[REDACTED]`, `[illegible]`, `████` characters render as quiet censoring. `{{whispered asides}}` inside fences render quiet too.',
      'Division of labor: the immersion grammar\u2019s inline marks shape sentences; panes are objects on the page. Never both for the same beat.',
    ].join('\n');
  }

  // state: { roleplayPrompt, systemFiles, projectFiles, immersion, paneTeach }
  // Project instructions do NOT sit here — they ride the NEWEST user turn at compose
  // time (toApiMessages), the bottom of the context, closest to generation.
  function buildSystem(state) {
    return [
      state.roleplayPrompt,
      filesBlock(state.systemFiles),
      filesBlock(state.projectFiles),
      state.immersion && immersionBlock(),
      state.paneTeach && panesBlock(),
    ].filter(Boolean).join('\n\n');
  }

  // ---- send-time macros (the prompt-engine primitives) ----
  // {{turn}} {{roll:NdM}} {{random:…}} {{time}} {{date}}. `turns` is passed in (count of
  // user messages in the conversation) — derived, never stored, so forks inherit the
  // true count. Supports ST's double-colon variants ({{roll::2d6}}) alongside single-colon.
  function applySendMacros(text, turns) {
    const roll = (n, sides) => {
      let sum = 0;
      for (let i = 0; i < n; i++) sum += 1 + Math.floor(Math.random() * sides);
      return sum;
    };
    return String(text)
      .replace(/\{\{\s*turn\s*\}\}/gi, String(turns))
      .replace(/\{\{\s*roll\s*:{1,2}\s*(\d*)d(\d+)\s*\}\}/gi, (m, n, s) => String(roll(Math.max(1, parseInt(n || '1', 10)), parseInt(s, 10))))
      .replace(/\{\{\s*random\s*:{1,2}\s*([^}]+?)\s*\}\}/gi, (m, list) => {
        const parts = String(list).includes('::') ? String(list).split('::') : String(list).split(',');
        const opts = parts.map((x) => x.trim()).filter(Boolean);
        return opts.length ? opts[Math.floor(Math.random() * opts.length)] : '';
      })
      .replace(/\{\{\s*time\s*\}\}/gi, new Date().toLocaleTimeString())
      .replace(/\{\{\s*date\s*\}\}/gi, new Date().toLocaleDateString());
  }

  // ---- attachments ----

  // Expand a user message's typed text + any attached file contents for the API.
  // Excluded files (the eye in edit mode) stay in the chat but never reach the model.
  function composeUserContent(m) {
    let out = m.content || '';
    const files = (m.files || []).filter((f) => !f.excluded);
    if (files.length) {
      const blocks = files.map((f) =>
        '===== Attached file: ' + f.name + ' (' + (f.text || '').length + ' chars) =====\n' + (f.text || '')
      ).join('\n\n');
      out += (out ? '\n\n' : '') + blocks;
    }
    return out;
  }

  // ---- the request assembly ----
  // toApiMessages(opts, projectInstructions, loreCtx, list) → the exact wire array.
  //   opts: generation settings (thinking, preservedThinking, sendAttachments, teachEdits)
  //   projectInstructions: the bottom-bun text ('' = no fence)
  //   loreCtx: { body } from the retrieval engine, or null
  //   list: the conversation (ALWAYS explicit — [{role, content, files?, reasoning?}…],
  //         list[0] is the system message)
  // Only request COPIES are rewritten; the source list is never mutated.
  function toApiMessages(opts, projectInstructions, loreCtx, list, sink) {
    const preserve = !!opts.thinking && opts.preservedThinking !== false;   // GLM Preserved Thinking (user-adjustable)
    // Preserved-thinking DEPTH: 0 = every prior assistant turn echoes its reasoning
    // (classic behavior); N = only the last N assistant turns carry reasoning on the wire —
    // older turns send clean prose. Bounds token bloat and self-imitation in long chats.
    // (Steering via edited thinking works on the turns still included.)
    const pDepth = Math.max(0, Math.min(99, parseInt(opts.preservedThinkingDepth, 10) || 0));
    const assistantIdx = [];
    for (let i = 0; i < list.length; i++) if (list[i].role === 'assistant') assistantIdx.push(i);
    const reasoningKeepFrom = pDepth > 0 ? assistantIdx.slice(-pDepth)[0] : -1;
    // "Send attachments" off → only the NEWEST user message keeps its files/images; older ones are
    // context ballast that can trip moderation, but the fresh attachment is the one being asked about.
    let lastUserIdx = -1;
    if (opts.sendAttachments === false) lastUserIdx = lastUserIndex(list);
    const out = list.map((m, i) => {
      if (m.role === 'user' && m.files && m.files.length) {
        const suppressed = opts.sendAttachments === false && i !== lastUserIdx;
        const files = suppressed ? [] : m.files.filter((f) => !f.excluded);
        if (!files.length) return { role: 'user', content: m.content };   // nothing sendable left
        const imgs = files.filter((f) => f.kind === 'image' && f.dataUrl);
        const auds = files.filter((f) => f.kind === 'audio' && f.dataUrl);
        if (imgs.length || auds.length) {
          // Multimodal content array: the typed text (+ any text files) then each image
          // (image_url for vision) and each audio clip (input_audio for audio-understanding
          // models — Gemini, OpenAI audio models, and OpenRouter audio routes).
          const textParts = [m.content || ''].concat(
            files.filter((f) => f.kind !== 'image' && f.kind !== 'audio').map((f) => '===== ' + f.name + ' =====\n' + (f.text || ''))
          );
          const textJoin = textParts.filter(Boolean).join('\n\n');
          const arr = [];
          if (textJoin) arr.push({ type: 'text', text: textJoin });
          for (const f of imgs) arr.push({ type: 'image_url', image_url: { url: f.dataUrl } });
          const FMT = { 'audio/mpeg': 'mp3', 'audio/mp3': 'mp3', 'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/wave': 'wav', 'audio/ogg': 'ogg', 'audio/vorbis': 'ogg', 'audio/flac': 'flac', 'audio/x-flac': 'flac', 'audio/aac': 'aac', 'audio/mp4': 'aac', 'audio/x-m4a': 'aac', 'audio/m4a': 'aac', 'audio/webm': 'webm' };
          for (const f of auds) {
            const url = String(f.dataUrl || '');
            const mime = (url.slice(5, url.indexOf(';')) || 'audio/mpeg').toLowerCase();
            const data = url.slice(url.indexOf(',') + 1);   // input_audio takes raw base64, no data: prefix
            arr.push({ type: 'input_audio', input_audio: { data: data, format: FMT[mime] || 'mp3' } });
          }
          return { role: 'user', content: arr };
        }
        return { role: 'user', content: composeUserContent(m) };   // text files only → single string
      }
      const o = { role: m.role, content: m.role === 'assistant' && opts.artifactsEnabled ? collapseArtifacts(m.content) : m.content };
      if (preserve && m.role === 'assistant' && m.reasoning && (pDepth === 0 || i >= reasoningKeepFrom)) o.reasoning_content = m.reasoning;
      return o;
    });
    // Named tail blocks: every addition to the NEWEST user turn is recorded here in reading
    // order (top to bottom). The inspector lists them by name, and later features (a spatial
    // anchor, a research brief) join the same list instead of growing their own injection.
    // `sink`, when given, receives { tail, original }; nothing is added to the wire objects
    // themselves, because providers may refuse unknown keys.
    const tailLog = [];   // application order: the last entry applied is read first
    let tailUserIdx = -1;
    for (let i = out.length - 1; i >= 0; i--) if (out[i].role === 'user') { tailUserIdx = i; break; }
    let newestStored = '';
    for (let i = list.length - 1; i >= 0; i--) {
      if (list[i] && list[i].role === 'user') { newestStored = typeof list[i].content === 'string' ? list[i].content : JSON.stringify(list[i].content || ''); break; }
    }
    // Lorebook: inject only the RELEVANT world context (constant entries + keyword matches + the
    // top BM25 passages from big reference docs) as a clearly-labeled section. Entries with a
    // DEPTH set ride inside the message stack instead — N messages from the bottom, near the
    // action — per the depth-injection design; the system pile keeps the rest.
    if (loreCtx && loreCtx.items && loreCtx.items.length) {
      const ltagL = /^[A-Za-z0-9_-]{1,40}$/.test(String(opts.loreTag || '').trim()) ? String(opts.loreTag).trim() : 'lore';
      const fenceOf = (it) => { const tag = String(it.label || 'world').replace(/[<>&]/g, ''); return '<' + ltagL + ':' + tag + '>\n' + it.text + '\n</' + ltagL + ':' + tag + '>'; };
      const items = loreCtx.items;
      // System-pile # World section. CACHE-SAFE MODE (Settings → Writing): only CONSTANT entries
      // stay here — dynamic hits (keyword/smart, no explicit depth) ride the newest user turn
      // instead (tail injection below), keeping the system message byte-identical across turns so
      // the provider's prefix cache covers the whole conversation instead of being re-billed
      // every time lore shifts. Depth-assigned entries are explicit placement — unchanged.
      const surfaceItems = items.filter((it) => !(it.depth > 0));
      const sysItems = opts.cacheSafeLore ? surfaceItems.filter((it) => it.constant) : surfaceItems;
      const sysBody = sysItems.map(fenceOf).join('\n\n');
      if (sysBody && out[0] && out[0].role === 'system') {
        out[0] = { role: 'system', content: out[0].content + '\n\n# World\nBackground facts about this world (true; use as context):\n\n' + sysBody };
      }
      for (const it of items) {
        if (!(it.depth > 0)) continue;   // depth-0 items live in the system section only — riding the stack too would send them twice
        if (opts.cacheSafeLore && !it.constant) continue;   // (unreachable today — dynamic depth-0 items skip; kept for safety if depth+dynamic ever combine)
        const d = Math.max(1, Math.min(12, it.depth));
        // N messages up from the bottom, snapped to the nearest USER turn at or above —
        // lore fences only ever ride user turns, exactly like the project fence. Prepending
        // into a past assistant turn would teach the model the tag from the wrong side of
        // the dialogue and tangle with preserved thinking.
        let ti = Math.max(1, out.length - d);
        while (ti > 1 && out[ti].role !== 'user') ti--;
        const target = out[ti];
        if (!target) continue;
        const fence = fenceOf(it);
        // PREPEND: world context reads BEFORE the message's own words — Setting → Action → Reaction.
        if (typeof target.content === 'string') target.content = fence + '\n\n' + target.content;
        else if (Array.isArray(target.content)) {
          const t = target.content.find((p) => p && p.type === 'text');
          if (t) t.text = fence + '\n\n' + t.text;
          else target.content.push({ type: 'text', text: fence.trim() });
        }
        if (ti === tailUserIdx) tailLog.push({ name: 'Lore', text: fence });
      }
    }
    // The writer's hand (optional, off by default): your sculpted edits, shown to the model as the
    // voice it should lean toward. Disabled, edits stay entirely private to the story.
    if (opts.teachEdits && out[0] && out[0].role === 'system') {
      const pairs = list.filter((m) => m.role === 'assistant' && m.edited && m.orig && m.orig !== m.content);
      if (pairs.length) {
        const lines = pairs.slice(-10).map((m) => {
          const o = String(m.orig).replace(/\s+/g, ' ').trim().slice(0, 140);
          const n = String(m.content).replace(/\s+/g, ' ').trim().slice(0, 140);
          return '· "' + o + '" → "' + n + '"';
        });
        out[0] = { role: 'system', content: out[0].content + '\n\n# The writer\u2019s hand\nThe writer edits your replies after the fact; their edited wording is the voice they want. Lean toward it naturally — never mention or quote these notes.\n' + lines.join('\n') };
      }
    }
    // Project instructions ride the NEWEST user turn — the bottom of the context, appended
    // here at compose time ONLY. Nothing is stored in the chat (UI, session files, and lore
    // keyword scanning all see the clean prompt); the ◐ inspector sees exactly this. The
    // block survives context trimming because trimForApi always keeps the latest turn, and
    // its cost is counted because the window estimate runs on what this returns.
    if (projectInstructions) {
      // Fence tag is PER-CHAT (renameable so your system instructions can tie in by name);
      // sanitized to a fence-safe word, falling back to the classic tag.
      const safeTag = (t, fallback) => /^[A-Za-z0-9_-]{1,40}$/.test(String(t || '').trim()) ? String(t).trim() : fallback;
      const ptag = safeTag(opts.projectFenceTag, 'project_instructions');
      const ltag = safeTag(opts.loreTag, 'lore');
      const fence = '<' + ptag + '>\n' + projectInstructions + '\n</' + ptag + '>';
      const marker = '<' + ptag + '>';
      // Depth 0 (default) = the newest user turn. A configured depth raises the fence N
      // messages from the bottom; the target snaps to the nearest user turn at or above
      // that floor (the fence only ever rides user turns).
      // PREPEND, not append: the fence reads BEFORE the message's own words, so the final
      // tokens before generation are the story itself — the fence loads instincts first,
      // the living beat lands last (the old bottom-append put rules between the story and
      // the model's reaction, which read as an appended audit in the CoT).
      const depth = Math.max(0, Math.min(12, opts.projectDepth || 0));
      let targetIdx = out.length - 1 - depth;
      while (targetIdx > 0 && out[targetIdx].role !== 'user') targetIdx--;
      if (targetIdx >= 1) {
        const target = out[targetIdx];
        let placed = false;
        if (typeof target.content === 'string') {
          if (target.content.indexOf(marker) === -1) { target.content = fence + '\n\n' + target.content; placed = true; }
        } else if (Array.isArray(target.content)) {
          const t = target.content.find((p) => p && p.type === 'text');
          if (t) { if (String(t.text || '').indexOf(marker) === -1) { t.text = fence + '\n\n' + String(t.text || ''); placed = true; } }
          else { target.content.push({ type: 'text', text: fence.trim() }); placed = true; }
        }
        if (placed && targetIdx === tailUserIdx) tailLog.push({ name: 'Project instructions', text: fence });
      }
    }
    // Card re-injection (cast chats): the compiled character/persona blocks re-enter the
    // stack at a chosen depth once the conversation grows past a trigger size — models
    // grip instructions nearest where they write, and a long chat dilutes the top-of-
    // context card. The trigger is the estimated context size in tokens BEFORE this recall;
    // 0 = the off switch (never fires). The blocks are never trimmed.
    if (opts.cardReinject > 0 && (opts.cardBlock || opts.personaBlock)) {
      const estTokens = Math.ceil(out.reduce((n, m) => n + (typeof m.content === 'string' ? m.content.length : JSON.stringify(m.content || '').length), 0) / 4);
      const trigger = Math.max(0, parseInt(opts.cardReinjectAt, 10) || 0);
      if (trigger > 0 && estTokens >= trigger) {
        const depth = Math.max(1, Math.min(12, opts.cardReinject));
        // Same user-turn snap as the project fence and depth lore — the recall copy only
        // ever rides user turns.
        let ti = Math.max(1, out.length - depth);
        while (ti > 1 && out[ti].role !== 'user') ti--;
        const target = out[ti];
        if (target) {
          const text = [opts.personaBlock, opts.cardBlock].filter(Boolean).join('\n\n');
          const ltag = /^[A-Za-z0-9_-]{1,40}$/.test(String(opts.loreTag || '').trim()) ? String(opts.loreTag).trim() : 'lore';
          const fence = '<' + ltag + ':card recall>\n' + text + '\n</' + ltag + ':card recall>';
          const marker = '<' + ltag + ':card recall>';
          // PREPEND: the recall reads before the message's own words (Setting → Action order).
          let placed = false;
          if (typeof target.content === 'string') {
            if (target.content.indexOf(marker) === -1) { target.content = fence + '\n\n' + target.content; placed = true; }
          } else if (Array.isArray(target.content)) {
            const t = target.content.find((p) => p && p.type === 'text');
            if (t) { if (String(t.text || '').indexOf(marker) === -1) { t.text = fence + '\n\n' + String(t.text || ''); placed = true; } }
            else { target.content.push({ type: 'text', text: fence.trim() }); placed = true; }
          }
          if (placed && ti === tailUserIdx) tailLog.push({ name: 'Card recall', text: fence });
        }
      }
    }
    // Cache-friendly lore tail: dynamic hits (non-constant, no explicit depth) ride the newest
    // user turn ABOVE the project fence — facts, then rules, then the story. The system pile
    // holds only constants in this mode, so the provider's prefix cache covers everything else.
    // (Runs after the fence/card blocks so prepending lands on top of them.)
    if (opts.cacheSafeLore && loreCtx && loreCtx.items && loreCtx.items.length) {
      const ltagT = /^[A-Za-z0-9_-]{1,40}$/.test(String(opts.loreTag || '').trim()) ? String(opts.loreTag).trim() : 'lore';
      const tail = loreCtx.items.filter((it) => !(it.depth > 0) && !it.constant);
      if (tail.length) {
        let ti = out.length - 1;
        while (ti > 0 && out[ti].role !== 'user') ti--;
        if (ti >= 1) {
          const target = out[ti];
          const block = tail.map((it) => { const tag = String(it.label || 'world').replace(/[<>&]/g, ''); return '<' + ltagT + ':' + tag + '>\n' + it.text + '\n</' + ltagT + ':' + tag + '>'; }).join('\n\n');
          if (typeof target.content === 'string') target.content = block + '\n\n' + target.content;
          else if (Array.isArray(target.content)) {
            const t = target.content.find((p) => p && p.type === 'text');
            if (t) t.text = block + '\n\n' + String(t.text || '');
            else target.content.push({ type: 'text', text: block });
          }
          tailLog.push({ name: 'Lore', text: block });
        }
      }
    }
    // Send-time macros — CAST CHATS by default (opts.castMacros; set from the chat's character
    // field). Regular chats NEVER substitute: pasted documentation, changelogs, and prompt
    // examples that merely mention macro syntax must arrive exactly as typed. Within an
    // opted-in chat: TWO surfaces with TWO lifetimes. SYSTEM + fence macros refresh every
    // send ({{turn}} must say the current turn); MESSAGE-BODY macros are frozen by the
    // send path BEFORE this point (the stored text holds the resolved value — a rolled die
    // never re-rolls). This pass catches what's left live: the system copy and any macro
    // still standing in the newest user turn (dry-runs, probes, future callers).
    // Regular chats can OPT IN via Settings → Writing → "Prompt macros in regular chats"
    // (opts.enableMacros) — default off, so pasted syntax stays literal unless asked for.
    // Caller-supplied blocks (Constellation.artifacts builds today's list). The first entry sits
    // lowest, nearest the blocks above and the message's own words; the last one reads first.
    if (Array.isArray(opts.tailBlocks) && tailUserIdx >= 1) {
      for (const b of opts.tailBlocks) {
        if (!b || typeof b.text !== 'string' || !b.text.trim()) continue;
        const target = out[tailUserIdx];
        if (typeof target.content === 'string') target.content = b.text + '\n\n' + target.content;
        else if (Array.isArray(target.content)) {
          const t = target.content.find((p) => p && p.type === 'text');
          if (t) t.text = b.text + '\n\n' + String(t.text || '');
          else target.content.push({ type: 'text', text: b.text });
        }
        tailLog.push({ name: String(b.name || 'Note'), text: b.text });
      }
    }
    if (sink && typeof sink === 'object') {
      sink.tail = tailLog.slice().reverse();
      sink.original = newestStored;
    }
    if (opts.castMacros || opts.enableMacros) {
      const turns = list.filter((m) => m.role === 'user').length;
      if (out[0] && out[0].role === 'system' && MACRO_HINT.test(out[0].content)) {
        out[0] = { role: 'system', content: applySendMacros(out[0].content, turns) };
      }
      for (let i = out.length - 1; i >= 0; i--) {
        if (out[i].role !== 'user') continue;
        if (typeof out[i].content === 'string' && MACRO_HINT.test(out[i].content)) {
          out[i] = { role: 'user', content: applySendMacros(out[i].content, turns) };
        } else if (Array.isArray(out[i].content)) {
          const t = out[i].content.find((p) => p && p.type === 'text');
          if (t && MACRO_HINT.test(String(t.text || ''))) {
            const copy = out[i].content.map((p) => p === t ? { type: 'text', text: applySendMacros(String(t.text || ''), turns) } : p);
            out[i] = { role: 'user', content: copy };
          }
        }
        break;   // newest user turn only
      }
    }
    return out;
  }

  // ---- Black hole: a branch of the chat that never happened ----
  // `prefix` is the story exactly as it was last sent (plus the reply that came back after it),
  // so the provider's cache serves it again; `thread` is the ghost exchange so far
  // ([{ text, reply }]). Nothing is added or rewritten: no note, no wrapper, no prefill, no
  // macro substitution. Each line goes out as a plain user message, exactly as typed.
  // Nothing here is ever stored.
  // The story a Black hole turn carries. `sent` is the last request as it went out, so the
  // provider's cache serves it again; when the live conversation is exactly one reply longer,
  // that reply is added, so the model sees what it just wrote. The story always ENDS on a reply
  // of the model's that has words in it: a message of the author's that got no reply (a send
  // that failed) and a reply that stopped before its first word are left out of the request,
  // and stay in the chat untouched. With no such reply, only the opening instructions remain.
  function ghostStory(sent, live) {
    const copy = (m) => { const o = { role: m.role, content: m.content }; if (m.reasoning_content) o.reasoning_content = m.reasoning_content; return o; };
    const l = Array.isArray(live) ? live : [];
    const hasSent = Array.isArray(sent) && sent.length > 0;
    const out = (hasSent ? sent : l).map(copy);
    const newest = l[l.length - 1];
    if (hasSent && l.length === out.length + 1 && newest && newest.role === 'assistant' && newest.content) out.push(copy(newest));
    let end = 0;
    for (let i = 0; i < out.length; i++) if (out[i].role === 'assistant' && out[i].content) end = i + 1;
    if (!end) for (let i = 0; i < out.length && out[i].role === 'system'; i++) end = i + 1;
    return out.slice(0, end);
  }
  function ghostTurn(prefix, thread, text) {
    const out = (Array.isArray(prefix) ? prefix : []).map((m) => {
      const o = { role: m.role, content: m.content };
      if (m.reasoning_content) o.reasoning_content = m.reasoning_content;   // kept as it was sent: the cache reads it
      return o;
    });
    let open = null;   // a ghost turn that got no reply: the next line continues it
    const author = (t) => {
      if (open && out[out.length - 1] === open) { open.content += '\n\n' + t; return; }
      open = { role: 'user', content: t };
      out.push(open);
    };
    (Array.isArray(thread) ? thread : []).forEach((t) => {
      if (!t || !t.text) return;
      author(String(t.text));
      if (t.reply) { out.push({ role: 'assistant', content: t.reply }); open = null; }
    });
    author(String(text || ''));
    return out;
  }


  // ---- Artifacts on the wire ----
  // A page the model wrote travels as a fenced block whose language line is artifact-html
  // followed by the title ("```artifact-html Market stall at dusk"). On the wire a FINISHED page
  // in an earlier reply is replaced by one line: the user already has the page, and resending its
  // code on every later turn would cost thousands of tokens each time. The chat file is never
  // touched, and a page goes out in full only when the user ticks "Include code in my next
  // message" (artifactTailBlocks).
  const ARTIFACT_LANG = 'artifact-html';
  const ARTIFACT_FENCE_RX = /^ {0,3}```artifact-html[ \t]*(.*)$/;
  const CLOSE_FENCE_RX = /^ {0,3}```[ \t]*$/;
  function artifactFences(text) {
    const src = String(text || '');
    const lines = src.split('\n');
    const out = [];
    let i = 0;
    let at = 0;   // char offset of line i
    while (i < lines.length) {
      const line = lines[i];
      const m = ARTIFACT_FENCE_RX.exec(line);
      if (!m) {
        // Any other fenced block is skipped whole, so an example of the syntax inside an
        // ordinary code block is never mistaken for a page.
        const open = /^ {0,3}(`{3,}|~{3,})/.exec(line);
        if (open) {
          const closer = new RegExp('^ {0,3}' + (open[1][0] === '`' ? '`' : '~') + '{' + open[1].length + ',}[ \t]*$');
          do { at += lines[i].length + 1; i++; } while (i < lines.length && !closer.test(lines[i]));
          if (i < lines.length) { at += lines[i].length + 1; i++; }
          continue;
        }
        at += line.length + 1;
        i++;
        continue;
      }
      const start = i;
      const charStart = at;
      at += line.length + 1;
      i++;
      const body = [];
      while (i < lines.length && !CLOSE_FENCE_RX.test(lines[i])) { body.push(lines[i]); at += lines[i].length + 1; i++; }
      const complete = i < lines.length;
      out.push({
        title: m[1].trim(), code: body.join('\n'), lines: body.length, complete,
        start, end: complete ? i : lines.length - 1,
        charStart, charEnd: complete ? at + lines[i].length + 1 : src.length,
      });
      if (complete) { at += lines[i].length + 1; i++; }
    }
    return out;
  }
  function artifactStub(f) {
    return '[artifact "' + (f.title || 'Untitled') + '" | HTML, ' + f.lines + ' lines | kept in the chat for the user; its code is not resent. To change the page, write it again in full in a new artifact-html block.]';
  }
  // Wire-only: every FINISHED page becomes its one-line stub. Prose, ordinary code and a page
  // that was cut off mid-write are left exactly as they are.
  function collapseArtifacts(text) {
    if (typeof text !== 'string' || text.indexOf(ARTIFACT_LANG) === -1) return text;
    const lines = text.split('\n');
    const fences = artifactFences(text).filter((f) => f.complete);
    for (let k = fences.length - 1; k >= 0; k--) {
      const f = fences[k];
      lines.splice(f.start, f.end - f.start + 1, artifactStub(f));
    }
    return lines.join('\n');
  }
  // For the typewriter: the reply cut into prose segments and page segments, so a page that is
  // still being written is never shown as a wall of code.
  function splitArtifactFences(text) {
    const src = String(text || '');
    const segs = [];
    let pos = 0;
    for (const f of artifactFences(src)) {
      if (f.charStart > pos) segs.push({ type: 'text', text: src.slice(pos, f.charStart) });
      segs.push({ type: 'artifact', title: f.title, lines: f.lines, complete: f.complete });
      pos = f.charEnd;
    }
    if (pos < src.length) segs.push({ type: 'text', text: src.slice(pos) });
    return segs;
  }
  // What the model is told. It rides the newest user turn, and only while artifacts are on for
  // the chat; the system prompt never changes.
  const ARTIFACT_NOTE = [
    '<artifacts>',
    'You may build an interactive page for the user: ONE self-contained HTML file in ONE fenced code block whose language line is `artifact-html` followed by the page title, like `artifact-html Market stall at dusk`. Do this only when the user asks for a page, a scene, a chart, a diagram or a tool to look at, never on your own.',
    'Rules: plain HTML, CSS and JavaScript, everything inline. No external scripts, stylesheets, fonts, images, and no network requests of any kind: the page runs sealed, offline, with no access to this app. Keep it under 300 lines. Say in your prose what the page shows.',
    'An earlier reply may carry a line like [artifact "..."]: that page is kept for the user and its code is not resent, so to change it write the complete page again in a new block, unless its code appears below.',
    '</artifacts>',
  ].join('\n');
  // The blocks Constellation adds for this send. First in the list = lowest on the wire, nearest
  // the message's own words. `includes` = [{ title, code }] the user ticked; `noteOn` = the model
  // is told about artifacts on this send.
  function artifactTailBlocks(includes, noteOn) {
    const blocks = [];
    for (const a of (Array.isArray(includes) ? includes : [])) {
      if (!a || typeof a.code !== 'string' || !a.code.trim()) continue;
      const title = String(a.title || 'Untitled').replace(/["<>&]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'Untitled';
      blocks.push({ name: 'Included code: ' + title, text: '<artifact_code title="' + title + '">\n```html\n' + a.code + '\n```\n</artifact_code>' });
    }
    if (noteOn) blocks.push({ name: 'Artifacts note', text: ARTIFACT_NOTE });
    return blocks;
  }


  // ---- the sliding context window ----
  // If a token cap is set, drop the OLDEST middle turns from what's sent (keeping the
  // system message + the latest turn) until the estimate fits. The saved conversation
  // is never touched — this only trims the array handed to the API.
  function trimForApi(contextWindow, msgs) {
    const win = Number(contextWindow) || 0;
    if (!win) return msgs;
    const sys = msgs[0] && msgs[0].role === 'system' ? msgs[0] : null;
    let body = sys ? msgs.slice(1) : msgs.slice();
    if (body.length <= 1) return msgs;
    const est = (arr) => Math.ceil(arr.reduce((n, m) => n + (m.content || '').length + (m.reasoning_content || '').length, 0) / 4);
    while (body.length > 1 && est(sys ? [sys].concat(body) : body) > win) body = body.slice(1);
    while (body.length > 1 && body[0].role === 'assistant') body = body.slice(1);   // keep it leading with a user turn
    return sys ? [sys].concat(body) : body;
  }

  return { ghostTurn: ghostTurn, ghostStory: ghostStory, ARTIFACT_LANG: ARTIFACT_LANG, ARTIFACT_NOTE: ARTIFACT_NOTE, artifactFences: artifactFences, collapseArtifacts: collapseArtifacts, splitArtifactFences: splitArtifactFences, artifactTailBlocks: artifactTailBlocks, MACRO_HINT: MACRO_HINT, lastUserIndex: lastUserIndex, estTokens: estTokens, buildSystem: buildSystem, applySendMacros: applySendMacros, composeUserContent: composeUserContent, toApiMessages: toApiMessages, trimForApi: trimForApi };
})();

// Node-side export for the unit suite (additive — the browser path never touches this).
if (typeof module !== 'undefined' && module.exports) module.exports = Constellation.compose;
