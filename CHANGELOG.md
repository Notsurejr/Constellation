# Changelog

## v0.12.15 — Zenith

The app keeps its speed however long it stays open, and every imported character card shows its own picture.

### Fixed

- **A second cause of the slowdown after long use is fixed: the star field.** The sky started another drawing loop every time its window was shown again (every return to the app, every wake from sleep), and none of those loops ever stopped. Each one cost about 1.7 ms in every single frame, so after about a hundred wake-ups a frame took 180 ms and the app drew five frames a second, all the time, even with nothing happening. Typing, scrolling and menus all waited a fifth of a second. A restart cleared the loops, which is why restarting always helped for a while. The sky now keeps one loop, whatever the window does. (The other cause, the engine giving up on the graphics card, was fixed in v0.12.14.)
- **An imported character card shows its own picture.** A PNG card carries its picture inside the file, but the importer looked at the avatar address in the card's data first and tried to download that. When the address was dead, or answered with a picture over 600 KB (one Janitor card's did, at 966 KB), the card came in with no picture at all. The picture in the file now always wins; the address is only tried for a JSON card, which carries none. A card that was imported without its picture gets it back when it is imported again (same name and creator, so it is the same character and its chats stay linked).

### Changed

- **The diagnostics report shows how many times the star field is drawn per frame.** One is right; the number climbed with every wake-up before the fix, and nothing else in the report showed it. The frame rate in that report is counted on the wall clock now, so it stays true even when the engine's own frame clock runs strangely.
- **The diagnostics report holds no chat text any more.** Two of its notes carried the opening words of a paragraph and the colour word a glow sat on. They now carry the paragraph's kind and offset, and the colour's code.
- The test app keeps drawing while another window covers it, so a check that waits for a frame no longer hangs when someone is working in front of it.

The automated test suite now runs 274 checks (147 unit, 101 end-to-end, 26 chaos).

Upgrading is safe: chats, settings, keys, lorebooks and panes keep their state.

## v0.12.14 — Perihelion

The app no longer turns slow after a long session, the page no longer jumps up the chat when a reply finishes, and everything it is built on is brought up to date.

### Fixed

- **The app no longer turns slow after it has been open a long time.** The engine restarts its graphics process whenever it dies, as it can around sleep and wake, but after the third time in a session it gave up on the graphics card and drew everything on the processor instead. That limit is now switched off, so the card is always tried again. If it is ever gone for good, the app says so once, because a restart brings it back.
- **The glow on a colour word comes back when you return to a line.** It went out when you scrolled away and then stayed dark on that same line, because to the app nothing looked changed.
- **The page no longer jumps up the chat when a reply finishes.** If you were reading inside a long reply as it finished, and an earlier reply opened with the same words (a status box at the top of every reply), the app looked for the paragraph at the top of the screen by its opening words, found the earlier one, and jumped there. It now looks inside the same reply.
- **The glow that sits on a colour word** is parked where the word lands. A fresh message slides up into place when a chat opens, and the glow used to be parked wherever the slide had got to, so it could sit a few pixels low.

### Changed

- **Dependencies brought up to date.** Electron 31 to 45 (the engine inside the app moves from Chrome 126 and Node 20 to Chrome 156 and Node 24), electron-builder 24 to 26, `openai` 4 to 7 and `@huggingface/transformers` 4.2 to 4.3. This closes the high-severity advisories against the old Electron, the old builder and the old transformers. Saved API keys keep working: a key locked by the old Electron opens with the new one. The tests and the installer build now run on Node 24.
- **The diagnostics report shows the graphics.** Whether the card is in use, each time the graphics process died, when the machine slept and woke, and the frame rate over the last six minutes, so a slowdown can be placed in time.
- **A smaller package.** The new embedding runtime brings its binaries for five systems. Only the Windows x64 ones are packed now: the installer is 177 MB, against 236 MB without the cut. It is still 14 MB above the previous release, which is Electron itself being larger.

### Removed

- **The icon tool.** The app icon is written by the icon script itself now. The icon file is unchanged, byte for byte.

The automated test suite now runs 272 checks (147 unit, 99 end-to-end, 26 chaos).

Upgrading is safe: chats, settings, keys, lorebooks and panes keep their state.

## v0.12.13 — Singularity

The Black hole becomes a mode of the chat window, with a sky of its own; attachments get stars beside the scroll bar; and the thinking level moves into the top bar.

### New

- **The Black hole is a mode of the chat window.** Turn it on from the top bar and the story stays where it is, a little quieter. What you write goes in under a line that says it is not saved, the model answers right there, and turning it off takes all of it away. Nothing is stored, and the Black hole empties when the story gets a new reply or the chat changes. While it is on the whole chat sits inside a black hole: a bright ring runs around the chat, an accretion disk glows, stars fall in toward it, and the app takes the color of the disk.
- **Attachment rail.** A star beside the scroll bar for every message that carries a file, set where that message sits in the chat. Hover a star to see the file (a picture shows its thumbnail) and the words it came with; click to travel to the message. A star whose message is on screen rests dim, and the others burn. An image is a four-point star, audio a ringed one, a file a streak. Nothing is stored, and there is no setting.
- **Thinking control in the top bar.** The thinking level of the chat sits beside the model pick, so it no longer takes a trip into Settings. It is the same setting: change it in either place and both agree. Off keeps the level, so switching back on returns to it. In the Black hole the control holds the Black hole's own level, and the chat's does not change.

### Changed

- **Inline code has a hairline at each side** and nothing behind the word, in place of the tinted chip. The colour still follows your accent.
- **The story the Black hole carries ends on the last reply of the model that has words in it.** A line of yours that got no reply (a send that failed), and a reply that stopped before its first word, are left out of the request and stay in the chat untouched. Before, an empty reply, or two of your messages in a row, could go out.

### Removed

- **The Black hole panel.** The Black hole now lives in the chat window itself.

The automated test suite now runs 270 checks (147 unit, 97 end-to-end, 26 chaos).

Upgrading is safe: chats, settings, keys, lorebooks and panes keep their state.

## v0.12.12 — Event Horizon

A place to talk things through with the model without touching the story, LaTeX symbols drawn as real characters, and the writing coach retired.

### New

- **Black hole.** A branch of the chat that never happens. Open it from the top bar, where the writing coach used to be, write anything, and the model answers with the story in front of it, read-only. Each turn sends the story exactly as it was last sent, so the provider’s cache serves it again, then the lines of that thread and your new line as plain messages: nothing is added, no note and no prefill. If you want the model to step out of the story and answer as itself, say so in your line. Nothing here is saved, nothing joins the story’s context, and the thread is gone when the app restarts or you switch chats. The thread has its own thinking level, and a cost line shows the size of the story and of the thread.

### Removed

- **The writing coach and its journal.** The coach panel is gone; the Black hole sits in its place. Its journal file is deleted the first time this version starts, and backups no longer carry it (backups made by earlier versions still restore; their journal is ignored).

### Changed

- **LaTeX symbols in prose.** Arrows, Greek letters and operators that a model writes as LaTeX (`$\rightarrow$`, `$\alpha \ge 2$`) are drawn as real characters. It is display only: a symbol that is not on the list, and all code, stay exactly as written.

The automated test suite now runs 250 checks (133 unit, 91 end-to-end, 26 chaos).

Upgrading is safe: chats, settings, keys, lorebooks and panes keep their state.

## v0.12.11 — Vitrine

Constellation can show pages the model writes for you: a page, a scene, a chart or a little tool, drawn live inside the reply and opened by a click into a sealed preview. Opt-in, and off until you turn it on.

### New

- **Artifacts (opt-in).** Pages the model writes inside a reply: ask for a page, a scene, a chart or a tool and it arrives as a live page drawn in the reply, opened by a click into a full preview. The page runs sealed: its own scheme, no network, no storage, no reach into the app, your files or your keys. Off by default and never on by surprise: with the switch off the model is never told, and the note that tells it rides your newest message only, so the system prompt and the cached conversation never change. Later turns carry a single line in the page's place instead of its code; tick "Include code in my next message" to send it once when you want a change. Settings → Generation → Artifacts holds the look (the page, or a compact card), the switch (per chat, or one-shot) and open-automatically. A page is drawn only while it is on screen, and "What was sent" lists the newest turn as named blocks: your message, lore, project instructions, the artifacts note, any ticked code.

### Hardened

- Browser permission requests are denied app-wide, a frame may only load the app's own page or an artifact document, and nothing a page contains is ever parsed as markup in the app.

Upgrading is safe: chats, settings, keys, lorebooks and panes keep their state. Artifacts arrive off; nothing changes until you turn them on.

## v0.12.10 — Starlight

A polish pass on how the app reads — the color glow, color words, quotes, the sky, corner radii and the small text — plus a fix for overlay panels that had stopped scrolling, and glm-5.4 in the stock model list.

### Fixed

- **Overlay panels scroll again.** Lorebook, Bookmarks, Craft, Shortcuts, the Request inspector and the Sky map had stopped scrolling. Only Settings was built to scroll inside its panel; the others clipped anything taller than the panel, so the bottom of a long page was out of reach. Every panel now scrolls its body between a fixed header and footer.

### New

- **glm-5.4** is in the stock GLM model list. If you installed before this version, your connection keeps its own list: add it by hand under Settings → System → Connection → Models.

### Changed

- **The color glow follows the word.** Instead of bars along the window edges, one soft light sits on the color word, in a pastel of its hue. The setting is now Glow falloff (soft, even, tight) — the old soft-light and overlay blends emitted no light over the black sky, and screen looked the same as normal. A saved old value falls back to soft.
- **Color words are a softer tint.** The hue stays, the saturation comes down, and no tint drops below 4.5:1 contrast. Everyday words (fog, dawn, wine, rose) only count as colors inside a clear color phrase, and a capitalized color word used as a name (“Amber said”) is left alone.
- **Curly quotes in prose.** Quotes and apostrophes display as typographic marks. Code, panes and your stored text are untouched, and the Cast card view still shows a card exactly as the model receives it.
- **A fuller sky.** About twice the stars at 1×, a hint of your accent in the tinted stars and the halos of bright ones, and a faint horizon wash that shifts with the mood. The story constellation is larger and luminous.
- **One corner radius and one top light per layer** (card 8px, response window 6px, pane 6px). With a response window on, the card behind it is a quiet matte.
- **Readable small text.** The faintest text tier goes from 3.1:1 to 5:1 contrast, and the language tag on a pane is easier to read.
- **Speech and marks.** A marked word is a soft wash instead of an underline that reads as a link. Projected speech is larger, letter-spaced and tinted with the accent. A speaker's name carries its own hue, and Dramatis narration is size-matched to its dialogue.
- **Inline code follows your accent** (a fixed lavender had survived earlier).
- **Tinted frost** is washed with your accent, and **the nebula** has more presence.

Cosmic events are unchanged.

The automated test suite now runs 198 checks (102 unit, 70 end-to-end, 26 chaos). This release adds checks for the scrolling panels and for the appearance math.

Upgrading is safe: chats, settings, keys, lorebooks and panes keep their state.

## v0.12.9 — Framed

### Fixed

- **Sidebar portraits fit their frame.** Cast chat portraits in the sidebar rendered as a zoomed-in patch of the artwork — the scaling rule was on the wrong element. The avatar now scales to fill its 36×36 tile, cropped and centered like the Cast gallery tiles.

Upgrading is safe: chats, settings, keys, lorebooks and panes keep their state.

## v0.12.8 — Northern Lights

A full visual polish pass — dark native controls, unified chrome with monochrome icons, a reworked sidebar, and a two-column Settings — plus the fix that makes drag-and-drop accept real OS file drags on the message canvas everywhere.

### Fixed

- **Drag-and-drop on the message canvas.** Real OS file drags were silently rejected by the chat area (a `files.length` check that never passes during a drag's protected mode) — drops now work on the canvas, with a drag-over highlight and a hint toast when a recognized export lands in the prompt box.

### Changed

- **Dark native controls.** Checkboxes, selects, and scrollbars render dark app-wide — unchecked boxes stop drawing as bright white squares on the sky.
- **Unified chrome.** Topbar tools are crisp monochrome SVG icons grouped with hairline dividers; every modal and overlay shares one surface language with a sticky header and footer; Settings and Lorebook gained a header close button.
- **Message header row.** The hover action bar shares a row with the speaker label, so it can never overlap short messages.
- **Sidebar redesign.** A dimming scrim behind the drawer, one compact header row (New chat + Import + New folder), flush-left chat rows with hover action pills, a clean accent rail for pinned chats, 36×36 character portraits, and folder guide lines with count badges.
- **Two-column Settings.** Writing, Generation, and Appearance regroup into paired grids with subhead dividers, sticky headers, and quieter field descriptions — tab and section order unchanged.
- **Chronicle side-by-side.** On wide windows the story column re-centers beside the open Chronicle panel — both fully legible, zero overlap.
- **Cast gallery first.** Personas collapse behind a one-line bar; the search bar aligns with the card grid.
- **Accent harmonization finished.** The last hardcoded periwinkle literals now derive from your accent — an Ember accent carries the whole app with zero blue clash.

### If you're catching up

v0.12.6 added the automated test suite (167 checks across unit, end-to-end, and chaos) plus hardening fixes; v0.12.7 brought the Chat Importer for Claude, ChatGPT, Gemini, AI Studio, SillyTavern, Obsidian, and Constellation backups.

Upgrading is safe: chats, settings, keys, lorebooks and panes keep their state.

## v0.12.7 — Port of Call

The chat importer arrives — bring conversations from other platforms into Constellation as native sessions ready to continue — alongside a three-layer automated test suite (167 checks) that now guards the whole app.

### New

- **Chat Importer.** Drop or pick chat exports from other platforms and preview them before importing as native Constellation sessions. Supported: Anthropic exports (conversations.json + single-chat), ChatGPT exports (mapping trees, active branch walked), Google AI Studio JSON, SillyTavern .jsonl (swipes become variants), Constellation JSON backups (multi-session checklist, native fields preserved), and four markdown dialects (Claude exports, ChatGPT/Gemini raw MD, Obsidian callouts including Constellation's own export round-trip, AI Studio pastes). An open-ended fallback detects common speaker patterns in unknown formats, and fully custom markers with a live re-parsing preview handle anything else.
- **Import Preview modal.** Detected format badge, editable title, turn and token counts, warnings strip, per-chat checklist for multi-chat files with search and select-all, thinking-block and system-prompt toggles, role swapping, and a live preview of the first parsed turns — everything shown exactly as it will be saved.
- **Smart drag-and-drop routing.** Dropping files on the prompt box attaches them as context (as always — the composer stays attachments-only). Dropping files on the message area above the prompt box — the empty starfield of a new chat included — routes recognized chat exports: an in-use chat takes the export as an attached reference with a ping, a fresh chat opens the preview modal. Character-card JSON still routes to The Cast from anywhere.
- **Import button in the sidebar.** The ⤓ button under New chat opens a file picker for .json/.jsonl/.md/.txt exports — same preview modal, same confirm.

### Added

- **Three-layer automated test suite** (`npm run test:unit` / `test:e2e` / `test:chaos` / `test:all` — 167 checks): 88 pure-Node unit tests covering the request/response engines, import parser, card compiler and settings; 53 end-to-end checks booting the real app over CDP (boot health gate, full-shape fixture rendering, feature regressions, streaming, the importer itself); 26 chaos checks fuzzing hostile cards, corrupt files, injection vectors and broken network streams. Runs in CI on every push.

## v0.12.6 — Dry Dock

A hardening round: every bug surfaced by the new regression/chaos test suite is fixed, and the suite itself ships in the repo (three layers, 125 automated checks).

### Fixed

- **Save-in-place keeps its raw text.** Editing a reply and choosing "Save in place" updated the visible message but left the stored source stale — Copy, re-editing the same message, and the 👁 Raw view showed the pre-edit text until reload. The raw source now updates with the edit.
- **A mid-stream chat switch can no longer contaminate the new chat.** If a reply was still streaming and you switched chats, the late reply could land in — and persist into — the wrong conversation. Switching now aborts the in-flight stream cleanly (composer unlocked immediately, no spurious error toast), and a stream that was started in one chat can never write into another.
- **Corrupt session files can't become phantom chats.** A parseable-but-wrong-shape session JSON file (an array or a bare value) used to appear as an empty chat with a broken identity; such files are now skipped, and loading one yields a clean empty session.
- **Hostile character-card PNGs are capped.** A crafted card could carry a compressed chunk that inflated to gigabytes inside the app at import. Decompression is now capped at 8MB — oversized chunks fail the import cleanly.

### Added

- **A regression + chaos test suite** (`npm run test:unit` / `test:e2e` / `test:chaos` / `test:all` — 125 checks): pure-Node units for the request/response engines, a full end-to-end boot-and-drive suite over CDP, and a chaos layer fuzzing hostile cards, corrupt files, injection vectors and broken network streams. Internal quality infrastructure — no behavior changes beyond the fixes above.

## v0.12.5 — Slipstream

A performance round, measured before and after with a benchmark harness: large chats load about twice as fast, replies land without the finishing stutter, saves never block the app, and fenced panes behave like props instead of typewriters.

### New

- **Panes print at arrival speed.** Fenced panes no longer type out character-by-character at the reveal rate: while a fence is still arriving, its content prints as fast as the model sends it; a fence that has already closed never drags the rest of the reply out with it — prose resumes normal pacing right after the pane.
- **Word wrap is the default for code panes.** Long lines wrap instead of overflowing sideways; the ghost toggle on the pane unwraps to raw lines when you want them.

### Fixed

- **Cast chats kept their re-injection settings.** A bug from the module split made every autosave wipe the per-chat fence tag and the card re-injection depth from disk — cast chats silently lost their card recall after the first send. Fixed, with a regression test against the save file itself.
- **The v0.12.4 voice polish actually ships here.** The Chiaroscuro / Glass / Acoustic polish described in the v0.12.4 notes missed the published build (that release commit carried only the changelog and version) — this is the first exe with it.

### Changed

- **Large chats load about twice as fast.** A 100-turn chat's render dropped from ~350–430ms to ~170ms — the color-word scanner had been compiling a ~200-alternative regex for every text node it touched; it compiles once now.
- **Replies land without the stutter.** The tick that finishes a reply no longer drops frames — its worst case went from ~49ms to ~36ms with streaming ink on, ~14ms without.
- **Saves never block the app.** Chat autosave moved off the main process and writes atomically (temp file + rename) through a per-chat queue — a crash mid-save can never tear a session file, and saved chats stay human-readable.
- **The sidebar stops rebuilding on every send.** Routine autosave updates the active chat's row in place; full refreshes still run for renames, folders, pins and deletes. Character cards load from a file-stat cache.
- **Color-word scanning throttles during scroll and streaming** — at most one scan per ~100ms, with a trailing pass that settles the glow where you stopped.
- **Wide panes stay inside the response window.** The wide-pane bleed now stops at the frame's inner edge inside response-window treatments; outside them it still reaches toward the column edges.

## v0.12.4 — In Full Voice

### New

- **Audio attachments.** The file picker accepts .mp3, .wav, .ogg, .m4a, .aac, .flac and .webm (up to 15MB). Audio rides to the model as a standard `input_audio` part with the correct format declared, so audio-understanding models — the Gemini family in particular — receive the actual acoustic features: speaker style, diarization, emotion, heavily character-acted delivery. Chips carry a ♪ mark and size label; the hover eye and send-attachments rules work exactly as for images. Text-only models will reject audio with an error toast — switch to an audio-capable model (e.g. Gemini) and retry.

### Fixed

- **Spaced emphasis stopped double-breaking.** `* Mmm… *` — emphasis with spaces inside the marks — turned into a bullet list with a raw trailing asterisk, and `*Mmm… *` showed its leading asterisk raw. The renderer now tightens those spaces when the content carries a spoken-punctuation signal (ellipsis, em-dash, quotes); genuine bullets ("* buy milk") and math ("2 * 3 * 4") never match.
- **Emphasis inside line-level grammar renders.** `<<`, `@`, `^` and `%%` lines emit raw HTML wrappers, which Markdown treats as atomic — `*italics*` inside a slug line or interlude showed literal asterisks forever. Those lines now render bold/em and the grammar registers properly (macro tokens still keep their braces).

### Changed

- **Dialogue voice polish.** Chiaroscuro drops its background wash (the per-fragment boxes and seams — pure typography now, with the halo moved to the quote marks); Glass drops horizontal padding (the seam source); Noir drops per-fragment border bars; Acoustic's soundwave refines to a finer, dimmer hairline.
- **Cadence marks go neutral.** Dashes and ellipses render in the text's own ink at reduced opacity instead of accent-colored — a coherence rule for the whole layer: color means voice or grammar emphasis, neutral ink means timing, red means hidden.

## v0.12.3 — Stagecraft

The rendering systems audited, fixed, and rebuilt for performance on the page: dialogue voices that stage volume and timing, a grammar that grew four new registers, and panes for instruments, verses and dreams.

### Fixed

- **Quote marks stopped reverting to base color.** When a quote contained inline markup (`*emphasis*`, `**bold**`, `{{whispers}}`), the quotation marks wrapped *outside* the dialogue span — so every voice's quote styling missed them and marks randomly looked plain. Marks now wrap identically in every case.
- **Spaced emphasis around quotes renders.** `** "…" **` with spaces inside the emphasis is invisible to standard Markdown — models write it constantly and the asterisks showed raw. The renderer now tightens exactly those spaces before parsing.
- **Emphasis outside quotes survives the voice.** `**"…"**` keeps its bold under every dialogue voice, and grammar registers (whispers, alien speech) keep their own color and type inside quotes — the voice no longer swallows them.
- **Measurement artifacts stop hijacking quotes.** `5'10"` — a straight quote right after a digit with nothing spoken after it — no longer opens a dialogue span that swallows half a paragraph. Curly quotes carry direction; only straight quotes are ambiguous, and they get the guard.
- **Cadence marks never touch fenced text.** The timing pass walks all ancestors now — dotted leaders and dashes inside logs, diffs and panes stay exactly as written.

### New

- **Dialogue voices, rebuilt.** Chiaroscuro (ambient back-halo, gilded marks), Glass (chiseled capsules with a top edge highlight), Editorial (tapered margin rule, bookplate ink), Acoustic (solid warm speech over a real hairline soundwave), Dramatis (stage contrast) — plus a sixth voice, **Noir**: ink-and-amber, crisp weight, bracketed-feel quotes. No blurring anywhere: depth comes from washes and shadows, never text effects on body text.
- **Vividness dial.** Subtle / Balanced / Vivid scales how strongly the voice stages itself.
- **Speaker-accented quotes.** When a line opens with `Name: "…"`, the quote marks take that speaker's color — the same deterministic hue system the comms transcripts use. No syntax the model has to learn.
- **Four new grammar registers.** `++projected++` (booming speech), `^^lifted^^` (melodic, drawn delivery), `!! impact lines` (full-width kinetic beats), and a lone `...` line as a silent beat — dead air that physically takes up time. Plus `[[!alert]]` urgent messages and inline `[micro-beats]` — tiny bracketed physical cues between spoken lines that render as recessed small-caps stage sparks.
- **Timing with direction.** The cadence pass now distinguishes hard cutoffs (`—"`, tight and abrupt) from trailing fades (`…`, softly tapered) and mid-line pivots — and when a quote ends in a cutoff and the next voice answers, the gap tightens so interruption reads as interruption.
- **Three new pane fences.** ```hud / ```status renders instrument readouts — key/value rows, `[|||....]` ratio bars, `[STATUS CHIP]` lines. ```verse / ```chant gives centered ruled literary framing where every line stays its own row. ```memory / ```dream wraps flashbacks and dream logs in soft misty glass.
- **Grammar style presets.** Literary (default) / Stage / Kinetic / Monochrome — four tunings of the registers, from quiet bookish to cinematic.
- **Redaction styles.** `||gated text||` hides as the classified bar (default), frosted blur, or animated static — all reveal cleanly on hover.
- **Live preview in Settings → Appearance.** A sample passage renders through the real pipeline and updates the moment you change voice, vividness, grammar style or redaction style.

### Changed

- Pane polish: engraved corner brackets on placards, ruled stationery lines on notes, quiet badges on comms speaker tags. Prose panes render `**bold**` and `*italics*` written inside them. Copy always keeps the exact original text.

Upgrading is safe: chats, settings, keys, lorebooks and panes keep their state. Voices default to off as before; the new registers are taught only when Immersion grammar and Diegetic panes are enabled.

## v0.12.2 — Full Discipline

### Fixed

- **Lorebook entries were being sent twice.** An entry without a depth setting rode in the system prompt's `# World` section *and* was injected again at the bottom of the message stack — every plain entry cost double tokens on every send. Fixed: depth-0 entries go to the system pile once; only depth-assigned entries ride the stack.
- **Depth-injected lore and card recall could land inside a past assistant turn.** The project fence already snapped its target to user turns; depth lore and the card recall now snap the same way, so `<lore:…>` fences never prepend into the model's own past replies (where they tangled with preserved thinking and taught the model the tag from the wrong side).
- **Macro tokens keep their braces everywhere.** `{{turn}}`, `{{roll:2d6}}`, `{{random:…}}`, `{{time}}`, `{{date}}` are syntax, not prose — they display literally on screen in regular chats, cast chats, and panes, instead of having their braces eaten by the whisper renderer. Other `{{…}}` braces still whisper.
- **Tagged code fences are untouched by pane styling.** Inside ```ts, ```py and friends, braces, brackets and pipes stay exactly as written — a template snippet displays truthfully.

### New

- **Cache-friendly lore** (Settings → Writing, off by default). Constant lore entries stay in the system prompt; dynamic lore hits — keyword matches and smart-scored passages — ride the newest message instead. The system prompt and conversation history then stay byte-identical across turns, so the provider's prompt cache covers the whole conversation instead of being re-billed whenever lore fires or expires. On 100k+ token chats this is the difference between full-price prefill and ~0.1–0.25× cached reads (z.ai caches automatically; OpenRouter routes for cache warmth; Claude gets the flag it needs). The context meter's hover now shows what percentage of the last send the provider served from cache.
- **Lorebook keys match at word boundaries, with `*` wildcards.** `war` no longer fires inside "warm", "award" or "warring"; `warp*` catches warping and warpdrive. Keys in non-Latin scripts (CJK and friends) match by substring, where word boundaries don't exist.
- **World budget is a setting** (Settings → Writing, default 8,000 characters, 2k–64k) instead of a hardcoded cap — priority still decides who fits.
- **Every lore entry rides in its own `<lore:Title>` fence** in the `# World` section, so the model can attribute each fact to its source instead of reading an unmarked pile.
- **Prose panes render emphasis.** `**bold**` and `*italics*` written inside ```placard, ```note and ```news fences render as emphasis — model-habitual asterisks never show raw.
- **`||text||` inside a pane renders as the pane's quiet dim redaction** (no pipes, no bars) — the immersion grammar's habit-mark degrades gracefully inside fences.
- **Two teaching toggles.** Settings → Generation → **Diegetic panes** (on by default) teaches the model every fence convention with the restraint rules and the division of labor. **Prompt macros in regular chats** (off by default) lets regular RPs opt into `{{turn}}`/`{{roll}}`/`{{random}}` — cast chats always have them.

## v0.12.1 — Field Guides

### New

- **Code panes grew four more registers.** ```diff fences render changed records — insertions pale green, deletions struck dim rose (corrupted logs and edited drafts, and models already write diffs natively). ```comms fences render text threads as transcripts — speaker tags in a per-name hue, quiet timestamps, never bubbles. ```news fences render torn articles — masthead, headline, justified serif under a double rule. And inside any pane, a quiet convention now renders on its own: `{{whispered asides}}` as faint italics, `[REDACTED]` and friends as dim spaced brackets, `[illegible]` as faded text, `████` runs as faded ink — always on, never black censor bars.
- **The ```file dossier joined the pane family** — one glass base for every fence, with its accent left rule and header tint kept.
- **Field guides.** Five short manuals now live in [docs/guides/](docs/guides/), linked from the README: **Diegetic panes** (every fence convention plus a paste-ready prompt block), **Immersion grammar** (the typographic registers and their restraint rules), **Lorebook authoring** (keys, suppressors, pickups, smart entries, the tuning knobs, the test bench), **Macros** (`{{turn}}`, rolls, randoms, freeze-at-send semantics, the anti-rut trick), and the **Context system map** (the exact wire, for power users).

### Fixed

- **Pane text size is uniform.** Classic's size was the right one; the other pane styles now match it, and the ```file dossier — which still carried its own smaller size from the old treatment — was folded into the same fix.

### Changed

- Pane text carries tabular numerals (number columns align), a quiet accent selection color, and accessibility labels; hollow fences no longer render as empty slivers. Copying a pane always copies the exact original text, whatever the renderer did to it.

## v0.12.0 — Glasswork

### New

- **Code panes.** Fenced text stops being a terminal box: it renders as glass set into the reply. Four styles (Settings → Appearance → **Code panes**): **recessed well** (default — sunken into the page, quiet depth), **floating** (wears your active glass surface), **hairline** (near-transparent, one accent trace), and **classic** (the old toolbar block, kept). The toolbar is gone in the new styles — copy and line-wrap arrive as faint marks when you hover, the fence's language sits as a whisper-quiet tag, and wide fences bleed toward the window's edges. No backdrop blur anywhere: the depth comes from fills and shadows, not GPU cost.
- **Prose fences.** A fence tagged `placard` (or `sign`) renders as a diegetic placard — centered smallcaps title, subtitle, divider — and `note` (or `letter`) as a found note: italic serif on a ruled left edge with a dash sign-off. For in-scene signs, documents and letters the model writes, not machine output. Copy always keeps the exact original text.
- **Response window.** Settings → Appearance → **Response window** gives each reply a frame: **none** (open sky, the default), **deep void**, **soft**, or **matches glass** (your active message-glass surface). Assistant replies only — your side of the conversation is untouched.
- **Telemetry tint.** Untagged fences that read like logs (timestamps, dotted leaders, `key ... value` lines) get quiet tone for keys, values and titles. Recognized code languages stay calm mono; nothing about the text changes on the wire.
- **Model fingerprinting.** Every reply now carries the model that wrote it: a dim stamp in the reply's footer, and clicking any stamp opens this chat's model breakdown — counts, share bars, percentages, plus an honest "before model tracking" row for older replies. The Markdown export labels each reply with *its own* model (previously every callout wore the chat's current model) and lists per-model counts in the frontmatter when a chat is mixed.

### Fixed

- **Dialogue voice was eating quoted text.** Any spoken line containing emphasis (`*like this*`) rendered scrambled or partly missing while a dialogue voice was on — the renderer was moving text nodes instead of wrapping them where they sit. Straight and curly quotes, streaming included.
- **The finish snap, for real this time.** The scroll-following system was rebuilt around one principle: nothing moves the reader without measuring first. The streaming follow tracks exact height changes (a ~79px viewport ping-pong in the diagnostics is gone), the finish compensation covers *every* finish mutation including the thinking fold — and the anchor that holds your reading line is captured at finish time, not when the model stops talking (tail reveals can run minutes past that). Diagnosed from six captured reports; verified by scripted stream round-trips.
- **Bookmarks read their titles from the chat itself.** The overlay groups bookmarks under live chat titles (renames propagate; deleted chats keep what was stored), entries sit in story order under their chat with a "saved 2d ago" stamp, and groups collapse.

### Changed

- **Export filenames read `Chat name 2026-11-12.md`** — name first, date after, for both the per-chat export and the full Markdown backup. The per-chat export also uses the chat's renamed title instead of its first prompt.

## v0.11.13 — First Light

### Changed

- **Depth injections prepend.** The project fence, depth-injected lorebook entries, and the card re-injection recall now read *before* the message's own words instead of after — Setting → Action → Reaction. At depth 0, the final tokens before generation are the living story itself; the fence loads its guidance first and gets out of the way. (The old bottom-append put rules between the story beat and the model's reaction, which showed up in the thinking as "an appended block to audit.")
- **Preserved-thinking depth.** A new Generation setting: how many prior assistant turns carry their reasoning on the wire — **0 = all turns (the current behavior, still the default)**, or **1–2 = recent planning only**, with older turns sending clean prose. Long chats stop drowning the story in old reasoning; token costs drop; reasoning-editor steering works on the turns still included.

## v0.11.12 — Load-Bearing

### Changed

- **The app's core got its final structural pass.** The send→wire→reveal pipeline — the watchdog, the typewriter reveal, streaming ink, the finish-render sequence — now lives in its own module (`stream.js`), extracted from the chat module the same way the request assembler (`compose`) and the message editor (`sculpt`) were in recent releases. chat.js is down from 2,087 to 1,333 lines across the three steps. No behavior change: verified against a live streaming round-trip (watchdog, thinking block, typewriter reveal with ink, markdown finish, persistence).
- Under the same pass: display-filter raw toggles, depth injection for lore and project instructions, renameable fence tags, and the card re-injection tripwire all landed in their own modules or fields — each verified in isolation.

## v0.11.11 — The Tripwire

### Changed

- **Card re-injection is now a tripwire.** The two controls in Settings → Writing are **depth** (where the recall copy lands, 1–12 messages from the bottom) and **context size** (when it fires — once the estimated conversation reaches this many tokens). Both are off switches: **0 on either means the recall never fires.** Below the threshold nothing is sent; the moment the conversation crosses it, the full character + persona blocks appear at the chosen depth — and from then on they ride every send while the context stays above it. The recall copy is never trimmed.
- This replaces v0.11.10's token-limit design (never released long enough to matter): the card content is no longer cut — the *trigger* is what's adjustable, matching the intent "fire when the card would start losing hold."

## v0.11.10 — Recall

### New

- **Card re-injection.** Cast chats now remember the compiled character and persona blocks, and can re-send them *inside the message stack* — Settings → Writing → **Card re-injection depth** (0 = off, 1–12 messages from the bottom) places a recall copy nearest to where the model writes, for when the system-pile card starts losing hold mid-story. An adjustable **Re-injection limit** (tokens) trims the recall copy; the system-pile original always stays full. Old cast chats pick the feature up automatically, and forks carry it.
- **The Cast compiler, verified end-to-end.** Character block, persona block, base instructions and preset base all compile correctly with every Base choice — preview, disk, and wire checked. SillyTavern imports now map `comment` → entry title, `secondary_keys` → `+must` keys, `priority` → priority, and `@@keep_activate_after_match` → linger.

### Fixed

- **Number inputs wear the dark style** — the Project depth box (and every settings number field) was falling through to the browser's white default.
- **Scroll diagnostics sharpened.** Scroll commands (search jumps, bookmark/Chronicle jumps) are now marked in the flight recorder, so the next capture separates user-initiated jumps from spontaneous ones. The first capture with markers showed reply-finishes running clean.

## v0.11.9 — The Living Book

### New

- **The lorebook, remastered.** Entries collapse to one-line rows (title · keys · badges) and expand to a full editor with a control strip — this is the dense, powerful version of the panel:
  - **Key logic** — inline operators in the Trigger words box: plain keys fire on any match, `+key` must also be present, `-key` suppresses the entry. No separate boxes.
  - **Inline `[[pickups]]`** — wrap words in the lore prose itself (`[[Bolter]]`) and they become trigger keys; `[[+warp]]`/`[[-dead]]` are rules; `[[Astartes|Space Marine]]` registers aliases. Prose strips to clean text on the wire. For big documents, pickups and markdown headings fire their **own chunk** deterministically — your 40k encyclopedia answers section by section.
  - **Priority (1–5)** — higher priority survives budget cuts first. **Per-entry scan depth** — how far back each entry listens. **Linger** — stay active N turns after the last match (the pronoun drop-off fix). **Cooldown** — rest N turns after firing.
  - **The test bench** — paste a hypothetical message (or test against the live chat) and see exactly which entries Fired, which were Cut by budget/priority, and which were Suppressed, with the reasons.
  - **⟦selection → key⟧** wraps selected text into a `[[pickup]]`; **⤓ Split by headings** turns one markdown document into per-section entries, each titled and keyed by its heading.
  - SillyTavern imports map richer: `comment` → title, `secondary_keys` → `+must` keys, `priority` → priority, `@@keep_activate_after_match` → linger.
- **Depth injection.** Lorebook entries and project instructions can ride *inside* the message stack — N messages from the bottom, nearest to where the model writes — instead of the top-of-context pile. Lorebook entries get a Depth field; project instructions get a Project depth setting (0 = the classic bottom bun). The injected fence's wording is yours too: **Project fence tag** is per-chat (rename it and your system instructions can reference it by name), **Lore fence tag** is global.
- **The 👁 Raw toggle.** Messages a display filter touches get a one-click Raw button in the action bar — see what's actually written, click again to re-filter. The stored text and the model's context never change.

### Fixed

- The scroll-jump investigation: bottom-pinned readers now get height-delta compensation when the final render shifts content, instead of a hard re-pin (the visible jump when a reply finishes). The flight recorder also marks reply-finish and re-pin events so the next capture correlates exactly.

## v0.11.8 — Harmony

### New

- **Everything follows your accent.** Sixty-five hardcoded periwinkle tints — the send
  button box, your prompt bubbles, their borders, sliders, checkboxes, callout bars, radio
  buttons, the glass top edges — now derive from the accent color you picked. Ember orange
  harmonizes the whole chrome instead of clashing blue-on-orange.
- **Message glass.** Appearance → Message glass picks the surface replies sit on:
  Gradient (deep, solid, blur-free), Frosted (the classic translucent pane — blurs the
  moving stars behind each message), Tinted frost, Smoked, Hairline shelf (stars shine
  through), Lantern (lit from above). Switching is live; the frosted takes carry a real
  GPU cost per message and are labeled as such.

### Fixed

- **The dialogue voices are crisp.** All glow shadows removed from spoken lines (glow fogs
  serif letter edges); narration in Chiaroscuro and Dramatis lifted so color words don't
  fight a murky background; Editorial's oversized opening quote back on the normal
  baseline; Glass pills borderless (the old borders drew a seam through every wrapped
  multi-line quote); Acoustic trades its washed-out gradient fill for crisp solid speech
  with the hairline soundwave underline.
- **Cast cards clip long creator URLs** instead of spilling past the card; blank
  letter-avatars get a starlight vignette and a smaller upright monogram so they read as
  intentional, not broken.
- **Settings calmed down.** Hint text is quiet slate again (the setting name is the
  loudest thing in the row); the slider bars no longer stretch the full modal width;
  the thinking bar hugs its one line when closed and opens full-width for reading.
- **Sharper corners on chat boxes** (8px), both reading layouts.

## v0.11.7 — The Observatory Look

### New

- **Reading layout: Folio.** Replies now span the reading column like a book page — chapter
  banners, drop caps, and centered interludes finally get their full stage — while your
  prompts stay compact pills on the right and your line-length setting still caps the prose
  itself. Prefer the old chat-bubble feel? Settings → Appearance → Reading layout → Bubbles.
- **Interface font.** The chrome — buttons, dropdowns, labels — now wears Atkinson (already
  bundled), crisp at small sizes, while the story keeps your reading font. Prefer the old
  all-serif look? Appearance → Interface font → Literata. (Buttons and dropdowns previously
  ignored font settings entirely — a browser quirk, now fixed.)
- **The prompt box floats.** It's a centered capsule now, and the stars wrap around its
  corners. Send stays luminous; attach and sigil glow quietly on hover.
- **Small touches.** The thinking block is a recessed groove instead of a box-in-a-box; the
  origin/ship columns carry telemetry bars; redacted text wears a diagonal classified hatch
  (hover or click to reveal); the topbar pills match heights.

## v0.11.6 — The Whole Window

### Fixed

- **Chats with attachments rendered truncated** (v0.11.5 regression): loading a chat died
  silently on the first message carrying an attachment, so the window showed only the
  messages before it while the conversation, the context meter, and the session file held
  the whole chat. Fixed, plus a guard: one broken message can never again swallow the
  messages after it.
- **Edit-and-resend now asks before it cuts.** The button shows what a resend would take
  ("Save & resend · cuts 3") and, when anything follows, requires a hold (~0.7s, a fill
  sweeps the button) — a quick click explains instead of cutting.

### New

- **Save in place** (edit mode): swap the text of an earlier message and keep everything
  after it — the chat continues from the end as if you'd written it that way. The old
  full resend (text + everything after it replaced) stays, behind the hold.

### How macros behave when edited (Cast chats)

An already-fired macro no longer exists as a macro — at send it became part of history
(`{{roll:2d6}}` is stored as, say, `9`). Editing that message edits the **9**, like any
text; it never re-rolls behind your back. To roll again, type the macro fresh in the
edit — on resend it freezes to a new value, deliberately. Regular chats never substitute
anything, so editing there is plain text all the way down.

## v0.11.5 — Cargo Untouched

### Fixed

- **Send-time macros now fire in Cast chats only.** Pasted documentation, changelogs, and
  prompt examples that merely *mention* macro syntax (`{{roll:1d20}}` in a help file, say)
  now arrive exactly as typed in every regular chat — no dice silently rolling behind the
  text. A chat started from a Cast card opted into the engine; forks of Cast chats keep
  that eligibility.

### New

- **Display filters grew a Settings panel.** Settings → Writing lists every rule from
  `config\display-filters.txt` as a checkbox — tick to hide its matches, untick to show
  them, applied instantly with no restart. A rule editor sits beneath for writing rules
  in-app; invalid regex lines appear greyed with a note and are skipped. The file stays
  the single source of truth (still hand-editable), and toggling simply marks the rule
  with `#` there — in both directions.

## v0.11.4 — The Gallery

### New

- **Dialogue voices.** Settings → Appearance → *Dialogue voice* — spoken lines stand apart
  from narration, natively: the renderer finds paired double quotes (straight or curly)
  and five voices style what they wrap. Nothing the model has to do; nothing stored
  changes; off by default.
  - **Chiaroscuro** — narration recedes (softened for long-form comfort), speech steps
    into the light
  - **Glass** — spoken lines sit on dark-glass pills, one per wrapped line
  - **Editorial** — oversized sunken opening quotes, and a margin callout bar on
    paragraphs that open with speech
  - **Acoustic** — warm-to-cool gradient speech with a hairline soundwave underline
    (color words and grammar spans keep their tints inside it)
  - **Dramatis** — narration turns italic editorial, speech stays upright prose
- **Cadence marks** (toggle) — em-dashes and ellipses get breathing room and a faint tint.
- **Streaming ink** (toggle) — as a reply flows in, new words materialize: a blur of
  candlelight settling into prose. Each word's animation resumes exactly where the last
  redraw left it (age-derived negative delay), so the effect is continuous despite the
  40ms re-render. Needs a flow rate above Instant. While a reply streams, an unclosed
  quote already speaks in the active voice — it settles into a proper pair when the
  closing quote arrives.
- **The Cast panel is now a card gallery.** Characters stand as portrait tiles — avatar,
  name, creator, tags; no auto-summarized blurbs. Click a tile to open the full card,
  rendered exactly as the model receives it: description, personality, scenario, example
  dialogue, and greetings in real markdown, with `{{char}}`/`{{user}}` already substituted
  (your default persona's name stands in for `{{user}}`). Many greetings collapse behind a
  "show all" toggle. Start chat lives in the detail view; search filters tiles by name or
  tag; Escape walks back (detail → gallery → close). Drop PNG/JSON imports anywhere on the
  panel, as before.

## v0.11.3 — The Flight Recorder

### New

- **Diagnostics, on demand.** Settings → System → *Capture diagnostics report*. The app
  quietly records performance data while it runs — memory (both processes, every 15s),
  slow frames, scroll movements, keystroke rate (counts only, never what you type), when
  color flares fire, and how long the heavy steps take (compose, finish render, saving).
  When something stutters, jumps, or flares: click the button right after, and a
  human-readable text file lands in the app data folder. Nothing is sent anywhere.
- **Message macros now freeze at send.** A `{{roll:1d20}}` in your message resolves once
  and the rolled value is written into the stored message — history forever shows the
  number the model actually saw; it never silently re-rolls. (System-prompt and project-
  instruction macros keep refreshing every send, as `{{turn}}` should.)

### Fixed

- **Failed sends no longer hang the composer.** If the main process rejected a request
  outright (no key set, for instance), the error never reached the chat — the composer
  sat "busy" for seven minutes with no explanation. Errors now surface as a toast
  immediately and the composer releases.
- **Dropdown popup lists are dark everywhere** — one app-wide rule replaces the
  per-dropdown patchwork (the Cast start screen's greeting/preset/persona lists were the
  last bright ones).

### Faster

- **The sidebar no longer re-reads every chat on disk after every send.** Session
  summaries are cached and re-read only when a file actually changed — in a folder of
  long chats this was megabytes of JSON parsing per message, which is a large part of
  the "gets sluggish in long back-and-forths, fine after a restart" feeling.
- The color-word scanner skips work entirely when the chat hasn't moved (every scroll
  event used to re-measure every color word in the conversation).

## v0.11.2 — The Prompt Engine, First Slice

### Fixed

- **Presets now actually reach the Cast start screen.** Choosing a preset as the Base
  used to compile an empty base — the picker only ever saw preset names, never their
  text. The start screen now loads each preset's full body, so "Preset:" means what it
  says: your preset's instructions, in the compiled preview and in the chat it starts.

### New

- **Send-time macros.** Five prompt-engine primitives, evaluated fresh on every send
  wherever you write them — in your base instructions, or in the message you're sending:
  - `{{turn}}` — how many user turns the chat has reached (forks inherit the true count)
  - `{{roll:2d6}}` — dice; supports SillyTavern's double-colon form too (`{{roll::1d20}}`)
  - `{{random:amber,teal,violet}}` — picks one (commas or `::` separate options)
  - `{{time}}` / `{{date}}` — your local clock at send
  Your stored text keeps the macro verbatim, so every send re-rolls. Chats that never
  write a macro send exactly what they always sent — the pass only touches what matches.
- **Display filters (display-only regex).** A plain rules file,
  `%AppData%\constellation\config\display-filters.txt`, rewrites what messages LOOK like
  on screen — one rule per line, JavaScript (V8) regex flavor:
  ```
  # a comment
  /pattern/flags => replacement     (supports $1-style backreferences)
  /unwanted/                        (no replacement — the match is deleted)
  ```
  Flags: any of `g i m s u`. `#` lines are comments; a bad line is skipped with a
  console warning, not a crash. Filters are strictly display-only — the stored message,
  the context the model receives, edits, and exports all keep the raw source.

## v0.11.1 — Your Chronicle, Your Rules

### New

- **A provider picker for Chronicle jobs.** Story prose trips some OpenRouter providers'
  content filters ("high risk") — Chronicle captures and summaries can now pin a trusted
  provider, beside the model picker in the panel. Defaults to Auto (OpenRouter routes);
  lists the model's connection pin and every provider hosting the model from the public
  catalog. Saved per chat, applies to Capture and Summarize alike.
- **User-tunable chunk size.** The ⚙ in the Chronicle panel exposes the pass size — the
  character budget each capture/summarize pass reads (2,000–50,000, default 11,000).
  Smaller chunks = more, shorter passes; larger = fewer, heavier ones.
- **Editable prompts.** The capture (extraction) and summarize prompts are editable in
  the same ⚙ view — the built-ins are pre-shown as your starting point, `{{words}}` in
  the summarize prompt receives the scaled length target, and Reset restores the stock
  text. Only what differs from the built-in is stored, so app updates to the stock
  prompts still reach you. Saved in `config\chronicle-settings.json`.

### Fixed

- **The Chronicle panel's surfaces match the app** — the "story so far" block and the
  panel background now wear the same dark input/panel colors as everything else (no more
  off-theme whitish tint).
- The panel's gear sits level with the close button now, sized to match.

## v0.11.0 — The Chronicle, Remastered

### New

- **Chronicle grows a memory with structure.** Facts are now TYPED at extraction and
  grouped under generalized headers — **Characters** (identity, traits, relationships),
  **Places**, **Events** (the beat sheet — history accumulates), **Threads** (open loops:
  promises, secrets, goals, unresolved tension), and **Status** (current conditions:
  injuries, transformations, who knows what) — with count chips to filter and a search
  box to interrogate the record.
- **Facts supersede.** A newer Thread or Status about the same entity replaces the old
  one, which collapses into an "⟲ earlier states" toggle on the row — the reference shows
  what's true NOW, never stale and current as equals. Events never supersede; history is
  the point of them.
- **"The story so far."** A new Summarize action builds a faithful rolling condensation
  of the whole story, folding in only what's new each time — nothing invented, order and
  causality preserved. The length budget SCALES with the material (~1 summary word per 10
  story words, 200–3,000): a short chat stays a glance, a long epic gets a continuation
  bible big enough to seed a new chat or carry the story past context loss. Summaries see
  whole messages (no truncation), the output budget scales with the target, and the
  summary sits at the top of the panel, editable like everything here.
- **Jump to source.** Every captured fact remembers where it came from; the ⌖ beside it
  scrolls the chat to that moment.
- **Promote, under your hand only.** The → on any fact offers: paste it into the prompt
  box, or file it into the chat's lorebook as a constant entry. The reader's memory and
  the model's memory stay separate cabinets — the bridge is one explicit click.
- **A model picker for Chronicle work** — defaults to whatever this chat currently runs
  on; pick any connection's model for captures and summaries. Choices persist per chat.
- **Forks inherit the chronicle** — facts, history chains, the summary, and the
  read-position all carry into a fork. A branch mid-story no longer starts with amnesia.

### Fixed

- **Chronicle works on the connection system** — captures and summaries route through
  the active connection with its vaulted key (previously a hardcoded dead endpoint read
  from the pre-vault settings slot).
- Old string-list chronicles migrate automatically to typed records (as notes).

## v0.10.2 — Steady Sky, Steady Scroll

### New

- **The route chip — providers at a glance, switched in one click.** A small chip beside
  the model selector shows how this chat's sends travel: `via OR · xiaomi/fp8`,
  `via OR · auto`, or `via GLM` / `via Gemini` for direct connections. Click it to open
  the route popover: pick **Auto** (let OpenRouter load-balance, fallbacks on) or any
  provider currently hosting the model — the list comes live from OpenRouter's public
  catalog, fetched only when you open it for a new model or hit its refresh control
  (nothing refreshes on a timer). The choice is per-chat, saved with it, and applies on
  the very next send. The connection's model-level pin becomes the *default for new
  chats*; the chat's own choice always wins. No more deleting and re-typing model
  entries to switch providers.
- **Per-chat generation settings actually persist.** The snapshot carried only the model —
  temperature, effort, and the rest silently fell back to global defaults after a reload.
  Now everything (including the route) survives restarts, as originally documented.

### Fixed

- **Typing no longer sets off the cosmos.** Every keystroke's native scroll nudge walked
  color words across the scan-range boundary and back, re-arming them to fire celestial
  events — per keystroke, backspaces included. A per-word re-fire cooldown plus a
  flare-visual gate (the glow only updates on real movement) make typing sky-silent while
  scrolling keeps its full reactivity.
- **No more scroll snap when a long reply finishes mid-read.** Two causes, both fixed:
  the follow-the-stream behavior now has a hands-off guard (a reader who scrolls up is
  released immediately and permanently until they return to the bottom — previously a
  120px tolerance dragged mid-readers along the growing reply), and the final re-parse
  that shrinks content (code blocks tightening, layout settling) re-pins bottom readers
  instead of letting them fall with the clamp.
- **The cursor holds its shape over a reply while you type.** The prose body and
  everything inside it (margins, paragraph gaps, emphasis, code chips) is text-cursor
  territory now; the keystroke nudge shifting content under a resting pointer can no
  longer flip it between I-beam and arrow. Links keep their pointing hand.

### Investigated

- **Long-session lag / starfield stutter: not reproducible.** Instrumented soaks (85+
  messages, heavy scrolling, repeated sends) show flat frame gaps (6–12ms), heap that
  GCs normally, and DOM/listener growth strictly proportional to content. If it recurs,
  a note of the app's memory in Task Manager at the moment of stutter would pin it down.

## v0.10.1 — Routing Follows the Model

### Fixed

- **Switching a chat's model now switches the whole route, not just the name.** Sends used
  to ride the *active* connection's endpoint and key regardless of the chat's model — a GLM
  chat switched to an OpenRouter model kept hitting the GLM endpoint with the GLM key and
  died with a 429. Routing now follows the model: whichever connection's list offers the
  chat's model carries the send — its endpoint, its vaulted key, and its provider dialect.
  Unknown/Custom model ids fall back to the default connection.
- **The model dropdowns now show every connection's models**, grouped by connection
  (default first) — pick a model from any connection in any chat; it routes correctly.

### Improved

- **Connection rows show key state at a glance** — a "key ✓" chip (green) or "no key" on
  every row, plus a "default" tag on the active one.
- **Saving is explicit about keys** — the toast states how many keys were stored
  encrypted; the editor's key field says "key saved — blank keeps it" or "no key yet";
  the section hint spells out that Save Connection stores everything shown, including the
  key.
- **The legacy plaintext key in settings.txt retires automatically** once the default
  connection holds a vaulted key — settings.txt carries no key at all.

## v0.10.0 — Connections

### New

- **Named connections.** Keep any number of endpoint configurations — "GLM," "OpenRouter,"
  "Gemini AI Studio," anything OpenAI-compatible — and switch the active one in a click.
  Each connection carries its own **editable model list** (add any model id, remove the
  ones you don't use, optional display labels) that feeds both the chat Model dropdown and
  the topbar switcher. The legacy single endpoint migrates automatically into a "GLM"
  connection on first launch, seeded with the current GLM lineup (4.7 / 5.1 / 5.2 / 5.3 /
  5.3-flash).
- **Keys are encrypted at rest.** Each connection's API key is stored in
  `config\keys.json`, encrypted with Windows' built-in credential protection (DPAPI) —
  bound to your user account on this machine. Keys never appear in settings.txt, never
  cross the UI bridge in plaintext, and never enter backups. Plain settings carry no key
  at all; copying the folder to another machine carries no working keys, by design.
- **OpenRouter provider pinning.** Any model in an OpenRouter connection can carry a
  provider pin (e.g. `openai`, `deepinfra/turbo`); sends then target that provider's
  endpoint with fallbacks disabled, per OpenRouter's routing API. No more building
  provider profiles on their side to work around us.
- **PNG card imports keep the picture.** A card imported from a PNG becomes its own icon —
  downscaled once at import (a 4K multi-megabyte portrait becomes a small embedded
  thumbnail), shown in the Cast panel and chat sidebar. Cast avatars and sidebar character
  chips are ~10–15% larger.
- **The Cast screens match the theme.** Start-chat selects, persona inputs, and dropdown
  popups render dark like the rest of the app (no more Chrome-white boxes).

### Changed

- Switching to a connection whose model list doesn't include the current chat's model
  adopts the connection's model (per-chat model choice is preserved whenever it's still
  offered).
- The thinking-effort hint no longer carries the GLM version qualifier.

## v0.9.10 — A Third Dialect

### New

- **OpenRouter reasoning models now show their thinking.** OpenRouter speaks its own
  reasoning dialect — a `reasoning` object on the request (its effort scale matches ours
  word for word: max/xhigh/high/medium/low/minimal) and `reasoning` / `reasoning_details`
  fields on the streamed response. Constellation now speaks it: your effort setting maps
  straight through, and the thinking panel fills with the model's own reasoning, verbatim.
  Models that report each thought twice — once as a plain string, once inside a details
  array — are deduplicated, so every thought displays exactly once. The long first-byte
  allowance already covers OpenRouter's routing queue (`OPENROUTER PROCESSING` keepalives
  ride as SSE comments).

## v0.9.9 — The Bottom Bun

### Changed

- **Project instructions now ride the bottom of the context.** They used to sit in the
  system prompt at the top — now they're appended to the newest user prompt at send time,
  fenced as `<project_instructions>…</project_instructions>`, the last thing the model
  reads before writing. One copy per request, always the freshest: nothing is stored in
  the chat, nothing lingers on previous turns, and the block survives context trimming
  because it travels inside the newest turn. The ◐ request inspector shows it exactly as
  sent. Chats keep their own snapshot of the project text, as before.

## v0.9.8 — Quiet Keys

### New

- **Drag-and-drop character cards.** PNG and JSON cards can be dropped straight onto the
  Cast panel — the panel lights up while you hold the file, and drops behave exactly like
  dialog imports (same parser, same in-place updates, same toast).
- **The README now shows the app.** Real screenshots of the reading view and the
  Start-chat screen — the layout, the sky, and the card flow at a glance.

### Fixed

- **Backups no longer carry your API key.** The JSON backup is made to be shared and
  parked in cloud folders — the key line is blanked on export. Restoring keeps your
  current key when the backup's is empty (restoring your own backup won't log you out);
  older backups that still contain a key continue to restore it.

## v0.9.7 — The Gemini Door

### New

- **Gemini through its OpenAI-compatible endpoint is now a first-class citizen.** Point
  Constellation at Google's compat endpoint (Settings → Connection) and Gemini works with
  thinking visible: requests carry Gemini's thinking configuration — your reasoning-effort
  setting maps to its thinking level (max becomes high) — and thought summaries stream into
  the thinking panel exactly like GLM's do. Gemini returns its thoughts inside the reply as
  a `<thought>` block; Constellation peels that apart so the reply stays clean prose and the
  thinking lands where thinking belongs. Trivial prompts can produce empty summaries at low
  effort — that's the model summarizing sparingly, not a fault.
- **The stream watchdog now tolerates silent thinkers.** Models served through compatibility
  layers think server-side with no bytes flowing; the old 90-second total-silence cutoff
  killed those requests mid-thought. The watchdog now waits up to 7 minutes for the first
  byte of a reply, then still catches genuinely dead connections 90 seconds after streaming
  has begun.
- **CLI dry-send timeout raised to 7 minutes** to match — slow reasoning passes no longer die
  at the old 3-minute mark.

## v0.9.6 — The Card's Own Voice

### New

- **"Card's directives" base option at Start chat** — a card's `system_prompt` and
  `post_history_instructions` (the steering fields spec-built cards put their best material
  in) are now kept at import and offered as a fourth base choice, next to your own
  instructions, presets, and none. The system prompt becomes the base; the post-history
  instructions ride at the very end as a "Reminder" block — the card author's last words.
  Everything lands in the editable compile preview as usual. Cards imported before this
  change show "card directives — re-import to load"; re-importing heals them in place.

### Fixed

- **V3 lorebook decorators no longer leak into the prompt** — entry content prefixed with
  `@@…` activation lines (e.g. `@@keep_activate_after_match`) had those lines sent to the
  model verbatim. Decorator lines are now stripped per the spec's own rule for apps that
  don't implement them; entries that are nothing but decorators are dropped.

## v0.9.5 — Cards in Pictures

*Released: 2026-10-02*

### New

- **PNG character cards** — the image IS the card: chara_card_v2 (“chara”) and v3 (“cccv3”)
  data embedded in PNG text chunks now import directly, both plain (tEXt) and zlib-compressed
  (zTXt). Drop the PNGs you exported from JanitorAI/Chub/SillyTavern into Import cards…
  A PNG without card data is rejected with a clear reason.

### Improved

- **Re-importing a card updates it in place** — same name + creator keeps the existing
  character’s identity, so badges on your existing chats stay linked; the toast reports
  what was imported vs updated. Kept avatars survive a re-import that lacks one.
- **Card details now show the scenario and greeting previews** alongside the description.
- **The context meter’s approximation mark is ≈, not ~** — the tilde read like a minus sign;
  the almost-equal sign is unambiguous.

## v0.9.4 — Wishlist Granted

*Released: 2026-10-02*

### New (from the lab operator’s second report)

- **Self-chaining rounds** — --history-file now accepts a saved round file directly: its probe
  + reply become the next history. Multi-turn is one command, no glue scripts, rounds chain
  themselves (round002 feeds round003).
- **First-class teardown — cli.js teardown --profile** — kills only processes whose command
  line names the sandbox (never by image name), spares its own ancestor chain, unlinks the
  node_modules junction, deletes, verifies — and exits 0 on real success. The old hand-typed
  PowerShell lied (nonzero exit while succeeding); the safe path is now the trustworthy one.
- **Per-round usage** — prompt/completion token accounting from the API in every dry result.
- **Trim visibility** — trimmed: N messages appears in META whenever context trimming cut
  history (silent trimming misattributed to prompts was the lab’s worst false positive), plus
  a request-size estimate.
- **--draws N** — N independent draws of the same probe+system in one command (0NN-a/b/c.json):
  variance as a first-class measurement.
- **--effort low|max per call** — cheap smoke draws without touching profile settings.
- **Full reasoning is now the default** — the digest is opt-in via --max-reason (steering signal
  lives mid-deliberation). META gains elapsed seconds; failures print a class tag
  ([QUOTA]/[AUTH]/[TIMEOUT]/[NETWORK]/[MODERATION]).

## v0.9.3 — Field Report Release

*Released: 2026-10-02*

### New

- **Multi-turn prompt labs — dry --history-file** — a JSON array of messages replaces the
  conversation for that call, statelessly. Seeded-turn continuity without restarts or app
  patches; the history file is an owned input artifact, symmetrical with probes and candidates.
  (Designed from an agent lab operator’s field report after 21 rounds.)

### Fixed / improved (all from the same report)

- **Errors surface loudly** — a buried 429 inside an empty reply was a real misdiagnosis trap;
  dry now prints DRY FAILED and exits nonzero. Empty replies with no error get a budget hint.
- **state shows the full generation config** — temperature, samplers, max tokens, effort —
  closing the reproducibility gap for cross-round comparison.
- **Git-Bash paths work everywhere** — /c/... style paths in --probe/--system-file/
  --history-file/--out are normalized instead of resolving as C:c... .
- Reasoning-digest guidance baked into help: for steering work prefer --full (the signal is
  often mid-deliberation, which a digest cuts).

## v0.9.2 — The Prompt Lab

*Released: 2026-10-01*

### New

- **Stateless prompt testing** — /dry-send accepts a system override: the candidate system
  prompt rides the request itself, replacing the session’s for that one call. Nothing on disk
  changes. Iterating on instructions is now a single command per round.
- **cli.js grows a prompt-lab mode** — ping / state / dry with --probe, --system-file,
  --max-reason (head+tail thinking digest), --full, --json, and --out (writes the round’s raw
  JSON for the lab notebook). The offline inspectors (lorebooks/sessions/retrieve/bans/inspect)
  are unchanged. --profile aims the CLI at a sandbox instead of the live app.
- Verified live: a BANANA-seeded candidate provably reached the model statelessly.

## v0.9.1

*Released: 2026-10-01*

### Fixed

- **The “lead its thinking” drawer now actually hides** — a CSS `display: flex` rule on the drawer
  was overriding the hidden attribute, leaving it permanently visible from launch. It now opens
  on », hides on second click or Esc, and clears on send, as intended.

## v0.9.0 — The Thinking Hand

*Released: 2026-10-01*

### New

- **Edit the model’s reasoning** — every thinking block now carries a ✎ in its header. Edit
  what the model “remembers having thought”: the changed reasoning rides Preserved Thinking
  into every future send, durably steering how it approaches the next reply. The model’s own
  original words are kept beneath (·✎ marks the edit), for fidelity and for reverting.
- **“Lead its thinking” (» in the composer)** — a one-shot reasoning seed for the next send:
  the outgoing request ends with a partial assistant turn carrying your seed as in-progress
  thinking, visible in the ◐ inspector. Honest note: our testing shows GLM currently accepts
  but ignores reasoning seeds — kept deliberately as an experiment bench. The seed is stored
  with the reply’s reasoning, so even an ignored prefill steers future turns.
- **Exact token counts (where available)** — after each send, the app asks GLM’s tokenizer
  for the true context size; the ◐ meter switches from “~estimate” to the exact figure.
  Non-GLM providers, missing keys, and failures keep the estimate forever — never a dead end.
  (Coding-plan keys currently get 429 from the tokenizer — it’s billed under the general API —
  so estimates remain the norm until that changes.)

## v0.8.3 — Steady Hands

*Released: 2026-09-29*

### Fixed

- **No more flicker while drafting multi-line prompts** — typing on the second line of the
  prompt box no longer bumps the chat up and down. Root cause was twofold: a Chromium scroll
  adjustment that nudges the conversation up ~one line on every keystroke while it sits at the
  very bottom, and our correction landing a paint too late, so both positions flashed. The
  composer’s growth is now followed via a ResizeObserver (fires between layout and paint), and
  the native nudge is cancelled inside a requestAnimationFrame — nudges and corrections share
  a single frame, so only the settled position ever reaches the screen.

## v0.8.2 — The Eye Without the Resend

*Released: 2026-09-29*

### New

- **Hover eye on sent attachments** — every attachment chip in a sent message now reveals a
  small eye on hover: click to hide or unhide it from context in place. No edit mode, no
  resend, no regeneration — the conversation after that point stays exactly as it was.
  (Editing a prompt still resends and cuts below, as before, for when you want that.)

### Changed

- **Settings panel widened and retuned** — the tabbed panel breathes again (1060px), and the
  tab icons join the app’s glyph family: ✎ Writing · ✦ Generation · ◈ Appearance · ☰ System.

## v0.8.1 — Aligned With the API

*Released: 2026-09-29*

### Changed

- **Max reply length now defaults to 65,536** — the GLM-5.x provider default, per the docs.
  Previously the app shipped 4,096, which silently capped replies at a fraction of the
  model’s headroom. Existing saved settings are untouched.
- **Thinking effort matches the model** — GLM-5.3+ accepts only max / high / low, so Minimal
  hides for those models (Low joins the list) and any saved Minimal maps to Low when sent.
  GLM-5.2 keeps the full range. Confirmed in audit: stream is always true; do_sample is never
  sent and rides its default true.

## v0.8.0 — A Room to Read

*Released: 2026-09-29*

### New

- **Settings, in four tabs** — ✍ Writing · ⚙ Generation · 🎨 Appearance · 🗄 System. The same
  sections in the same order as always, each with its own home; the panel remembers your tab.
- **Reading fonts** — Literata (default), Newsreader, Lora, and Atkinson Hyperlegible, all
  bundled. Switch in Appearance; the prose changes, the UI stays itself.
- **Line height & prose measure** — set the leading you read best at, and optionally cap lines
  at ~75 or ~90 characters so prose holds a bookish measure no matter your window width.
- **Turn headers** — speakers now read as small-caps letterspaced headers (YOU / GLM) with a
  hairline running off to the edge — a cleaner manuscript rhythm than the old corner glyphs.

### Changed

- **Markdown that articulates** — bold, headings, lists, blockquotes, inline code, and links
  each carry their own structural styling (accent-barred quotes, chip code, accent markers),
  not just brightness.
- **The composer no longer swallows the reply's ending** — typing a long prompt keeps the
  last line of the model's response in view instead of covering it.
- Quieter lore constellations in the margins until they light; brighter hint/secondary text;
  the first message clears the topbar; dossier blocks get proper chrome.
- Zen mode removed — it didn't earn its button.

## v0.7.0 — The Cast

*Released: 2026-09-29*

### New

- **Cast panel (♛ in the topbar) — character cards & personas, separate from your chats.**
  Import chara_card_v2 JSON exports (JanitorAI / Chub / SillyTavern-adjacent); avatars are
  downloaded once and stored locally. The card's creator storefront, extension junk, and its
  own system directives are kept out of the prompt (noted on the card, never compiled).
- **Personas — the {{user}} side.** Any number of playables (name + description), one
  default, editable in the panel; substituted into cards at chat start.
- **Start chat screen.** Pick the greeting (Vanessa-grade cards bring 35+ alternates), the
  base instructions (your roleplay defaults / any preset / none — card only), and the persona —
  then review the fully compiled system prompt, editable line-by-line before the first send,
  with a live token estimate.
- **Seeded chats are ordinary chats.** The compiled prompt becomes that chat's system
  instructions; the greeting lands as the first reply. Everything you know — sculpt, Story
  Constellations, chronicle, mood-weather, the request inspector — just works. The card's
  embedded lorebook (character_book) is translated into a Constellation lorebook and attached.
- **Sidebar badges.** Character chats wear the character's avatar (or initial) on their
  session row, title tinted — distinct at a glance, same sidebar, same folders.

## v0.6.8 — Spent, Not Size

*Released: 2026-09-29*

### Changed

- **Sidebar token figures now read "spent"** — the per-chat and total numbers are lifetime
  usage (every send re-carries the full history, matching what the API bills), not current
  context size. Hover any figure for the explanation; the ◐ meter remains the live context size.

## v0.6.7 — Exact Values

*Released: 2026-09-29*

### Changed

- **Type exact values next to the Generation sliders** — Creativity, Nucleus sampling, Max
  reply length, and Context window each have a small number box beside the slider; drag or
  type, they stay in sync, and out-of-range entries clamp to the legal range on Enter.
- **Edit mode reads as a focused input, not an alarm** — the edit box now sits on a neutral
  border with your accent color arriving only as a focus glow; the Save/Cancel buttons no
  longer carry a hardcoded starlight tint that ignored custom accents.

## v0.6.6 — Bigger Touches

*Released: 2026-09-29*

### Changed

- **Attachment eye/× controls are ~25% larger** — easier to hit on image thumbnails.

## v0.6.5 — Quiet Fixes

*Released: 2026-09-29*

### Fixed

- **Scroll no longer bumps while you read** — model-side additions only auto-follow when you're
  already at the bottom; regenerating or continuing mid-read no longer yanks you down.
- **Forked chats keep their history intact** — sculpted replies now carry their ✎ state,
  preserved originals, and variants into the fork (previously silently dropped).

### Changed

- **Errors linger and explain themselves** — error toasts stay ~9 seconds with a highlighted
  border, and the status pill keeps the full message on hover after the toast fades. The
  provider's "unsafe/sensitive content" flag now explains the likely causes (old attachments
  riding in context) and what to do about it.
- **One settings table** — every settings.txt key is now defined in a single spec driving
  load, parse, and save (was three hand-maintained lists waiting to drift).

### Internal

- 63 silent `catch {}` blocks now log to the console (visible when debugging; invisible in
  normal use). The "newest-only attachments" rule is one shared function instead of two copies.

## v0.6.4 — Controls on the Chips

*Released: 2026-09-19*

### Changed

- **Attachment controls now overlay the attachment chips themselves** — when editing a
  prompt, the eye (hide from context) and × (delete) sit directly on each file/image
  thumbnail instead of in a separate list. Same behavior, more intuitive placement.

## v0.6.3 — Context You Control

*Released: 2026-09-19*

### New

- **Attachment context controls** — editing a user prompt now shows each attached file and
  image with two controls: an **eye** to hide it from context (it stays in the chat, dimmed
  and marked "not sent", but stops going to the model) and an **×** to delete it from the
  chat entirely. Exclusions persist and apply to every future call — the fastest way to
  isolate which attachment is tripping the provider's moderation.
- **Send attachments — newest only** — a Generation toggle. Off means older messages' files
  and images are kept out of the API call while the newest message's attachments still go
  through, so one old file can't block the whole conversation.

## v0.6.2 — Human-Readable Archives

*Released: 2026-09-19*

### New

- **Obsidian-style Markdown export** — the ⤓ export button now writes chats in a format
  built for Markdown readers: each turn is a callout (`[!QUESTION]` for you, `[!NOTE]` for
  the model — a clear divide between writer and AI), with YAML frontmatter carrying the
  title, model, and date. Sculpted replies are marked `✎ edited`.
- **Thinking blocks in exports — toggleable** — preserved thinking exports as *folded*
  callouts (collapsed until clicked). Toggle per-export in the ⤓ popover, or set the
  default in Settings → Data.
- **Markdown backup** — Settings → Data gains "Markdown backup…": every chat written as
  its own `.md` file into a folder you pick, dated and titled — chats stay separate,
  never mashed into one fat file. The JSON backup remains the full-fidelity restore path.

## v0.6.1 — Longer Skies

*Released: 2026-09-13*

### Changed

- **Max reply length: 16k → 64k, log-scale slider** — the old ceiling was ours, not the
  model's (GLM 5.x writes up to 128k). The slider now sweeps 512 → 65,536 tokens
  logarithmically, so the everyday low end stays just as easy to aim while chapter-scale
  replies and thinking-heavy generations get the room they need. Saved settings carry
  over unchanged.

## v0.6.0 — The Sky Remembers

*Released: 2026-08-27*

### New

- **Chronicle** — a reader's reference panel behind a slim tab on the right edge. It distills
  your story into durable facts (secrets, promises, injuries, turning points) so *you* never
  misremember your own tale. Capture reads only what's new since the last pass, in sequential
  chunks with a live progress bar; Rebuild re-reads the whole story. Facts are editable and
  deletable, stored per chat, and never injected into the model's context.
- **Story Constellations** — every chat owns a constellation: one star for the story's first
  light, one more for every bookmarked moment. The current chat's pattern hangs in the right
  margin (hover a star to preview its moment, click to travel there). Click it to open the
  **Sky map**, where all your stories are constellations in one sky.
- **Mood-weather sky** — the starfield reads the tone of your latest writing and eases toward
  it over ~15 seconds: tension red-shifts and quickens the stars, sorrow dims and slows them,
  joy warms, calm cools. Local word-list, no API calls; toggleable in Appearance.
- **Colored prose** — color words in the text now actually wear their color (they were tagged
  but never rendered before). The bank grew to 223 names, and dark hues (obsidian, onyx,
  graphite…) get a luminance floor so they stay readable on the black sky. Toggleable.
- **Any OpenAI-compatible provider** — OpenRouter, Ollama, LM Studio and friends via the
  endpoint dropdown + custom model IDs. Thinking effort maps to standard `reasoning_effort`
  on non-GLM providers.
- **New models** — glm-5.3-flash (fast, vision-native, generous coding-plan quota) in the
  picker; glm-5v-turbo and glm-4.6v for vision; retired dead glm-4v-flash.
- **Living Constellations** — lorebook entries that contributed to a reply light up as star
  patterns in the margins; clicking one shows exactly which passages the model was given.
- **Chat organization** — hide chats (⊘, revealed via a footer toggle), sidebar opens scrolled
  to the chat you're in, folders and pins as before.
- **Bundled Literata** — the app's typeface no longer depends on what's installed on a
  machine (SIL OFL 1.1, notice included).

### Fixed

- Bookmark jumps did nothing at all (a lost export) — they work again, landing on the saved
  message with a flash.
- Thinking blocks mysteriously shortened on some chats: per-chat settings snapshots had
  frozen a stale thinking-effort override. Snapshots now carry only the model; everything
  else follows global Settings.
- Cosmic events stopped spawning (margin zones measured from the wrong element) and could
  collide with the text column at wide chat widths — zones now derive from the real column
  edges.
- Freeze after failed/hung requests (infinite "thinking" loop); a 90-second watchdog now
  cancels silent hangs.
- Copy on long fresh replies came back blank; heavy paste sessions lagged the composer.
- Image thumbnails didn't render (CSP now allows data: URLs).
- GPU compositing crash ("the app splits in half") — effects no longer use backdrop filters,
  one nebula at a time.
- Scroll snap when a reply finished while you were reading above.

### Security & internals

- Hardened: sandboxed renderer, IPC id validation on every handler, navigation and
  window-open guards, strict CSP.
- Google Literata font files bundled under SIL OFL 1.1; third-party notices updated.
- Repo cleanup: stale dev data and build artifacts removed.

## v0.5.0 — Lorebooks, Bookmarks & the Color Atmosphere

*Released: 2026-08-14*

The big one: titled multi-lorebooks per chat with hybrid retrieval (keyword + optional local
semantic matching via nomic-embed-text-v1.5), bookmarks, regenerate variants, vision support,
phrase bans (applied after generation so the model never sees the list), the color atmosphere
with celestial events, a read-only CLI + localhost test server, and the v0.5.0 release with
README landing page and third-party notices.
