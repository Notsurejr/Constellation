# Constellation test suite

Three layers, all wired to npm scripts. No test-framework dependencies — `node:test` and
`node:assert/strict` only, Node 22.12+ (CI runs Node 24).

| Script | Layer | Needs Electron? |
|---|---|---|
| `npm run test:unit` | `tests/unit/` — pure-Node units: lore engine, compose, card compiler, PNG card parser + settings spec (`src/js/mainutil.js`), markdown export | no |
| `npm run test:e2e` | `tests/e2e/` — boots the real app against `lab/mock-server.mjs` in an ISOLATED profile and drives it over CDP: boot health gate, full-shape fixture, feature regressions, streaming | yes |
| `npm run test:chaos` | `tests/chaos/` — hostile inputs: XSS/injection vectors, malformed cards/files/ids, broken network + UI races, against a disposable profile | yes |

`npm run test:all` runs all three in order.

## Isolation rules

- The e2e/chaos layers launch with `CONSTELLATION_USER_DATA` pointed at their own disposable
  profile (see `helpers/`) — the shared `.lab-sandbox/`, the installed app, and
  `%AppData%\constellation` are never touched.
- e2e uses its own ports (app CLI `7333`, mock `7391`) so it can never collide with the
  shared lab (`7332`/`7390`) or the installed app (`7331`).
- Chaos spawns its OWN hostile mock on `7392`; it never sends anything to a real provider.
- The mock scenarios for e2e live in `lab/mock-server.mjs` (shared fixture, marker-gated);
  chaos keeps its hostile server inside `tests/chaos/`.

## Production-code contract

`src/js/mainutil.js` is pure Node (no Electron imports) — it is the ONLY renderer/main
module the unit suite may import besides the UMD/CommonJS modules that already exported
themselves (`engines.js`, `compose.js`, `cardcompile.js`, `mdexport.js`). Everything else
(needs DOM or Electron) is covered by e2e/chaos.

## Graphics

The engine gives up on the graphics card after its graphics process has died three times in a session, and draws on the processor from then on: frames cost three to nine times more. The app switches that limit off (`main.js`). The experiment that showed it, and that shows the fix, stops the graphics process of a lab instance and watches what a frame costs:

```bash
node tests/graphics/gpu-loss.mjs 4
```

It uses the lab's probe port (9231) and a throwaway profile, and stops only the graphics process of the instance it started itself. The frame cost should be the same after every stop. Suite R checks that the setting is on, that the card is in use, and that the diagnostics report says so.

The star field is the other half of the long-session slowdown. Its drawing loop paused when the window was hidden and started a new loop whenever the window was shown again, while the old request woke with the window: after a hundred wake-ups the sky was drawn a hundred times in every frame and the app ran at five frames a second. Suite R hides and shows the page five times and checks that the sky is still drawn once per animation frame, and that the report's frame-rate samples say the same (third column, `1`).

Every launcher passes three switches. The first two keep a window that is not in front from being put in the background. The third, `--disable-features=CalculateNativeWinOcclusion`, stops the engine from treating a window that another window covers completely as hidden. A hidden page draws no frames, so without it any check that waits for a frame hangs for as long as the user works in front of the test app.

## Workbench

The full suite is the release gate: it boots the app and runs everything, which makes it a costly place to learn that a new check has a wrong id or a miscounted number. A check that needs the real app is written first against the workbench, where the app stays up and a run takes seconds:

```bash
node tests/bench.mjs up                    # boot the real app and leave it running
node tests/bench.mjs run scratch.mjs       # run a scratch script against it
node tests/bench.mjs eval "<expression>"   # ask the running app one question
node tests/bench.mjs status                # running or not; whether the app code changed
node tests/bench.mjs down
```

A scratch script prints what it sees, and the expected values of the real check are copied from that print, never from a reading of the code. A failed check prints the comparison and the line it failed on, saves a screenshot, and the app stays up for a follow-up question. When the app's code changes, the next command restarts the app by itself, so a run never reads stale files.

Any `.mjs` file with a default export is a script:

```js
export default async function (b) {
  const { app, t, is } = b;
  const n = await app.ev(`document.querySelectorAll('#messages .msg').length`);
  console.log('messages: ' + n);   // look first: this is the value the real check will assert
  await t('a short name', async () => { is(n, 0); });
}
```

`b` also offers `truthy(value, note)`, `assert`, `shot(name)`, `sendAndWait(text)` (one send through the mock, waited to the end of the reply; a refused or failed send is thrown with the app's own reason), `reload()` and `errors`.

The workbench has its own ports (CDP 9236, CLI 7336, mock 7394) and a throwaway profile in the temp folder, staged like the e2e profile. It stops only the processes it started, matched by those ports; it never reaches the installed app, a lab window, or the shared lab profile.

Never change the emulated viewport of a running session: a size belongs in a launch, set before anything is drawn. Electron 31 crashed the page process on a live change of the size or of the pixel density; Electron 45 does not (checked 2026-12-25), but the rule stays. Starting the app at a real pixel density of 2 or 3 is fine.
The check goes into the suite once its scratch run has printed the values it asserts. `npm run test:all` then runs once at the end of a piece of work and once before a release, not while a check is being written.