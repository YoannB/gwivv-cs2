# SAGE RANGE (the `/range` mini-game)

An original decision-and-precision range drawn in code (canvas + a few inline SVGs). No anime
character, no third-party brand, logo, map, weapon, sound or UI from any existing game; the sounds are
synthesised with WebAudio (no audio file). The only
picture is the generic `public/images/range-band.webp`, passed in by the host, blurred and dimmed.

## Self-contained by rule

`games/sage-range/` must be movable into its own project unchanged. It imports only React and its
own modules: ESLint (`app/sage-range-boundary` in `eslint.config.mjs`) rejects `@/…`, `next*`,
`next-intl*`, `@mui/*` and relative imports out of the folder. Whatever is site-specific comes in
through props (`ui/types.ts` → `SageRangeProps`): translated labels, the locale, a storage adapter,
a leaderboard adapter, the backdrop URL, a `renderReturnLink` for the host's own link and an optional
`renderFeedbackLink` (see Host side: feedback), and the optional session callbacks `beforeStart` and
`onPlayingChange` (see Host side: update notice).

| Path                         | Role                                                                                                                                                                                |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `core/config.ts`             | Rules: arena, ticks, points, the three difficulties, `RULES_VERSION`, `BOARD_SEASON`                                                                                                |
| `core/rng.ts`                | Seeded generator (mulberry32, integer maths)                                                                                                                                        |
| `core/engine.ts`             | Deterministic simulation: `createGame`, `stepGame` (one 1/60 s tick), hit zones, spawning                                                                                           |
| `core/summary.ts`            | End figures: score + precision bonus, time to damage, head precision, correct-decision share, grade; the shot-based reaction time stays internal                                    |
| `core/submission.ts`         | Leaderboard payload (seed + accepted shot log), validation, `replay`, `verify`                                                                                                      |
| `core/leaderboard.ts`        | Boards per difficulty: parse, rank, insert (one line per player, keyed by profile URL)                                                                                              |
| `core/names.ts`              | Display-name cleaning (any script, bounded) and the multilingual insult filter                                                                                                      |
| `core/share.ts`              | Session ↔ URL code (`#r=`), run fingerprint (`runId`), rankable bests (`withRankableBests`)                                                                                         |
| `core/saved.ts`, `format.ts` | Browser-saved data (bests, cleared levels, selected level and mode, last tag), modes, `recordSession`; tiny formatting helpers                                                      |
| `render/`                    | Canvas drawing, effects and sounds (render-only, real time, never part of a replay)                                                                                                 |
| `ui/`                        | React: start screen, `PlayField` (rAF loop + HUD), pause, results, touch notice                                                                                                     |
| `sage-range.css`             | The game's stylesheet (`.sr`, `.sr-*`), imported by the `app/globals.css` manifest; the host may set `--sr-*` custom properties (fonts, `--sr-scroll-offset` for its sticky header) |
| `version.ts`                 | `GAME_VERSION`, the version players see (see Game version)                                                                                                                          |
| `index.ts` / `server.ts`     | Public entries: client (component, types) / server (verify and rank, no React)                                                                                                      |

`core/` is framework-free and covered at 100% branches by `core/*.test.ts` (collected by Vitest
through `games/**` in `vitest.config.ts`). Keep it free of DOM, React and floating-point maths
whose result could differ between engines (no `Math.sin` in the simulation): the browser and the
server must replay the same session bit for bit.

## Game version

`GAME_VERSION` (`version.ts`, exported by `index.ts`) is the version of the game for its players, `X.Y.Z`. Bump it
in every change of the game a player can notice. The site declares it in `constants/site.ts` → `MODULES`
(id `sage-range`), so a tab left open says "New Sage Range version: X.Y.Z." (`update.modules.sage-range` in
`messages/<locale>.json`) instead of the generic message. It is not `RULES_VERSION` nor `BOARD_SEASON`: bumping it
resets nothing. There are no patch notes yet, hence `notesHref: null`; once a page exists, put its route there.

## Gameplay and scoring

A range silhouette (bust: head, neck, torso) rises (unreadable), holds while
a dashed ring fills (identity visible: orange = hostile, grey with a no-shoot mark = decoy), waits a
HIDDEN extra hold (the opening cannot be anticipated: reaction time stays a reaction), opens (solid
ring draining), then sinks. Openings are staggered (`maxOpen`, `openGapTicks`) so every window stays
humanly reachable; windows are 1.2 s / 0.95 s / 1.0 s (Elite keeps a full second: its targets move and take two hits). The server refuses sessions whose average
reaction time is below `MIN_HUMAN_REACTION_MS` over enough targets (`isHuman`); the client runs the same
check, so such a session is never shown as a new best, never stored, never offered to the board (its
results say why), and a stored best that fails it is dropped on read. Hostile targets wear the
difficulty's armour (`armor` in `core/config.ts`): none on Recruit (one hit anywhere), a vest on
Regular (two body hits, one head hit), vest and helmet on Elite (two hits anywhere); a protected zone
takes two hits, an unprotected one falls to one. Shooting before it opens = early shot; shooting a decoy = heavy penalty;
letting a decoy go = points, but only within a streak started by a kill (at streak 0 it pays nothing
and starts nothing, so a session without a shot scores 0); letting a hostile go = streak lost. What is drawn is what can be hit (`hitZone` in `core/engine.ts`
↔ `silhouette`/`gear` in `render/draw.ts`): the head disc is the head, the neck column and the rounded torso
are the body (the head bonus stays on the head the player sees), and armour is drawn INSIDE the silhouette (the
helmet is a cap over the head disc, the vest a plate on the torso), so a helmet never makes a head look bigger
than its zone and the head zone is the same size with or without one. Kill points = base + head bonus +
speed bonus, times the streak multiplier; the end bonus rewards accuracy and head precision. The
speed bonus (`speedBonus` in `core/engine.ts`) is quadratic in the time from the opening to the kill:
`POINTS.speed` up to `SPEED_FLOOR_TICKS` (150 ms; faster earns no more, so inhuman reactions are
never rewarded and `isHuman` stays the floor), then `POINTS.speed × (left / room)²` down to 0 at the
end of the window, so it drops fastest while the kill is fast (see Balance below). The full scoring maths, with
every constant, is in `README.md` → How the Sage Range score works; the start screen shows a short
version under the rules (`ScoreHelp` in `ui/screens.tsx`, closed `<details>`): its sentences
(`scoreHelp` labels) hold `{placeholders}` filled from `SCORE_FACTS` (`core/config.ts`), so the numbers a
player reads always come from the rules. A scoring change updates the README and, if a sentence no longer
holds, the `scoreHelp` copy in every locale. Mimic decoys (Regular, Elite) look hostile until they open:
patience is the skill. Values live in `core/config.ts`; changing them changes scores, so bump
`RULES_VERSION` (it also starts new boards and forgets the saved personal bests).

### Balance

`core/balance.test.ts` plays seeded bot players on the real engine (no `Math.random`): each
profile has a reaction time, a follow-up delay, a head-aim share, an aim spread and an error rate
(decoys shot, early shots); "good+speed" is "good" with a pro's reactions, to isolate what speed
alone is worth. `npm run test` runs a few seeds and guards the balance (speed gap within bounds,
skill levels in order, decisions and head aim still paying, a good player graded C on Recruit, every
bot passing `isHuman`); `RANGE_BALANCE_RUNS=200 npx vitest run games/sage-range/core/balance.test.ts`
prints the full table. Mean scores over 200 seeds, rules 8 (a decoy left alone pays only within a streak),
with rules 7 in brackets:

| Level   | pro             | good            | good+speed      | average         | casual          | pro / good    | speed alone   |
| ------- | --------------- | --------------- | --------------- | --------------- | --------------- | ------------- | ------------- |
| Recruit | 27 688 (27 868) | 21 259 (21 502) | 24 911 (25 204) | 15 665 (15 895) | 11 029 (11 247) | ×1.30 (×1.30) | ×1.17 (×1.17) |
| Regular | 32 970 (33 289) | 21 384 (21 750) | 27 568 (28 052) | 10 360 (10 718) | 3 799 (4 157)   | ×1.54 (×1.53) | ×1.29 (×1.29) |
| Elite   | 31 797 (32 241) | 19 649 (20 193) | 27 399 (28 062) | 10 404 (11 024) | 4 351 (4 998)   | ×1.62 (×1.60) | ×1.39 (×1.39) |

A player who never shoots scores 0 on every level (rules 7 paid them for every decoy left alone).

Kill rates, reactions, grades and `isHuman` do not depend on the points: every profile grades C or
better on Recruit and passes `isHuman`. The target is a clear, not crushing gap: a pro scores about a
third more than a good player on Recruit and about half more on the armoured levels (a second hit
makes slow kills slower), while decisions keep their weight (a decoy resets a streak that now
multiplies bigger kills).

## Results in the URL

A finished session pushes `#r=<code>` (seed + shots + optional tag, `core/share.ts`): Back returns
to the results, a reload keeps them, and the address is the share link. Opening a code that this
page load did not play replays it and shows it read-only ("shared session", "beat this score").
The code holds no session length: a test-hook run (shortened) does not replay faithfully. Results
buttons stay inert for 900 ms so a late in-game click cannot skip them.

## Host side (this site)

- Route: `app/[locale]/range/page.tsx` (static Server Component: metadata + labels from
  `messages/<locale>.json` → `range.game`, plus the site's `common.newTab` as `newTab`; never in
  `CLIENT_MESSAGES`) and `RangeClient.tsx`
  (adapters). Pathname `/range` in every locale (`i18n/pathnames.ts`); header entry
  `nav.range` (`accent`), footer and sitemaps follow `NAV`. `RANGE_ENABLED` turns the home teaser
  into a link.
- Storage: one localStorage key, `LS_SAGE_RANGE` (`lib/storage.ts`), read through
  `useSyncExternalStore` (server snapshot `null`), so the page stays static.
- Leaderboard: `app/api/range/scores/route.ts` (GET boards, POST a session) + `lib/range-scores.ts`
  (Netlify Blobs store `sage-range`, compare-and-swap writes; process memory outside production).
  The server REPLAYS the submitted seed and shot log and ranks only its own score; the IP is used
  for the in-memory rate limit only and never stored. Replay proves a score matches a legal shot
  sequence, not that a human fired it.
- Player identity: the player pastes their Steam profile link (`/id/<vanity>` or
  `/profiles/<SteamID64>`). `lib/steam-profile.ts` (pure) parses it and Steam's answers. With
  `STEAM_API_KEY` set (server only, `lib/env-server.ts`; free key at steamcommunity.com/dev/apikey),
  the route uses the Steam Web API (ResolveVanityURL, GetPlayerSummaries); without it, the public
  XML view (`steamcommunity.com/…/?xml=1`), which Steam often answers with HTTP 429 from Netlify's
  shared IPs: the key is optional but makes the first resolution of a profile reliable. The route
  first replays the session and reads the boards: a score that cannot enter the board is answered
  "not ranked" without any Steam call. Otherwise it fetches the profile and ranks the entry under
  the persona name (cleaned and filtered by the game) with the medium avatar and the canonical
  profile URL; one board line per profile. Resolved profiles are cached in the same store (key
  `steam-<id64|vanity>-<id>`, `lib/steam-profile.ts` → `profileCacheKey`): used without asking Steam
  for 24 h (`PROFILE_FRESH_MS`), and past that as a fallback when Steam does not answer. A cached
  profile lives only as long as its player holds a board line: after every submission that reaches the
  board write, `pruneCachedProfiles` (`lib/range-scores.ts`) deletes the `steam-` keys whose SteamID64
  is on no board (evicted players, unranked submissions, every profile once a new season starts and
  someone submits). Best effort: a prune failure is logged, never fails the submission. The link is not proof of ownership: a demo board,
  moderated by hand. Avatars load from `*.steamstatic.com` (`img-src` in `lib/security-headers.ts`).
- Feedback (host side): `renderFeedbackLink({ className, children, context })` is called on the
  start screen and on the player's OWN results (never on a shared session) with
  `context` = `{ screen, difficulty, sensitivity }` (selected or played level, the CS2 sensitivity of
  the settings; `SageRangeFeedbackContext`). The game only renders what the host returns, with its
  `feedback` label as children; it knows nothing of the transport. Here, `RangeClient.tsx` returns
  `FeedbackLink` (`FeedbackForm.tsx`): a discreet button opening a dialog (neutral `components/ui`
  API) prefilled from the context: felt sensitivity (too slow, right, too fast), CS2 sensitivity and
  level (editable), an optional message (`FEEDBACK_MESSAGE_MAX` 1000 chars) and a honeypot. No name, no
  e-mail. It posts to Netlify Forms: `lib/range-feedback.ts` builds the urlencoded body (`form-name`,
  `bot-field`, then `FEEDBACK_FIELDS`) and POSTs it to `/__forms.html`; `public/__forms.html` is the
  static twin Netlify detects at deploy (same name, same field names: change both together). Never put
  `data-netlify`/`netlify` attributes in React code (the OpenNext adapter fails the build). The middleware
  skips paths with a dot, so `/__forms.html` is not localized; the CSP needs nothing (`connect-src 'self'`).
  Submissions appear in Netlify > Forms once "Form detection" is on; the privacy page states what
  Netlify records (IP address, user agent) and the 12-month retention. Form copy: `range.feedback` in
  `messages/<locale>.json`, read by `page.tsx` and passed as props (not in `CLIENT_MESSAGES`).
- Update notice (docs/architecture.md → Update notice): `RangeClient.tsx` passes `beforeStart={checkForUpdate}`
  and `onPlayingChange={setPlaying}` (`useUpdateHold(playing)`). The game awaits `beforeStart` before EVERY
  session (first start, restart, challenge) and starts only on `true`; a rejection starts it. While it waits, another
  start click is ignored, the level and mode of the click are kept, and leaving the screen cancels the start. The
  check takes 1.5 s at most: past a few seconds the browser no longer accepts the start click as the gesture that
  captures the mouse. `onPlayingChange` says `true` when the session starts (countdown included) and `false` when it
  ends (results, abandon, menu, Back, unmount); a pause is still playing. So the bar never shows during a session,
  and a waiting one appears after it. Tests: `tests/unit/range-update-notice.test.tsx`, `tests/e2e/range.spec.ts`.
- Touch-only devices (`(hover: none) and (pointer: coarse)`) get an explanatory screen; the switch
  is CSS-only (no hydration mismatch).
- Tests: `tests/e2e/range.spec.ts` uses the test hook `window.__SAGE_RANGE_TEST__` (seed, short
  session, no countdown); hooked runs never offer the leaderboard. It plays the pause flow in
  training and checks that Esc abandons a competitive run. `tests/e2e/range-feedback.spec.ts` opens
  the feedback form from the start screen and from the results (`/__forms.html` mocked with
  `page.route`) and the score help; `tests/unit/range-feedback.test.ts` covers the prefill and the body,
  `tests/unit/range-feedback-link.test.tsx` the `renderFeedbackLink` prop and the score help.

## Movement, sensitivity, crosshair

Moving targets strafe like a player (`strafe` in `core/engine.ts`): speed builds up by `accel` per
tick to the target's `maxSpeed`. Before the end of its lane it brakes with the same acceleration,
starting on the last tick that still lets it stop inside the lane (`brakeDistance`, integer), so it
slows down, stops less than one tick of top speed short of the end and comes straight back: no hard
stop, no freeze at the edge. A target already strafes while guarded and keeps the same motion when it opens: the
player tracks it during the wait, and the opening is never a sudden jump. Speeds are 1/100 arena units per tick so the maths stays integer.

Settings (`core/settings.ts`, saved with the bests): the CS2 sensitivity `cs2Sensitivity` 0.01–10.00 (up
to three decimals, default 1.00), the crosshair (style, colour, size 1–10) and the sound switch (`sound`,
OFF by default: opt-in). The former `sensitivity` field (relative to the desktop cursor) has no CS2 equivalent:
it is ignored on read and the player starts from 1.00; the former `muted` flag is ignored too, so sound starts off
for everyone.

CS2-matched sensitivity: during a session the canvas captures the mouse (Pointer Lock, requested with
`unadjustedMovement: true`, plain capture if the browser refuses), and the crosshair moves by
`movementX/Y × unitsPerCount(cs2Sensitivity)` arena units, times the arena's scale on screen (the same hand
movement on any screen size). `unitsPerCount` = sensitivity × 0.022 degrees (CS2's `m_yaw` and `m_pitch`)
× the focal length of a CS2 screen drawn as the 16:9 arena: CS2's fixed 90-degree field of view on 4:3 is
106.26 degrees across 16:9, so the focal length is 800 / tan 53.13° = 600 arena units. The match is made at the
screen CENTRE (chosen over an edge match or a true perspective): small corrections and tracking feel as in CS2, while a flick from the centre
to the edge takes about 44% more hand than in CS2 (where the camera turns instead of the crosshair). No DPI
setting is needed: with raw input `movementX` is the mouse's own counts, as in CS2. Without raw input (the
browser refused the option, or returns no promise: Safari, older Firefox) the counts went through the system's
pointer speed and acceleration, and a note says the sensitivity is approximate for 6 s after each capture
(`rawInputNote`); a browser that silently ignores the option is taken as raw. Esc releases the capture and
pauses (training; competitive abandons), Resume captures it again. The capture is kept after the last tick, while the
last effects play, and released only when the results replace the stage: released at once, the mouse moved at
the system's speed and could leave the window before the results. Without capture (refused, or `pointerLock: false` in the test hook) the
plain cursor position is used and no sensitivity applies.

## Rendering, feedback and sound

Kept light for small integrated GPUs (a test on an Intel Iris Xe laptop ended in a full system freeze, cause not
established; these limits were added after it): the canvas bitmap never exceeds `MAX_CANVAS_PIXELS` (about
1920 x 1080, `canvasDpr` in `render/draw.ts`, device ratio at most 2), no canvas shadow or `ctx.filter` is used
(an open target gets a bright outline, the countdown digit is flat), and sounds are opt-in and capped.

- Static backdrop (`render/backdrop.ts`): the picture (dimmed, blurred so it never shows shapes a player could
  take for targets), sky, floor, lanes, back wall and rail bars are painted ONCE into an offscreen canvas at the
  canvas resolution, and drawn as one image per frame. It is rebuilt only when the canvas size, the picture (once
  loaded) or the target size changes. The picture is blurred by shrinking it 8 times and smoothing it back up
  (no GPU filter). The flickering ceiling lights, the distance labels (the display
  font may load late) and the progress bar stay per frame.
- Render interpolation: the simulation moves targets in 1/60 s ticks; `PlayField` keeps each target's x
  from before the last tick and `drawFrame` draws it at `prev + (x - prev) × alpha` (`interpolatedX`), with
  `alpha` = the leftover simulation time / `TICK_MS`; the rise, sink and timing rings use the same
  fractional time. A 144 Hz screen gets smooth motion; the drawing trails the engine by less than one tick
  (at most 1.3 arena units at Elite's top speed). The hit test, the replay and the shot log stay on the tick grid.
- No screen shake: it moved the drawn targets away from their hit zones and ignored reduced motion. A decoy hit or
  an early shot is signalled by the red vignette (`drawPenalty`), the ring and the floating points.
- Sounds (`render/sound.ts`): shot, hit, headshot (any head hit) and error (decoy hit, early shot), each a few
  oscillator or noise nodes, master gain 0.35. `soundsFor` maps a tick's events to sounds. The AudioContext is
  created on the shooting click only (a user gesture), never while the sound is off; without WebAudio, or when a node fails,
  the game plays silently. A sound asked while the context is still starting (the click that
  creates it also fires the first shot) plays as soon as the resume settles, so the first shot of a visit is
  heard; only one sound waits that way, and it is dropped if the context never runs. At most `MAX_VOICES` (4)
  sounds play at once (extra ones are dropped), and every node has a scheduled stop. The context is closed when the session ends.

## Competitive and training modes

The start screen picks a mode above the level (`ModePicker` in `ui/parts.tsx`; `MODES`, `isRanked`,
`selectMode` in `core/saved.ts`). Training is the default for a first visit (a newcomer discovers the
game with a pause, and a stray Esc or Alt+Tab does not throw a run away), then the last mode chosen
comes back (`mode`, saved like the level; an unknown value reads as training). A session
keeps the mode it started in.

- **Competitive**: no pause. Esc or hiding the tab (the animation stops there: a de facto pause)
  ABANDONS the run, countdown included: the stage closes on an "abandoned" screen (phase
  `abandoned`: restart the same level, or back to the range), nothing is stored and nothing is
  unlocked. No paused-but-competitive state exists, so a paused (frozen) run can never be aimed at
  and then ranked. With the capture on, Chrome uses the Esc that releases it and sends the page no
  key event, so a capture lost while the window keeps focus and stays shown counts as Esc and
  abandons (`lockLost` in `ui/SageRange.tsx`, after `ESC_SETTLE_MS` so the focus events settle). A
  window that loses focus while still shown (Alt+Tab, a click on another screen) does NOT abandon:
  the clock keeps running, targets escape, and the canvas asks for a click to capture again (the
  player only loses points, so nothing is gained). A run that already
  ended (`game.over`, during the last effects) is kept. Settings are locked during the
  run (there is no menu to change them); they stay on the start screen. The HUD shows a reminder
  (`hudCompetitive`) and the controls panel says Esc abandons.
- **Training**: Esc and a focus loss pause as before, with the settings in the pause menu. Its
  sessions are never stored as a best, never offered to the board, never submitted and never clear a
  level (results show `trainingUnranked`; the "best" shown there stays the competitive one). Its
  share link replays like any other (the code holds no mode).

`recordSession` (`core/saved.ts`) records a finished session: only an eligible (not a test-hook
session, `isHuman`) COMPETITIVE one counts. It can become the level's best and clears the level at
`UNLOCK_GRADE`; a training session records nothing, since a run that could be paused (and aimed
while frozen) proves less. The mode is client-side honesty like
the seed (see Known limits): the server cannot tell a training code from a competitive one.

The modes came with `BOARD_SEASON` 3 and `RULES_VERSION` 8 (a decoy left alone no longer pays outside a
streak): boards and saved bests from before (when a paused run could be stored) are forgotten, and share
links made under rules 7 no longer replay.

### Known limits (kept)

The client chooses the seed (an offline perfect run is possible) and any Steam profile link can be
pasted: the board is a moderated demo.

## Personal best, sent whenever the player wants

The browser keeps, per level, the best session's score AND its share code (`core/saved.ts`). The
start screen shows it with "see this run" (replays it) and "send my best" until it is on the board:
the player can try as often as wanted and send the best one later; the server replays the code like
any live submission (`payloadFromRun`). A better session replaces the stored best (not sent yet).
Test-hook and training sessions are never stored as a best.

## Level unlock and the selected level

Levels open in order (`isUnlocked`): Recruit always, the next one once the level below is CLEARED,
i.e. finished with grade `UNLOCK_GRADE` (C) or better (`recordClear`; grades in `core/summary.ts`,
`gradeAtLeast`). The gate is a grade, not a score: the grade reads decisions, accuracy, head precision
and time to damage, never the point values, so a scoring change does not move it. Only an eligible COMPETITIVE session clears (not a test-hook session, not one the server would refuse,
`isHuman`; `recordSession`): a training session never opens a level.

The results screen (own and shared sessions) shows time to damage, head precision, accuracy, kills,
correct decisions as a share of all decisions (`decisionRate`, the grade's decision quality) and the
error counts. It does NOT show `reactionMs`: that figure stops at the first shot near the target, not
at the first move of the aim, so on still targets it equals the time to damage and its name would
promise a measure the game does not take. It stays computed for the server's `isHuman` floor
(`MIN_HUMAN_REACTION_MS`). A real reaction time (aim movement onset) would need a new session code
and a `RULES_VERSION` bump.

Grades (`gradeFor` in `core/summary.ts`) come from a weighted performance: 35% decision quality, 25%
accuracy, 20% head precision, 20% speed (time to damage, full at 250 ms, none at 700 ms). S from 0.90,
A from 0.78, B from 0.62, C from 0.45, D below. To make the unlock easier or harder, change
`UNLOCK_GRADE` in `core/saved.ts` (one line, same gate for every level; Elite has none after it). It
moves no score, so no `RULES_VERSION` or `BOARD_SEASON` bump is needed, and levels already cleared
stay open.
The cleared levels are saved apart from the bests (`cleared`) and are NOT stamped with `BOARD_ID`: a new
board or new rules forget the bests, not the progress. Data saved before `cleared` existed (no list)
keeps what the former rule opened: every stored best above 0, from any board, counts as cleared
(`parseCleared`), then the list is written with the next save.

The results guide the next step (`levelGuide` in `core/saved.ts`, unit-tested), so a player who progresses is
not sent back to a plain menu: after a competitive session at `UNLOCK_GRADE` or better on a level that
has one above, the primary button is "Go to <next level>" (back to the start screen with that level
selected, ready to start); while the level above is still closed, a line says how to open it
(`difficultyLocked`, also after a training session). On the last level, a pass says "beat your best"
(`topLevelGoal`); under `UNLOCK_GRADE` on any level above the first, a "Back to <level below>" button
is offered (and on the last level, a line suggesting it, `topLevelStepDown`). "Back to the range"
always returns to the start screen.

The start screen selects the last level chosen (`selected`, saved on every choice and on every start;
`selectLevel` / `selectedLevel`), or the first level when that one is locked.

A best is stamped with the board it was played for, `BOARD_ID` = `v<RULES_VERSION>-s<BOARD_SEASON>`
(`core/config.ts`). On read, a best from another board is dropped: once the rules change or the
boards are reset, no stale record (with a link that no longer replays) stays on the start screen,
(the cleared levels stay open, see above). A future periodic board (monthly next to all-time) would
stamp its period the same way.

## Resetting the leaderboard

All boards (the three difficulties) are ONE blob: key `boards-<BOARD_ID>` (e.g. `boards-v5-s2`) in
the Netlify Blobs store `sage-range`. The store is site-wide: deploy previews and production share it, so scores
made while testing a preview stay on the production board until reset.

Preferred reset: bump `BOARD_SEASON` in `core/config.ts` and deploy. The boards start empty under
a new key and every browser forgets its personal bests, while the rules and share links stay valid.
The old blob stays in the store (harmless; delete it as below to tidy up).

Deleting the blob only (the bests saved in browsers stay, and can be sent again):

- Netlify dashboard → the project → Blobs → store `sage-range` → delete the `boards-<BOARD_ID>` entry; or
- Netlify CLI from a linked checkout: `npx netlify blobs:delete sage-range boards-<BOARD_ID>`
  (`npx netlify blobs:list sage-range` shows the current key).

Removing one entry by hand: download it with `npx netlify blobs:get sage-range boards-<BOARD_ID>`, edit the
JSON, upload it with `npx netlify blobs:set sage-range boards-<BOARD_ID> --input <file>`. Bumping
`RULES_VERSION` also starts empty boards, but it changes the rules and invalidates every share link.

Removing a player on request (the privacy policy promises it): remove their board entry as above; the
next submission prunes their cached profile, or delete it at once with
`npx netlify blobs:delete sage-range steam-id64-<SteamID64>` (and `steam-vanity-<name>` if they pasted
a `/id/` link; `npx netlify blobs:list sage-range` shows the keys).
