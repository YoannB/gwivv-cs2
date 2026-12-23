# Gwivv

> **Status:** work in progress.

Personal site of **Gwivv**, Counter-Strike 2 player: player profile, statistics, highlights,
loadout, and **Sage Range**, a browser aim-and-decision mini-game. Signature: _« La patience est une arme. »_

The product specification lives in `specs/`, the mockups in `mockups/`.

## Stack

- Next.js 16 App Router and Turbopack, React 19, TypeScript
- Material UI 9, isolated behind a neutral component API (`components/ui/`)
- `next-intl` 4: six locales, localized copy and URLs, browser-language detection with English as fallback
- Vitest, Playwright and Storybook 10 for verification
- Netlify deployment through the managed Next.js/OpenNext adapter

## Quick start

Prerequisites: Node.js 24 or newer, npm.

```bash
npm ci
cp .env.example .env.local
npm run dev
```

Every variable is documented in `.env.example`. Legal/publisher values go in `.env.local` locally
and in Netlify > Site configuration > Environment variables, never in the repository.

## Where things live

| Concern                    | File                                         |
| -------------------------- | -------------------------------------------- |
| identity and configuration | `constants/site.ts`                          |
| copy (every locale)        | `messages/<locale>.json`                     |
| routes                     | `i18n/pathnames.ts`                          |
| home                       | `components/home/Home.tsx`                   |
| logo / favicon             | `components/ui/Logo.tsx` / `app/icon.svg`    |
| colour tokens              | `styles/tokens.css` (in step with `PALETTE`) |
| social image               | `components/og/OgImage.tsx` (`OG_THEME`)     |

Coding agents start with `AGENTS.md`, which routes to the one doc in `docs/` matching the task.

## How the Sage Range score works

Everything below is derived from the code of `games/sage-range/core/` (`config.ts`, `engine.ts`,
`summary.ts`, `submission.ts`); the constant names are the ones to search for. The simulation runs in
ticks of 1/60 s (`TICKS_PER_SECOND` = 60, `TICK_MS` = 16.67 ms) and uses integer maths only, so the
browser and the server compute the same score bit for bit. Divisions are integer divisions rounded
down (`floor`). The player sees a short version under the rules of engagement on `/range`.

### Points per kill

A hostile target falls when its hit points (`TARGET_HP` = 2) reach 0. The shot that takes it down
scores:

```text
kill points = floor((POINTS.kill + head + speed) * multiplier(streak) / 100)

POINTS.kill = 100
head        = POINTS.headshot = 50 if that final shot hits the head, else 0
speed       = speedBonus(elapsed, openTicks)
```

**Speed bonus** (`speedBonus` in `engine.ts`). `elapsed` is the number of ticks between the moment
the target opened and the killing shot; `openTicks` is how long the target stays open on that level.

```text
room  = openTicks - SPEED_FLOOR_TICKS
left  = min(room, max(0, openTicks - elapsed))
speed = floor(POINTS.speed * left^2 / room^2)

POINTS.speed      = 300
SPEED_FLOOR_TICKS = 9   (150 ms)
```

A kill within 150 ms of the opening earns the full 300 (faster earns no more, so inhuman reactions
are never rewarded); after that the bonus falls on a quadratic curve, steepest while the kill is
still fast, down to 0 when the window closes. Some values:

| Kill after the opening | Recruit (`openTicks` 72, 1.2 s) | Regular (57, 0.95 s) | Elite (60, 1.0 s) |
| ---------------------- | ------------------------------- | -------------------- | ----------------- |
| 150 ms or less         | 300                             | 300                  | 300               |
| 200 ms                 | 272                             | 263                  | 265               |
| 300 ms                 | 220                             | 198                  | 203               |
| 500 ms                 | 133                             | 94                   | 103               |
| end of the window      | 0                               | 0                    | 0                 |

**Streak multiplier** (`multiplier` in `engine.ts`), in percent, read before the kill is counted:

```text
multiplier(streak) = 100 + min(streak, POINTS.streakCap) * POINTS.streakStep
POINTS.streakStep = 10, POINTS.streakCap = 10   (from x1.0 up to x2.0)
```

The streak grows by 1 with every kill and with every decoy left alone inside a streak. It goes back
to 0 on a decoy shot, an early shot or a hostile that escapes. Example on Recruit: a head kill at
250 ms scores `floor((100 + 50 + 245) * 100 / 100)` = 395 with no streak, and 790 at a streak of 10.

### What differs per level

The point values (`POINTS`), the streak multiplier, the penalties and the end bonus are the same on
every level. What changes is how a hostile falls, how long it stays open and how hard decisions are
(`DIFFICULTY_CONFIGS`; the start screen reads the same values through `LEVEL_SCORE_FACTS`):

| Level   | `armor`         | Hits to take a hostile down  | Open window (`openTicks`) | Movement (`maxSpeed`) | Decoys (`decoyPercent`) | Look hostile until they open (`mimicPercent`, share of decoys) | Open at once (`maxOpen`) |
| ------- | --------------- | ---------------------------- | ------------------------- | --------------------- | ----------------------- | -------------------------------------------------------------- | ------------------------ |
| Recruit | none            | 1 anywhere                   | 72 ticks, 1200 ms         | still                 | 25%                     | 0%                                                             | 1                        |
| Regular | vest            | 2 on the body, 1 on the head | 57 ticks, 950 ms          | some move (0 to 110)  | 35%                     | 15%                                                            | 1                        |
| Elite   | vest and helmet | 2 anywhere                   | 60 ticks, 1000 ms         | all move (40 to 130)  | 45%                     | 35%                                                            | 2                        |

Armour takes one hit point (`TARGET_HP` = 2) per hit; an unprotected zone takes both at once. So:

- the head bonus goes to the zone of the shot that takes the hostile down. On Recruit that is the
  only shot; on Regular a body hit followed by a head hit still earns it; on Elite a head kill needs
  two head hits, or a body hit then a head hit;
- the speed bonus counts up to that killing shot, so on the armoured levels the second hit sets it,
  and it reaches 0 at the end of that level's window (1200, 950 or 1000 ms);
- head precision (end bonus, grade) counts every damaging hit, not only killing ones.

### Decoys, penalties and missed shots

| Event                                                | Points                                 | Streak     |
| ---------------------------------------------------- | -------------------------------------- | ---------- |
| Decoy shot (`POINTS.decoy`)                          | -150                                   | back to 0  |
| Early shot, before the target opens (`POINTS.early`) | -50                                    | back to 0  |
| Hostile that escapes (window closed untouched)       | 0                                      | back to 0  |
| Shot that hits nothing (`POINTS.wasted`)             | -20                                    | unchanged  |
| Decoy left alone, streak at 0                        | 0                                      | stays at 0 |
| Decoy left alone, streak above 0 (`POINTS.rejected`) | `floor(25 * multiplier(streak) / 100)` | +1         |

A decoy left alone pays only within a streak started by a kill, so a player who never shoots scores 0. A shot at a target that is still rising, or still guarded while it looks hostile (a mimic decoy
included), is an early shot. The running score never drops below 0 (`addScore`). Two accepted shots
are at least `FIRE_COOLDOWN_TICKS` = 6 ticks (100 ms) apart.

### End-of-session precision bonus

```text
accuracy     = hits / shots
headshotRate = head hits / hits
bonus        = floor(POINTS.precisionBonus * accuracy) + floor(POINTS.precisionBonus * headshotRate)
               (0 when the session has no kill)
POINTS.precisionBonus = 500   (up to 1000 in all)

final score  = sum of the points above + bonus
```

`hits` counts every damaging shot on an open hostile, armour hits included.

### Time to damage and grade

Time to damage is the mean, over the hostiles that were hit, of the time from their opening to
their first damage, in ms (`timeToDamageMs` in `summary.ts`). The grade (`gradeFor`) does not read
the points, so a scoring change never moves it:

```text
decisionRate = (kills + decoys left alone) / (kills + decoys left alone + decoys shot + early shots + escaped)
speed        = clamp((700 - timeToDamageMs) / (700 - 250), 0, 1)   (0 without any damage)
performance  = 0.35 * decisionRate + 0.25 * accuracy + 0.20 * headshotRate + 0.20 * speed
```

S from 0.90, A from 0.78, B from 0.62, C from 0.45, D below. Grade C (`UNLOCK_GRADE`) in a
competitive session opens the next level.

### Server check: replay and the human floor

A leaderboard submission carries only the seed and the shot log (tick, x, y). The server rebuilds
the session from them (`replay` and `verify` in `submission.ts`: same seeded generator, same
`stepGame`) and ranks the score it computes itself, never a score sent by the browser. It then
refuses a session faster than human (`isHuman`): the reaction time is the mean time from a hostile's
opening to the first shot aimed near it (within `AIM_RADIUS_FACTOR` = 2 target sizes), and a session
with at least `MIN_REACTION_SAMPLES` = 5 kills whose mean is below `MIN_HUMAN_REACTION_MS` = 130 ms
is not ranked. The opening comes after a hidden random hold, so it cannot be anticipated. Replay
proves the score matches a legal shot sequence, not that a person fired it: the leaderboard is
moderated by hand.

Changing any of these values changes scores, so it comes with a `RULES_VERSION` bump (new boards).

## Verification

The Definition of done (`AGENTS.md`):

```bash
npm run typecheck && npm run lint && npm run format:check && npm run test && npm run build && npm run test:e2e && npm run storybook:build
```

plus `npm audit`. CI (`.github/workflows/ci.yml`) runs the same sequence on pull requests to `main`.

## Deployment on Netlify

1. Connect the repository to Netlify (Next.js is detected; do not pin the adapter without a reason).
2. Configure the environment variables (see `.env.example`). `GOOGLE_SITE_VERIFICATION` takes the Google Search
   Console token (the `content` of the HTML tag, not a secret); redeploy after setting it.
3. Check the deploy preview of every pull request before merging.

Locale routing runs through a root `middleware.ts`: the Netlify adapter does not support the
Next.js 16 `proxy.ts` convention yet (`proxy.ts.disabled` is parked for that day, see `docs/architecture.md`).

## Taking an update of the base app

This site is a clone of [Axons](https://github.com/YoannB/axons), kept as the `upstream` remote.
Releases are tagged (`vX.Y.Z`) and their notes list what changed and how to migrate. Take one deliberately, on a branch:

```bash
git checkout -b chore/upstream-vX.Y.Z
git fetch --no-tags upstream "refs/tags/vX.Y.Z:refs/tags/axons/vX.Y.Z"
git merge axons/vX.Y.Z
```

Only that one Axons tag is fetched, as `axons/vX.Y.Z`, so it never mixes with this site's own `vX.Y.Z`
tags (Axons has a `v0.1.0` too). The `upstream` remote is set once with
`git config remote.upstream.tagOpt --no-tags`, so a plain `git fetch upstream` imports no tag either.
Never push the `axons/*` tags to `origin`: no `git push --tags`, push a site release by name
(`git push origin v0.2.0`).

The merge updates `lib/axons.ts`, the Axons version the site runs (also shown by `/version.json`): never edit
it by hand; the site's own version stays in its `package.json`.

Resolve every conflict on purpose: **identity** (the files of _Where things live_, content, deleted demo)
keeps this site's version, then port by hand any new key or constant the release added;
**engine** (everything else) takes the upstream change unless this site deliberately changed that code.
Then run the full Definition of done, open a PR and check the deploy preview before merging.

## License

Copyright (C) 2026 Yoann Barbier.

Licensed under the **GNU Affero General Public License v3.0 only** (`AGPL-3.0-only`), inherited from
the Axons base app. See [`LICENSE`](LICENSE): the `LICENSE` file is the only binding text.
