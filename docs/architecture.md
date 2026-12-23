# Architecture & placement

## Three planes of "model-facing" content (do not conflate)

- `lib/ai/**` = code (parse, compose, network, error normalization). Imported normally.
- `capabilities/**` = content loaded by the app at runtime via `readFileSync(process.cwd())`:
  `capabilities/agents/<id>.md` (one file per agent) and `capabilities/skills/<id>/` (one
  directory per skill, manifest `SKILL.md` + resource files). Not imported → not bundled by
  the tracer (see the _Deploy note_ heading in `docs/ai-capabilities.md`).
- `AGENTS.md` + `docs/**` = instruction loaded by the coding agent from disk, on demand.
  Never routed through `loadSkill`/`serializeSkillResources`; the app does not read them.

## Repository layout

```text
app/            Next.js App Router (root layout, [locale] segment, /api/run, sitemap, og images)
capabilities/   model-facing agents and skills, read at runtime
components/     neutral UI API (ui/), the MUI adapter (ui/material/), layout/home/content
constants/      site identity and configuration (site.ts)
content/        Markdown collections (content/<collection>/<id>/<locale>.md)
docs/           on-demand rules for coding agents (routed by AGENTS.md)
hooks/          client hooks, including the single AI call hook
i18n/           next-intl routing, pathnames, request config
lib/            pure logic and server modules (lib/ai, lib/articles, lib/text…)
messages/       localized user-facing copy, one file per locale
providers/      app providers
public/         static assets
styles/         global (non-MUI) CSS, ordered by app/globals.css
tests/          Vitest unit (tests/unit) and Playwright E2E (tests/e2e)
mockups/        the Axons design references (delete them in a derived site)
```

## Layout & authority

- `app/layout.tsx` = true root: owns `<html>`/`<body>`, global metadata, the `globals.css`
  import, the pre-hydration splash node, and the inline boot script (`InlineScript`). Resolves
  localized `lang` via `getLocale()`.
- `app/[locale]/layout.tsx` = segment: validates locale, `getMessages({ locale })`, mounts
  providers + chrome: Header + `<main>` + Footer, then CookieBanner/GtmScript/SplashLoader. Must
  not contain `<html>`/`<body>` nor import `globals.css`. Exposes `generateStaticParams`.
- `app/[locale]/page.tsx` = home metadata (`meta.home`) + the home body
  (`components/home/Home.tsx`).
- Legal/sitemap pages = static Server Components (`params:{locale}`).
- `app/[locale]/[...rest]/page.tsx` = catch-all calling `notFound()`: unknown paths under a
  locale render `app/[locale]/not-found.tsx` inside the segment layout. Without it Next renders
  its default 404 outside the layout (no providers, no SplashLoader) and the splash only leaves at
  `SPLASH.maxMs`. There is no `app/[locale]/loading.tsx` (nor a `<Suspense>` above a page): it
  would start streaming before `notFound()` runs and turn every 404 into a 200
  (docs/seo-layout.md → Pre-hydration splash → Navigation). `app/not-found.tsx` (root) only serves paths matching no locale: language-neutral,
  the splash is hidden by CSS (`body:has(.root-not-found)`), never removed.
- `app/[locale]/articles/**` = article listing + pages, fed by `content/articles/` (site
  content read through `lib/articles/source.ts`, not model-facing); see `docs/articles.md`.
- `app/api/run/route.ts` = the one AI entry (a declared `agentId` is required; see _HTTP_ in
  `docs/ai-capabilities.md`). There is no other AI route.
- `lib/frontmatter.ts` = the one front matter reader (YAML via the `yaml` library), shared by
  the Markdown entries (`lib/articles/parse.ts`) and the AI capabilities (`lib/ai/parse-*.ts`).
- `components/ui/` = neutral public API + generic SVG/CSS (no MUI). `components/ui/material/`
  = the only MUI adapter (own `index.css`). `components/{layout,home,content}/` = composition.
- `tests/unit/` (Vitest) and `tests/e2e/` (Playwright) must not overlap: Vitest `include`
  excludes `tests/e2e/`; Playwright `testDir` is `tests/e2e`.

## Boot-script placement (a recurring trap)

The anti-FOUC / anti-banner-flash script must run inline, while the browser parses the `<head>`,
before the first paint and before any bundle: `components/ui/InlineScript.tsx` renders it as a
plain `<script>` in the true root `app/layout.tsx` (the pattern of Next 16's guide
`preventing-flash-before-hydration.md`). Do not use `next/script` `strategy="beforeInteractive"`
for it: in the App Router its inline code is queued in `self.__next_s` and runs only once the
Next runtime has loaded (after the first paint; never while the bundles are slow, which the splash
safety net relies on: `tests/e2e/slow-js.spec.ts`). `InlineScript` is a Client Component whose
`type` is `text/javascript` in the server HTML and `text/plain` on the client
(`suppressHydrationWarning`): React never renders an executable `<script>` (no dev warning
"Encountered a script tag while rendering React component"), and it never runs twice. Its source is built by
`lib/boot-script.ts` (unit-tested by running the string in jsdom). It reads localStorage
(JSON-decoded, as `writeLS` stores it) then the theme cookie, resolves `system` via matchMedia, sets `documentElement.dataset.theme`, adds
`has-consent` when the consent cookie exists, and sets `lang` from the pathname for every
served locale (the list is serialized from `i18n/locales.ts` at build). First of all it adds `js`
on `<html>` (JavaScript runs: the splash and the JS-only controls show) and, when `SPLASH.enabled`,
arms the splash safety net (`splash-timeout` after `SPLASH.maxMs`; docs/seo-layout.md →
Pre-hydration splash).

Host-injected `<head>` markup: production `*.netlify.app` (never deploy previews) inserts a
promotional HTML comment plus line breaks right after `<meta charSet>`, and no setting turns it
off. Left in place it fails hydration (minified React error #418): React discards the server HTML
and client-renders the whole document (body children after the RSC scripts, ~400 ms of blocking
time). So, before anything else and in its own try/catch, the boot script removes every comment
and whitespace-only text node that is a direct child of `<head>`: React and Next never render
those there (their `<!--$-->` markers live in `<body>`), so the rule matches host markup only,
whatever its text, and never touches an element. The line breaks must go too (they alone still
trigger #418). A deploy preview cannot show the fix; the real check is production. Tests:
`tests/unit/boot-script.test.ts`, `tests/e2e/host-head-comment.spec.ts` (replays the exact
injection on a legal page). Netlify's deploy-preview drawer, appended at the end of `<body>`, does
not break hydration and is left alone.

## Security headers

`next.config.ts` applies `buildSecurityHeaders` (pure `lib/security-headers.ts`, unit-tested) to
every route. Framing defaults to same origin (`X-Frame-Options: SAMEORIGIN` + CSP
`frame-ancestors 'self'`); `FRAME_ANCESTORS` (build-time, server-only) adds origins allowed to
embed the site (e.g. a portfolio showing it in an iframe), in which case `X-Frame-Options` is
dropped because it cannot express an allowlist. Invalid sources fail the build. Netlify deploy
previews have their own hosts: list them explicitly, never widen to `https://*.netlify.app`.
Third-party comments add the Disqus origins (`*.disqus.com`, `*.disquscdn.com`, `disqus.com`
frames) to `script-src`, `style-src`, `img-src`, `frame-src` and `connect-src` only when comments
are active: `next.config.ts` reads `COMMENTS_ENABLED` from `constants/site.ts` (docs/articles.md →
Comments).

## Divergence note — do NOT "fix" per generic tutorials

A common Next/next-intl skeleton puts `i18n.ts`, `navigation.ts`, `proxy.ts` under `app/`.
In this repo they do not. Server message-loading config = `i18n/request.ts`; typed
navigation/routing = `i18n/routing.ts`; interception = `middleware.ts` at the root (active,
because the Netlify adapter does not yet support the `proxy` convention — the deprecation
warning is expected and acceptable), with `proxy.ts.disabled` parked at the root. Do not
move these under `app/`, and do not delete `middleware.ts` to silence the warning.

## Middleware matcher (root `middleware.ts`)

The interception matcher must exclude technical and API routes (`api`, `_next`, `_vercel`,
`trpc`, and any path containing a dot (assets, the `app/icon.svg` favicon) — which is what keeps the social images `/og/<locale>/….png` out of it, see
docs/seo-layout.md → Social images), and must be adapted if the app ever gains a dynamic
route or a route whose path contains a dot — a too-wide matcher intercepts `/api/*` and
breaks the AI handlers, a too-narrow one leaks unlocalized traffic. This is the live
`middleware.ts` (kept active for Netlify, see the divergence note above); the parked
`proxy.ts.disabled` carries the same matcher for the day the adapter supports `proxy`.

Besides next-intl, the middleware answers one rule itself: a paginated listing's `/<page segment>/1`
is a 308 to the listing (docs/articles.md → Pagination): answered before any rendering, it stays a
real 308 whatever streams in the page (a `redirect()` after streaming started degrades to a client
redirect with HTTP 200). `proxy.ts.disabled` mirrors it.

## Versions

| Version | Source                         | Who changes it                                      |
| ------- | ------------------------------ | --------------------------------------------------- |
| site    | `package.json` `version`       | the site, at each of its releases                   |
| Axons   | `lib/axons.ts` `AXONS_VERSION` | each Axons release only; a site gets it by merge    |
| deploy  | Netlify's `DEPLOY_ID` at build | nobody: unique per deploy, even for the same commit |

- `GET /version.json` (`app/version.json/route.ts`) answers `{ deployId, site, axons,
modules }` for the published deploy (`modules`: _Update notice_ below). `next.config.ts` inlines the deploy id and the site version at build
  (`DEPLOY_ID` is a build variable), so the answer describes the build that serves it. `no-store`:
  no browser or CDN copy survives a deploy or a rollback; do not make it static. `deployId` is
  `local` outside a real Netlify deploy (`lib/deploy-id.ts`). Its dot keeps it out of the middleware.
- `<meta name="generator" content="Axons X.Y.Z">` on every page (root metadata).
- Both are public: they tell anyone whether a site lags behind an Axons fix. Keep sites up to date.
- Footer (`constants/site.ts`): `SITE_VERSION_DISPLAY` (`enabled`, `href`: a URL or `null` for plain
  text) and `MADE_WITH_AXONS` (credit linking to the Axons repository, never with its version).

**Axons release:** bump `lib/axons.ts` together with `package.json` (and `package-lock.json`);
`tests/unit/axons-version.test.ts` fails when they differ. The Axons footer version links to the
GitHub release of its tag: that link answers 404 from the deploy until the release is published,
which is expected.

**Derived-site upgrade (v0.30.0):**

1. Never edit `lib/axons.ts`, so that it always merges without conflict. In a site, whose
   `package.json` has its own name and version, the test only checks that `AXONS_VERSION` is a valid
   version.
2. In `constants/site.ts`, choose `SITE_VERSION_DISPLAY`. The Axons value builds a GitHub release link
   from the site's own `GITHUB_URL`: keep it only if the site publishes releases tagged `vX.Y.Z`,
   else set `href: null` or another URL, or `enabled: false`.
3. Set `MADE_WITH_AXONS` to `true` to show the credit.
4. A site with its own locale files adds `footer.version` (`{version}`) and `footer.madeWith`
   (rich tag `<axons>`).

## Update notice

A tab left open keeps running the old JavaScript after a deploy. The notice compares the deploy id
inlined in the tab's bundle (`DEPLOY_ID`, `lib/deploy-id.ts`) with the one `/version.json` answers: any
other id is an update, a rollback included. Logic: `lib/update-check.ts`; wiring:
`hooks/use-update-check.ts`; UI: `components/layout/UpdateBanner.tsx` (mounted by `app/[locale]/layout.tsx`).

`UPDATE_NOTICE` (`constants/site.ts`):

- `"off"`: nothing mounted, no request.
- `"banner"`: a bar under the header. It cannot be closed and never blocks the page.
- `"blocking"`: a dialog that only its button leaves. It is only the bar while an input is dirty
  (`useDirtyGuard`) or an AI call runs.

Rules:

- **No timer.** An idle visitor triggers no request. Checks run on a click or key press (at most once
  every 5 minutes), on return to the tab, and in `checkForUpdate()`. A failed check changes nothing.
- No check when the id is `local` (`next dev`, a local build). Deploy previews compare with themselves.
- **Never an automatic reload.** The button does a normal reload (the HTML is `no-store`), after a
  confirmation if an input is dirty. If the old version still answers, that deploy no longer blocks:
  the dialog becomes the bar (its id is kept in sessionStorage, `lib/storage.ts`).
- The live region is rendered empty by the server and at hydration: no mismatch, and the message is
  announced without moving the focus.
- A link click in an old tab already loads the new version: Next compares build ids and falls back to a
  full navigation. So `deploymentId` stays unset (it would only add `?dpl=` to every asset).

To see it for real: open a deploy preview, push another commit to its pull request, wait for the new
deploy, then click anywhere in the tab left open.

### Standalone module (e.g. a game)

A module that imports nothing from the site exposes callbacks; its host page connects them:

```tsx
const checkForUpdate = useCheckForUpdate(); // hooks/use-update-check.ts
const [playing, setPlaying] = useState(false);
useUpdateHold(playing);

<Game
    // Before start: await it, start only on true. false = the blocking dialog is now shown.
    // It never rejects and never takes more than 1.5 s.
    beforeStart={checkForUpdate}
    // Playing: call with true when the game starts. Ended: call with false on results, abandon
    // and return to the menu. Nothing shows in between; a waiting notice appears at the end.
    onPlayingChange={setPlaying}
/>;
```

Leaving the page releases the hold (unmount). In `banner` mode `checkForUpdate()` always resolves to
`true`: the game starts, and the bar shows when it ends.

Its version, to get "New game version: 1.3" instead of the generic message:

1. The module exports its version; the site declares it in `constants/site.ts` (relative import):
   `MODULES = [{ id: "my-game", version: GAME_VERSION, notesHref: "/game/notes" }]`. `notesHref` is an
   internal route, an `https://` URL or `null`; it opens in a new tab.
2. Each locale file gets the whole sentence: `"update": { "modules": { "my-game": "New game version: {version}." } }`.

The old tab already holds the sentence and the link; it only reads the new number in `/version.json`. A
module that did not change, that it does not know, or without a sentence gives the generic message. When
several changed, the first in `MODULES` order is named.

**Derived-site upgrade (v0.31.0):**

1. Choose `UPDATE_NOTICE` in `constants/site.ts` and add `MODULES` (`[]` without a module).
2. A site with its own locale files adds the `update` messages; one with its own
   `i18n/client-messages.ts` adds `"update"`; one with its own `app/[locale]/layout.tsx` mounts
   `UpdateBanner` right after the header.
3. The bar sticks 64px below the top (the header height): adapt `.update-bar-region`
   (`styles/pages/update-banner.css`) if the header differs.
4. Tabs opened before this release have no detector: the notice works from the next deploy on.

## Site identity (one source per concern)

The app is one plain Next.js app; nothing merges a second source into it. What makes the site
itself lives in these files, edited in place:

| Concern                                                                             | File                                            |
| ----------------------------------------------------------------------------------- | ----------------------------------------------- |
| name, titles, URLs, palette, nav, collections, comments, splash, social-image pages | `constants/site.ts` (plain values)              |
| every UI string, one file per supported locale                                      | `messages/<locale>.json`                        |
| localized routes                                                                    | `i18n/pathnames.ts` (used by `i18n/routing.ts`) |
| home body                                                                           | `components/home/Home.tsx`                      |
| page frame (header, `<main>`, footer)                                               | `app/[locale]/layout.tsx`                       |
| logo drawing                                                                        | `components/ui/Logo.tsx`                        |
| colour tokens                                                                       | `styles/tokens.css`                             |
| favicon                                                                             | `app/icon.svg`                                  |
| localStorage keys                                                                   | `lib/storage.ts`                                |
| social image drawing and colours                                                    | `components/og/OgImage.tsx`                     |

`Logo` builds every SVG id of the drawing from `useId` (`${id}-grad`, `url(#${id}-grad)`): the
splash, the header and a loader can show the logo at once, and a literal id would be duplicated
(`url(#…)` then resolves to the first copy, the hidden splash's).

Creating a new site from this repository, and merging its later updates, is described in
`README.md`. Never introduce structural changes (new folders, indirection layers, file moves,
duplicated sources) without a written proposal approved by the user.
