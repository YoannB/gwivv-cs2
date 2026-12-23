# Testing discipline (`lib/ai` pure modules are the reference example)

## Unit (Vitest, `tests/unit/*.test.ts`) — 100% branch on PURE logic

Cover pure logic to 100% branch coverage, with inline fixtures and no `fs` /network/mock: this is
why `lib/ai/parse-agent.ts`, `lib/ai/parse-skill.ts`, `lib/ai/compose.ts` (`composeRun`), and
`lib/ai/skill-pure.ts` (`serializeSkillResources` / `validateSkillInputs`) are the template —
deterministic, fast, and each `it` locks one branch (including every `throw` and every
`??` / `continue` / `includes` boundary). Replicate this shape for any new pure lib.

Gotcha: a pure-module test that builds its fixtures by calling the parser at
top-level (`const X = parseAgent(...)`) must give every fixture a closing `---`; the parser is
fail-fast, so a missing tail delimiter throws at module import (before any `it` runs) and yields
"0 test / Failed Suites" while other files still pass. Inline fixtures in
`agent-parser.test.ts`/`skill-parser.test.ts` already close correctly; keep it that way.

IDENTITY-AGNOSTIC: tests check that an identity value reaches its consumer (`PALETTE` →
`buildTheme`, `SITE_NAME` → `Logo`, …), never the identity values themselves (colours, name,
drawing): a site rewrites them, and a test pinning them would fail for no reason (see
`tests/unit/site-identity.test.tsx`). Specs that check the demo content (article titles in
`tests/e2e/articles.spec.ts`) are part of the demo and are rewritten with it.
`tests/unit/axons-version.test.ts` compares `AXONS_VERSION` with `package.json` only when the package is
named `axons` (docs/architecture.md → Versions).

The update checks need a deploy id: CI builds with a fake `DEPLOY_ID`, and `playwright.config.ts` gives it
to `next dev`. `tests/e2e/update-banner.spec.ts` skips itself on a server started without one.

Client AI credit logic (the browser half of the quota) is unit-tested to 100% branch too, with a
real store and a real React root in jsdom and only the boundary mocked: `lib/api.ts` (`fetch`
stubbed, fake timers for the 30 s abort), `lib/store.ts`, `hooks/use-store.ts` (selectors:
`tests/unit/use-store.test.tsx` counts re-renders), `hooks/use-daily-limiter.ts` and
`hooks/use-ai-call.ts` (`postJson`, `next-intl` and the `constants/site.ts` switches mocked).
`tests/unit/capabilities-files.test.ts` parses every real `capabilities/` file, so a YAML slip
in an agent or a skill fails `npm run test`, not a visitor's call.

## Coverage thresholds (`vitest.config.ts`)

`npm run test` runs `vitest run --coverage`, and the thresholds fail it:

- 100% statements / branches / functions / lines on `lib/**`, on the client credit hooks
  (`hooks/use-ai-call.ts`, `hooks/use-daily-limiter.ts`, `hooks/use-store.ts`) and on
  `i18n/{locales,pathnames,client-messages}.ts`;
- a global floor (60% statements / branches / lines, 55% functions) over `lib/`, `hooks/`, `i18n/`,
  `components/`, `constants/` and `providers/`. `coverage.include` lists these folders, so a file no
  test imports counts at 0% instead of being invisible.

The IO modules are excluded from coverage (`coverage.exclude`) because Playwright covers them (next
heading): `lib/ai/agent.ts`, `lib/ai/quota.ts`, `lib/ai/skill-io.ts`, `lib/articles/source.ts`,
`lib/og/assets.ts`, `lib/og/render.tsx`, `i18n/request.ts`, and the site's `lib/range-scores.ts`
(Sage Range boards, `tests/e2e/range.spec.ts`). A new IO module under `lib/` joins that
list, with the E2E spec that covers it; a new pure module gets its 100% tests. Never lower the
`lib/**` threshold to make a run pass. A derived site may lower the global floor if it adds
untested UI; it keeps the 100% rules. `npm run test:watch` runs without coverage.

## IO & network — covered by E2E, not unit

`loadSkill` (`lib/ai/skill-io.ts`), `run` (`lib/ai/agent.ts`), `runPrompt` (`lib/ai/agent.ts`),
and the Route Handlers are not mocked in unit; they are covered by
Playwright E2E with `page.route` mocking `/api/run` for client-boundary behavior (see
`tests/e2e/home-ai.spec.ts`), and by server-contract E2E using the Playwright `request` fixture for
Route Handler validation before the network (see `tests/e2e/api-run.spec.ts`). Structural,
persistence, and quality checks live in `tests/e2e/home.spec.ts`, `tests/e2e/home-persistence.spec.ts`,
and `tests/e2e/home-quality.spec.ts`.
E2E selectors must be scoped: the showcase demonstrates `LanguageSwitcher`/`ThemeToggle` and the SEO CTA reuses
the "Test the AI" label, so multiple `.lang__btn`/`.theme-toggle`/"Test the AI" buttons coexist in
the DOM — scope to the header (`getByRole('banner')`) for language/theme and to `#showcase` for
the AI button, or Playwright strict mode fails before the click. Headless Chromium negotiates
`Accept-Language: en-US`, so `goto('/')` renders English (intended middleware behavior, not a bug):
language-independent structural asserts stay on `/` and use `toBeVisible()` (never a hardcoded FR
substring); asserts that need an exact FR label navigate to `/fr` (forced locale).
CI serves the production build (`next start`, `playwright.config.ts` switches on `CI`) with
`AI_QUOTA_FAIL_MODE=open`, `NEXT_PUBLIC_AI_DAILY_LIMIT=3`, a placeholder `OPENROUTER_API_KEY`
(AI layer on, never called) and a fake `NEXT_PUBLIC_DISQUS_SHORTNAME` (comments on, so the cookie
banner is present) set in `ci.yml`, with no `NEXT_PUBLIC_ADVERTISING_*` (default layout: no rail, ~912px column): under `next dev`
the on-demand compilation made specs time out, and a missing daily limit (0) disables the AI
button and makes the server quota answer 429 to every call. Pull requests run the `chromium`
project only; nightly/manual runs add `mobile`.
`npx playwright install` is a documented prerequisite (browsers are not auto-downloaded
everywhere; on a Linux CI, `npx playwright install --with-deps chromium`); a missing executable
fails every test before rendering. Visitor-level specs also cover a visitor without JavaScript
(`no-js.spec.ts`), slow JavaScript (`slow-js.spec.ts`: the splash leaves at `SPLASH.maxMs`) and the
HTTP status a crawler gets (`http-status.spec.ts`: real 404s, the `/page/1` 308).

URLs in specs: the default locale has no prefix (`localePrefix: "as-needed"`), so build expected
hrefs/URLs with `lp(locale, path)` / `lpRe(locale, path)` (`tests/e2e/support/locale-path.ts`)
instead of hard-coding "/fr/...": the same spec then passes for a site whose
`NEXT_PUBLIC_DEFAULT_LOCALE` differs. Navigate with the explicit prefix (`goto("/fr")`) to force a
locale (the middleware redirects to the canonical URL). `playwright.config.ts` loads `.env*` with
`@next/env`, so specs see the same `NEXT_PUBLIC_*` as the server.

## Verification philosophy

Definition of done for `lib/`: `npm run test` green and the pure modules at 100% branch coverage.
`npm run format:check` must pass too (Prettier config in `.prettierrc`; line endings are LF,
enforced by `.gitattributes`).
Do not claim a lib is covered from a passing run alone: a command that starts without an obvious
error is not a passing test. `npm audit` must report severity / affected package / fix
availability / impact; never claim "zero vulnerabilities" from direct-dependency versions alone.

## Continuous integration (`.github/workflows/ci.yml`)

- Trigger: pull requests to `main` that are not drafts (marking one "Ready for review" starts the
  run; a new push cancels the run in progress), plus a nightly `schedule` and `workflow_dispatch`.
  A branch without a pull request runs nothing.
- Steps: `npm ci`, typecheck, lint, format check, unit tests (with the coverage thresholds),
  build, Playwright E2E, Storybook build, and an informative `npm audit`. The Playwright report is
  uploaded when a step fails; browsers are cached per version. The nightly and manual runs end
  with the Lighthouse performance budget (next heading).
- No secret needed: browser specs mock `/api/*`, server-contract specs stop at validation (see
  the environment set by `ci.yml` above).
- To make it mandatory, add a ruleset on `main` (Settings → Rules → Rulesets): require a pull
  request and the `verify` status check, block force pushes, keep the bypass list empty.

## Performance budget (Lighthouse CI, `lighthouserc.json`)

A regression guard, not a gate: the last step of `verify` runs Lighthouse CI on the build the job
just made, in the nightly `schedule` and `workflow_dispatch` runs only (never on pull requests).

- Tool: `npx --yes @lhci/cli@<exact version>` (version pinned in `ci.yml`), deliberately not a
  devDependency: pull requests and Netlify builds do not install it, and `npm audit` of the project
  does not cover it. Bump it by hand and audit it in a scratch folder when you do.
- Target: the built app served by `npm run start` (lhci `startServerCommand`, same environment as
  the E2E), not the Netlify site. It measures the commit under test without CDN or network noise;
  the deployed site's real-world numbers come from PageSpeed Insights.
- URLs: `/`, `/articles`, one article, and a 404 (`ignoreStatusCode` lets Lighthouse measure an
  error page). Default locale, no prefix (`localePrefix: "as-needed"`).
- 3 runs per URL, Lighthouse default mobile profile with simulated throttling; every assertion
  sets `aggregationMethod: "median"` (lhci's default, `optimistic`, would hide regressions).
- Assertions are all `warn`: performance score >= 0.90, LCP <= 2500 ms, FCP <= 1800 ms,
  CLS <= 0.1 (Google's "good" thresholds). The step also has `continue-on-error: true`, so neither
  a warning nor a Lighthouse crash fails the workflow.
- Reports: written to `.lighthouseci/` (git-, Prettier- and ESLint-ignored), uploaded as the
  `lighthouse-report` artifact (7 days), and the median run per URL is tabled in the run summary.
  Never use lhci's `temporary-public-storage` target: it publishes the reports publicly.
- Next step (not automated, a separate change on request): after about a week of nightly runs,
  tighten the budgets from the observed medians (+25 % on LCP/FCP, score minus 0.05), still `warn`;
  turning them into `error` is a later, separate decision once they are proven stable.
- Derived site: set the repository variable `LIGHTHOUSE` to `off` (Settings → Secrets and
  variables → Actions → Variables) to skip the step without touching code; otherwise edit the
  URLs and budgets in `lighthouserc.json` (the article slug must exist; drop the article URLs when
  `ARTICLES_ENABLED` is false).

## Cross-tool invariants (alias, audit --force, preview deploy, versions)

The import alias `@` is declared in three places that must agree: `tsconfig.json` `paths`,
the Next resolution, and `vitest.config.ts` `resolve.alias`. A divergence means a test can
be green while production is broken (or the reverse) — `@/lib/...` resolving differently per
toolchain. When you touch any of the three, re-check the other two; this is the single most
silent way the `lib/ai` 100%-branch suite can lie to you.

Never run `npm audit fix --force` without inspecting the major bumps it introduces; after any
controlled fix, re-run lint, test, and build. `npm audit` may still report transitive
vulnerabilities even with recent direct deps — read severity / package / fix / impact, and
never claim "zero vulnerabilities" from direct-dependency versions alone.

A local `next dev` run does not validate the deployment. The definition of done includes a
Netlify preview deployment verified end-to-end: App Router page SSR, the AI Route Handler,
production env vars, cache behavior, image generation if `next/image` is in use, and
streaming if adopted. Do not manually pin the Netlify/OpenNext adapter without a documented
reason — pinning "to fix" a platform error usually deepens it. Prefer `eslint .` over the
deprecated `next lint`; keep one source of ESLint config. Re-validate stable versions,
Next/React/RSC advisories, the MUI changelog, and the OpenRouter catalog at every major
upgrade; do not impose a compiler major (e.g. TS) on the whole chain without checking
`peerDependencies` ranges first, and on `ERESOLVE` inspect the exact peer ranges before
reaching for `--force` / `--legacy-peer-deps` (they mask an incompatibility rather than
solve it). Patch-version pins live in `package.json`/`package-lock.json` — do not duplicate
them into these docs (single source of truth).

## Tool scope: never scan `.claude/**`

Claude Code keeps session worktrees in `.claude/worktrees/*`: full checkouts with their own
`.next`, `storybook-static` and sources. Every Definition-of-done tool must skip them, and must
say so explicitly rather than rely on an implicit default:

- ESLint: `".claude/**"` in the global ignores of `eslint.config.mjs` (flat config does not read
  `.gitignore`; without it a checkout with worktrees reports ~1.9k errors).
- Prettier: `.claude/` in `.prettierignore` (Prettier also reads `.gitignore`, which lists it).
- TypeScript: `.claude` in `tsconfig.json` `exclude` (TS wildcards already skip dot-folders).
- Vitest: `.claude/**` in `test.exclude` (`include` is anchored anyway).
- Playwright needs nothing (`testDir: tests/e2e`); Storybook neither (`../components/**`).

`tests/unit/tooling-ignores.test.ts` asks ESLint (`isPathIgnored`) and Prettier (`getFileInfo`)
and checks the TS / Vitest configs; it fails if one of the ignores is dropped. Add the same
entry to any new tool that walks the repository. The ESLint and Prettier cases load the real
tool (config + plugins), which can exceed Vitest's 5 s default under a loaded parallel run: they
carry an explicit 30 s timeout. Give the same budget to any new case that instantiates a tool;
never relax an assertion to make it faster.
