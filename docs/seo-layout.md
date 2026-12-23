# Visual, layout & generic animation

## Rotating hero word

Reserve the max width with an invisible ghost span and animate absolutely-positioned in/out
layers; never let the animated text drive layout (it reflows sibling grid columns and resizes
inputs). Give the layers enough line-height/padding and `overflow:visible` so descenders
(g, j, p, y) are not clipped by `background-clip:text`. The interval sets state in its
callback (external system), never in an Effect body.

## Icons (generic SVG)

Draw the contour via `pathLength="1"` + animated `stroke-dashoffset`, with a dotted ghost
outline that stays visible (the "pencil sketch"); the draw cycle returns to `dashoffset:1`
(not `-1`) so the ghost fills the shape and nothing is ever fully blank. Solid marks (e.g.
cookie chips) are rendered as filled `.ui-icon__dot` paths, excluded from the draw/ghost
animation, so the glyph is recognizable at a glance.

## Pre-hydration splash

`app/layout.tsx` renders `AppSplash` (`components/ui/AppSplash.tsx`) as `#app-splash`: plain
server markup, full-screen `position: fixed` (no layout shift). The splash is an assumed design
choice (a mobile-app feel: the page appears whole, never piece by piece). Its contract:

- **Only when JavaScript runs.** The boot script (`lib/boot-script.ts`, an inline `<script>` in
  the root `<head>` through `components/ui/InlineScript.tsx`, run by the browser while parsing,
  before the first paint and before any bundle) adds `js` on `<html>`; `styles/ui/loader.css` shows `#app-splash` only
  under `html.js`. Without JS (a crawler, a blocked script) there is no splash: the content shows
  at once.
- **Leaves on hydration**: `SplashLoader` adds `.is-leaving` (never removed; see
  `docs/react-effects.md`).
- **Safety net**: the boot script also arms a `setTimeout(SPLASH.maxMs)` that adds
  `splash-timeout` on `<html>`; the same fade then hides the splash even if hydration has not
  happened (slow or stalled bundles). A JS timer, not a delayed CSS animation: the
  `prefers-reduced-motion` rule shortens every animation, the safety net must not depend on it.
  Both classes live on `<html>` (already written by the boot script, `suppressHydrationWarning`),
  never on the React-owned splash node: a pre-hydration change there is a hydration mismatch.
  React never resets them (no `className` on `<html>`), across client navigations too.
- `html:not(.js)` also hides the controls that cannot act without JS (theme toggle, language
  menu, burger, cookie banner and "Manage cookies" (no tracker can run without JS), the AI demo):
  each rule sits in the file that owns the block (`docs/styles.md`). Storybook adds `js` on
  `<html>` in `.storybook/preview.tsx` (stories show what a JS visitor sees).

`SPLASH` (`constants/site.ts`, type and validation in `lib/splash.ts`):

- `enabled` (`true`): `false` renders no splash at all (no node, no timer; `js` is still set).
- `bar` (`true` in the demo): the `.loader__bar` progress bar.
- `logo` (`false` in the demo): the real `Logo` with the `.splash-logo` class (120px,
  `logoBreath` keyframes), above the bar. The grid uses `place-content: center` so the two stay
  together in the middle.
- `maxMs` (`3000`): the safety net, an integer >= 500 (`SPLASH_MIN_MS`) or the build fails.
  3000 because derived sites animate their logo in the splash (a drawn pencil, an animated mark)
  and the breath cycle is 2.6 s: 1 s would cut them; a normal mobile hydration rarely takes
  longer, and beyond about 3 s a screen without content reads as a broken page.

The splash logo is animated by its keyframes on `.splash-logo` (`styles/ui/loader.css`), the same
way the header logo and the loader are styled: never redraw the logo in CSS (a mask or `::before` duplicating the paths). The global
`prefers-reduced-motion` rule (`styles/a11y.css`) freezes every CSS animation, the splash's
included; an SMIL `<animate*>` in the drawing is not covered by it. The logo's SVG ids come from
`useId` (`components/ui/Logo.tsx`), so splash and header never share a gradient/mask id. The root 404
hides the splash by CSS (`body:has(.root-not-found)`), whatever it shows. Unit:
`tests/unit/app-splash.test.tsx`, `tests/unit/boot-script.test.ts`; e2e:
`tests/e2e/splash.spec.ts` (no splash without JS, leaves on hydration, `js` survives client
navigation), `tests/e2e/slow-js.spec.ts` (bundles held: content visible once `maxMs` passed),
`tests/e2e/no-js.spec.ts` (every page readable and navigable without JS).

### Navigation (no loading.tsx)

There is no `app/[locale]/loading.tsx`, and no `<Suspense>` may sit above a page that can call
`notFound()`: a Suspense fallback starts streaming, which sends the `200` status before the page
runs, and every 404 becomes a soft 404 (Next 16 docs: `loading.md` → Status codes). On the first
load the splash covers the wait anyway. On a client navigation the current page stays on screen
until the next one is ready, then appears whole; the only signal is one thin bar under the sticky
header: `NavPending` (`components/ui/NavPending.tsx`, Next's `useLinkStatus`) sits inside the
header and footer links and shows `.nav-pending.is-pending` (`styles/ui/loader.css`) after a 0.15 s
delay, so a fast navigation never flashes it. No per-component loaders. A new link that should
show it gets a `<NavPending />` child. e2e: `tests/e2e/splash.spec.ts` (RSC payload held).

## Detach-on-scroll video player

Bidirectional but geometry-locked. The trigger sentinel is `position:absolute` at the top of
the media (independent of the fixed state), and an in-flow placeholder takes the same height
the moment the media goes `fixed`, so the block height is identical in both states and the
sentinel is never displaced by the toggle (no flow↔fixed oscillation). The caption is rendered
outside the media component (in flow) so the placeholder equals the media to the pixel. Pinning
fires the instant the top leaves the viewport and un-pins the instant it re-appears. The
embedded iframe is never unmounted to "pause": `everMounted` is sticky-true and play/pause is
driven by the provider postMessage API (YouTube `enablejsapi=1`); the poster shows only until
first mount. The media is sized and centered (normal ≤ 560px, short ≤ 320px), never full-width.
While pinned, `hooks/use-footer-clearance.ts` writes the visible footer height into the CSS
variable `--footer-clearance` (scroll/resize, rAF-throttled, no React state) and the fixed
player's `bottom` adds it, so the player rises above the footer and never hides its links
(Manage cookies, GitHub). The detach sentinel is unaffected (no oscillation).
**Loading** (`lib/video-embed.ts`, unit-tested): the player is mounted at once when it is on
screen (>= 40%, playing, as before); otherwise it loads ahead, paused (`autoplay=0`), as soon as
it is within about one screen of the viewport (`VIDEO_WARM_MARGIN`), but never before the page's
`load` event plus an idle moment (then the YouTube origin is also preconnected): it is ready when
the visitor reaches it, and it never takes bandwidth from the first paint (LCP). The autoplay is
decided once at mount (the src never changes); visibility then drives play/pause, and the
iframe's `load` repeats the current command (one sent before the player was ready is lost).
e2e: `tests/e2e/hero-video.spec.ts`.
A short video (the `SEO_RESOURCES` video entry has `short: true`) adds `.seo-video-slot--short`:
the placeholder takes the 9:16 ratio (a 16:9 placeholder under a portrait player made the
content below jump by the height difference on pin) and the player is narrower in flow (200px)
and when pinned (180px, 150px under 900px).
The player is dismissible: a `.seo-video-close` button (CSS-only visibility, shown solely under
`.is-pinned`) calls `store.dismissVideo()`, an IN-MEMORY `videoDismissed` flag on
`lib/store.ts` (not persisted, not hydrated in `getServerState` beyond the `false` default).
Dismissed ⇒ the component forces `pinned = mode === 'fixed' && !videoDismissed`, so the reader
returns to flow at its original slot and never re-pins on scroll; the flag survives SPA
navigation (provider stays mounted) and resets on full reload / F5 (new document ⇒ new store
from the factory). No geometry changes on dismiss (placeholder == media height), so no jump and
no oscillation.

## Replacing the logo

Axons's logo is animated. An agent that redraws the logo of a derived site must either keep it
animated in the same spirit, or first ask the user, in these words: "Le logo d'Axons est animé,
voulez-vous aussi un logo animé ?". Never ship a static logo silently.

What carries the animation today:

- `components/ui/Logo.tsx`: the drawing (`logo__orbit`, `logo__axon`, `logo__pulse`, `logo__core`)
  and the SMIL `<animateMotion>` that moves the pulse back and forth along the axon (every logo:
  header, footer, loader, splash).
- `styles/ui/logo.css`: the `logo__*` parts' look (strokes, glow); a CSS animation of a part
  belongs here, on its `logo__*` class.
- `styles/ui/loader.css`: the splash breath (`.splash-logo`, `logoBreath`), shown when
  `SPLASH.logo` is on.

Reduced motion must be respected, SMIL included. The global rule in `styles/a11y.css` only
shortens CSS animations; it does not stop an SMIL `<animate*>`. A new animated logo therefore
either uses CSS animations only, or also stops its SMIL when `prefers-reduced-motion: reduce`
matches (e.g. render no `<animate*>` element, or pause the SVG's animations). Keep every SVG id
built from `useId`.

## Container & rails discipline

One `.container` layer per content column. Pages already wrapped in `PageShell`'s `Container`
must not add a second `.container` on inner blocks (Hero grid, Feature strip, …): double
max-width + double padding crushes the center column and is a top cause of cramped layouts and
of mobile horizontal overflow. The center column width is governed by the side rails; keep them
symmetric and thin (160px wide). Never 300+300 (that steals 600px from the content and squeezes
the feature strip). Three SEO resources are listed full-width in a single column (no auto-fill
grid that leaves an orphan gap); horizontal leaderboards are centered (`margin-inline:auto`).

Having no ads does not make the page wide: the column is decided by two build-inlined settings,
in `PageShell` only (`constants/site.ts`):

| `ADVERTISING_LAYOUT` (env) | `PAGE_WIDTH` (code)          | Result                                                                                      |
| -------------------------- | ---------------------------- | ------------------------------------------------------------------------------------------- |
| `true`                     | ignored                      | `.page-shell` grid: two 160px rails around the ~912px center column                         |
| `false` (default)          | `"default"` (Axons)          | `.container.page-shell--default`: the same column (912px above 1280px, full below), no rail |
| `false`                    | `"wide"`                     | `.container.page-shell--wide`: 1280px, with the wide centering fixes below                  |
| `false`                    | `"wide"` + `SITE_BACKGROUND` | the wide column over a fixed site background (see _Site background_)                        |

`PAGE_WIDTH` is a design choice (`validatePageWidth`, `lib/flags.ts`: any other value fails the
build). Without the advertising layout there is no `.page-shell` grid, no rail and no reserved
width. These settings are the intended way for a derived site to keep or remove the rails and
pick the width: never bypass `PageShell` in the pages (nor drop it for a bare `Container`), so
the single-column rule and the wide-background mode stay decided in one place (the column in
`PageShell`, the background through the same constants, see _Site background_).

In every layout, the hero tech items and the feature-strip items sit in the middle of their grid
cells; below 901px the tech list is a centered block of `max-content` columns (2, then 1 below
561px) with start-aligned items and left-aligned text, so the icons line up.
`page-shell--wide` alone scopes the CSS-only fixes the narrow column used to hide: the hero top
is centered (badge, title with its rotating word, subtitle, tech list, CTA), and the hero subtitle
and the FAQ (title + items) keep a centered reading measure (`--wide-measure`, 912px, about the
old column between two rails). Every such rule is prefixed with `.page-shell--wide` in the file
that owns the block (hero, roulette, FAQ): the rails and default layouts keep a left-aligned hero.

## Site background

The "wide + background" page mode: `PAGE_WIDTH = "wide"` plus `SITE_BACKGROUND` (code constants in
`constants/site.ts`, `null` in Axons, which ships no background image). `PageShell` still decides
the column; the background covers every page (articles, legal pages and the localized 404 do not
use `PageShell`), so `components/layout/SiteBackground.tsx` renders it once from the segment
layout, on `isSiteBackgroundOn(ADVERTISING_LAYOUT, PAGE_WIDTH, SITE_BACKGROUND)` (`lib/flags.ts`):
off with the advertising layout (ignored, like `PAGE_WIDTH`), off without a background.

```ts
export const SITE_BACKGROUND: SiteBackground | null = validateSiteBackground(
    {
        default: "/backgrounds/site-16x10.webp", // landscape (any screen without a better match)
        wide: "/backgrounds/site-16x9.webp", // optional, screens at least 16:9
        portrait: "/backgrounds/site-portrait.webp", // optional, screens at most 3:4
        portraitPosition: "center bottom", // optional, default "center"
        light: false, // optional, default false: dark theme only
    },
    PAGE_WIDTH,
);
```

- Fail-fast at build: a background with `PAGE_WIDTH` other than `"wide"`, a path that is not a
  root-relative `.webp`/`.avif`/`.jpg`/`.png`/`.svg` under `public/` (no quote, parenthesis,
  backslash or space: the path reaches CSS `url()`), or a position that is not a plain CSS
  `background-position`.
- Images live in `public/` (convention: `public/backgrounds/`). Keep them light (webp, about
  100 KB each).
- Rendering (`.site-bg` in `styles/base.css`): a fixed decorative layer (`aria-hidden`,
  `z-index: -1`, no pointer events), never `background-attachment: fixed` (ignored by iOS
  Safari). The paths are inline custom properties (`--site-bg-default`, `--site-bg-wide`,
  `--site-bg-portrait`); aspect-ratio media queries pick one, and a `url()` is fetched only where a
  matching rule uses it: one image per screen shape is downloaded.
- Light theme: hidden (`display: none`, so not downloaded) unless `light: true`. `data-theme` is
  set by the boot script before the first paint: no flash. Without JavaScript the dark tokens and
  the background apply.
- No scrim: Axons does not darken the picture. Readability comes from the blocks over it (cards,
  band shades); check the contrast of any text that sits directly on the background.
- No hydration mismatch (build-inlined constants only) and no CLS (a fixed layer takes no room).
- Performance: no preload by default. A CSS background can still become the LCP element on a
  sparse page. If Lighthouse says so, preload the variants with matching media queries in the
  segment layout (`<link rel="preload" as="image" href=... media="(min-aspect-ratio: 16/9)">`, one per
  variant, with media queries that never match together). A foreground first-screen picture uses
  `next/image` with `priority` instead. Axons' own budget (`lighthouserc.json`) is unaffected
  (no background); a derived site checks its own.

## Image-to-background fade

These are MUST rules for anyone, human or AI, adding a background image, a full-bleed band or a
hero picture. A picture never ends on a hard edge, and it never fades into a flat `--bg-0`
colour, which would cut the textured site background into a stripe.

1. Every edge of the picture that touches the page is MASKED to transparent (`mask-image`
   linear-gradient), so the fixed site background shows through. Never paint the edge with
   `--bg-0`.
2. With copy on one side, two mask layers are intersected: the vertical top/bottom fade and a
   horizontal fade towards the copy (`mask-composite: intersect` plus
   `-webkit-mask-composite: source-in`).
3. Readability comes from a local shade built from the theme tokens (`--bg-0` through
   `color-mix`): a linear gradient on the copy side, or a radial wash, masked by the same
   vertical fade. Never a hard-coded black: the light theme must follow.
4. A foreground illustration on the band also fades at its bottom (`.band__figure`, depth
   `--band-figure-fade`, default 22%).
5. On mobile the copy sits under the picture or on it: the fade and the shade become vertical and
   the crop position changes.

`Band` (`components/ui/Band.tsx`, neutral, CSS in `styles/layout/containers.css`) applies all of
them; use it instead of hand-written masks:

```tsx
<Band
    image="/images/band.webp" // root-relative under public/, validated (fails the build)
    position="right center" // background-position (default "center")
    mobilePosition="center" // below 900px (default: position)
    fade={["top", "bottom", "left"]} // edges masked to transparent (default top + bottom)
    shade="left" // none | left | right | bottom (default none)
    mobileShade="full" // none | bottom | full (default bottom when shade is set)
    id="range"
    ariaLabelledby="range-title"
    className="range-teaser"
>
    {/* copy */}
</Band>
```

- The picture (`::before`) spans the viewport width (`inset: 0 calc(50% - 50vw)`, cut by
  `html { overflow-x: clip }`) while the children stay in the page column: place a band inside
  `PageShell`, with no second `.container` and no `overflow: hidden` on it, which would clip the
  bleed. Left/right fades apply above 900px only.
- Tuning by custom properties on the band's own class (zero-specificity defaults, so a site class
  wins): `--band-fade` (top/bottom depth, 25%), `--band-fade-side` (left/right depth, 50%),
  `--band-image-opacity` (1), `--band-shade-strength` (shade at the copy edge, 85%),
  `--band-shade-mid` (shade at 38%, 55%). A site may replace the shade gradient of its own band
  (for example a radial wash on `.my-band::after`) as long as it is built from `--bg-0` and keeps
  the mask.
- Picture loading: a band picture is a CSS background (no preload). When a band is the first
  screen, its LCP follows _Site background_ → Performance.

### Derived-site upgrade

A derived site that built the background and its bands by hand (gwivv-cs2 is the reference)
moves to the Axons mechanism without changing its look:

1. `PAGE_WIDTH = "wide"` and `SITE_BACKGROUND` with its three images (they may keep their current
   paths, e.g. `/images/bg-desktop-16x10.webp`), `portraitPosition: "center bottom"`. Delete its
   `body::before` rules and the `[data-theme="light"] body::before` rule from `styles/base.css`.
2. Render the home through `PageShell` (no bare `.container`), and put the bands inside it. A
   band then needs no inner wrapper capped at 1280px, no padding of its own and no
   `overflow: hidden` (it would clip the bleed; the figure overflow is cut by `html`).
3. Hero (`.hero::before` scene, bottom fade from 55%, `--bg-0` shade on the left, `70% center`
   crop and a bottom shade below 900px):
   `<Band image="/images/hero-scene.webp" position="right center" mobilePosition="70% center" fade={["bottom"]} shade="left" id="profile" ariaLabelledby="hero-title" className="hero">`
   with `.hero { --band-fade: 45%; --band-image-opacity: 0.9; --band-shade-strength: 100%; --band-shade-mid: 70%; }`.
   The character keeps its own bottom fade, or takes `className="band__figure"`.
4. Range teaser (picture right, faded top, bottom and towards the copy on the left, radial shade
   behind the copy, full-width shade on mobile):
   `<Band image="/images/range-band.webp" position="right center" mobilePosition="center" fade={["top", "bottom", "left"]} shade="left" mobileShade="full" id="range" ariaLabelledby="range-title" className="range-teaser">`
   with `.range-teaser { --band-fade-side: 60%; --band-image-opacity: 0.9; }` and, to keep its
   radial wash, `.range-teaser::after { background: radial-gradient(ellipse 70% 85% at 18% 50%, ...) }`
   above 900px. Its mobile switch moves from 640px to the band's 900px; keep a 640px rule for
   `--band-image-opacity: 0.6` if wanted.
5. Delete the hand-written `::before`/`::after` masks of both blocks; keep their copy styles and
   their `ch` measures.

## SEO block empty state

`SeoResources` follows the site's data: `HERO_VIDEO_ID` empty => no player block at all (no black
frame, no poster request to `i.ytimg.com`); `SEO_RESOURCES` empty => no cards grid (nor its ad
slots); both empty => the `#seo` section is not rendered. The detach-on-scroll hooks live in the
`SeoVideo` sub-component, mounted only when there is a video (hooks stay unconditional).

## Site chrome switches

`constants/site.ts`: `HEADER_NAV_ENABLED` (false = no header nav and no burger; the footer and the
HTML sitemap page still list every page), `GITHUB_LINK_ENABLED` (header and footer GitHub links),
`BRAND_ACCENT_FROM` (the brand word is `SITE_NAME[0..n)` plain + the rest in `<b>`, header and
footer). Optional messages: `nav.tagline` (+ `nav.taglineSub`) render a two-line tagline after
the brand (`.brand-tagline`, hidden below 760px); `footer.poweredBy` (rich tags `<next>`,
`<netlify>`) adds a credits line in the footer meta column. Absent keys render nothing (`t.has`).
`SITE_VERSION_DISPLAY` (site version in the footer, optional link) and `MADE_WITH_AXONS` (credit
link, off by default): docs/architecture.md → Versions.

Header links: `HEADER_SECTIONS` (anchors `/#<id>` to the home sections, labels `nav.<key>`) come
first, then the pages of `HEADER_NAV` (here none: every page is `header: false` and lives in the
footer and the HTML sitemap). On the home, `hooks/use-active-section.ts` marks the section in view
(`is-active` + `aria-current="location"`), an external store over scroll, resize and hash changes.
Each anchored section sets `scroll-margin-top` to clear the sticky header; `html` scrolls smoothly
unless the reader prefers reduced motion.

## Mobile guards

`html, body { overflow-x: clip }` (clip, not hidden: hidden creates a scroll container that
breaks the sticky header and the fixed video). Below 900px the rails are `display:none` and the
header nav becomes an absolutely-positioned dropdown; the video stays `fixed` but is dismissable
(see _Detach-on-scroll_ above) and toasts move to top-center (see _Toasts_ in
`docs/ui-material.md`), so the bottom is free. Header row must not overflow on narrow screens:
below 900px reduce gaps; below 600px hide the header `LimitBadge` and compact the language
switcher (hide the redundant current-locale text via `font-size:0` on `.lang__btn`, restored on
`.lang__flag`/`.lang__caret`); below 480px hide the brand word (`.brand > span { display:none }`)
keeping the `Logo`, because the `<Link class="brand">` carries `aria-label={SITE_NAME}` so the
accessible name survives (no a11y regression). This guarantees the theme toggle is never cut off
by `overflow-x: clip`. Clamp the hero title font-size on small screens so the longest rotating
word (nowrap) cannot overflow horizontally. The mobile nav panel is scrollable when taller than
the viewport (`max-height: calc(100dvh - 64px)` with a `vh` fallback, `overflow-y:auto`).

## Ads, bots, and the dev-only reset

Two build-inlined env variables (`constants/site.ts`):

- `NEXT_PUBLIC_ADVERTISING_LAYOUT` (`ADVERTISING_LAYOUT`, default false): the site is designed for
  ads or not. True: rails and ad slots (`components/ui/AdSlot.tsx`: the rails and the
  `SeoResources` leaderboards) exist in development (placeholders) and production (nothing shown
  until real tags exist, the rails keep their width). False: no rail, no slot, no placeholder,
  no reserved space anywhere (why reserve space for something never wanted); the content width
  is then `PAGE_WIDTH` (see _Container & rails discipline_).
- `NEXT_PUBLIC_ADVERTISING_CLIENT_ID` (`ADVERTISING_CLIENT_ID`): the ad network key, which may
  arrive after go-live; only meaningful with the layout. The real tag integration is not wired yet.

`ADS_ENABLED = isAdsEnabled(ADVERTISING_LAYOUT, ADVERTISING_CLIENT_ID)` (`lib/flags.ts`): ads are
declared (cookie banner purpose, legal pages) only with the layout AND a client id, because a
tracker that does not run is never declared. The cookie banner itself renders
only when a tracker needing consent is configured (`CONSENT_REQUIRED` = GTM id set or ads
enabled or comments active, pure `lib/flags.ts`): no banner theatre on a tracker-free site (CNIL).
It lists exactly the configured purposes (`cookie.purposes.{analytics,ads,comments}`); "Accept"
grants them all, "Refuse" none (Disqus comments: docs/articles.md → Comments). When it exists,
the footer "Manage cookies" button re-opens it (`reopenConsent`, in-memory; the stored choice
stays in effect until a new one is made) and withdrawing a previous "yes" reloads the page,
because an injected GTM (or Disqus) cannot be unloaded. The decision to render is taken solely
on the build-inlined `ADVERTISING_LAYOUT` and `ADS_ENABLED` constants — never on `typeof window !== 'undefined'` inside an
SSR'd component, because the server (window undefined) and client (window defined) would render
different trees and throw a hydration mismatch (the exact class of bug already killed in
`AdSlot` and the `ENVIRONMENT_FALLBACK` family). When `ADS_ENABLED` is true and real tags/consent
are not wired, the slot renders `null` deterministically on both sides; the rail keeps its fixed
grid width, so there is no CLS. The anti-bot icon from the mockup is not rendered. The limiter
reset button is gated by `process.env.NODE_ENV === 'development'` and inlined away in production
builds. Resetting must push an info toast from the click handler (user intent), not from an Effect.

## Social images (og:image, Twitter card)

Every page shares as a 1200x630 PNG card (title, description, site name + logo, host, and a
section badge on collection entries) in the page's language. `lib/seo.ts` adds `og:image`
(+ width, height, alt = the page title, type) and `twitter:card=summary_large_image` +
`twitter:image` through `pageMetadata` / `articleMetadata`: absolute URLs on `SITE_URL`.

- URL = `/og/<locale><logical path>.png` (`lib/og/model.ts`, pure, 100% branch): the logical route
  key (`/legal`, `/articles/<slug>`), never the localized path; the home is `index.png`. The `.png`
  dot keeps it out of the locale middleware (the matcher skips paths with a dot), so no rewrite or
  redirect ever touches an image.
- Route = `app/og/[locale]/[...path]/route.tsx`: `generateStaticParams` lists every image
  (`OG_PAGES` × served locales + every served translation of each enabled collection entry) and
  `dynamicParams = false`, so all images are prerendered at build (`●` in the build output) and any
  other path answers 404. Nothing is drawn at request time; a new page or entry needs a rebuild,
  like the page itself. `next start` serves them from the build cache (`x-nextjs-cache: HIT`); on
  Netlify the adapter serves the prerendered responses from its cache and the CDN, purged on deploy.
- Which page has its own image: `OG_PAGES` (`constants/site.ts`) = the app's pages (home
  `meta.home`, sitemap, legal, privacy, cookies; a new page adds `"/about": "pages.about"`: logical
  href → messages namespace with `title` and `description`, else `intro`), then the listing of
  every enabled collection. Entries are automatic (front matter title/description, collection
  title as the section badge). A page outside `OG_PAGES` shares the home image (alt = site name).
  The texts are read from the same messages as the page metadata, so the card never drifts;
  `lib/og/render.tsx` fits them (`truncate`: word boundary + ellipsis; `titleSize`).
- Front-matter `image`: embedded as a thumbnail in the entry's card (PNG, JPEG or SVG from
  `public/`; other formats are skipped). The JSON-LD `image` still points to the cover itself.
- Drawing = `components/og/OgImage.tsx` (`OgImage`), colours `OG_THEME` next to it (6-digit hex:
  the dark tokens + the `PALETTE.dark` accents), fonts and logo (`app/icon.svg`) loaded by
  `lib/og/assets.ts`. It is Satori JSX: flexbox only, inline styles, every element with several children
  `display: flex`, no CSS variables, no MUI.
- Fonts: Geist Regular/Bold in `assets/og/` (OFL, `assets/og/README.md`), with the `GPOS` table
  removed: Satori applied its kerning around spaces and drew irregular word gaps. Any replacement
  font must cover the accented Latin of the six locales; check a rendered card, not the build.
- Tracing: loaders read files with a literal `path.join(process.cwd(), …)`, so the tracer lists
  them in `.next/server/app/og/[locale]/[...path]/route.js.nft.json` (only needed if an image is
  ever rendered on demand). Covered by `tests/e2e/og-images.spec.ts` (tags, 200, `image/png`,
  1200x630 from the PNG header) and `tests/unit/og-*.test.ts`.

## Tabs, Terminal & scripted sequences (generic, no MUI)

`components/ui/Tabs.tsx`: a tab with `href` is a real link inside a `<nav>` (`aria-current=page`)
so the URL stays the source of truth (direct URL, reload, back/forward); a tab without `href`
is a `<button aria-pressed>` switching a panel via `onSelect`. Do not turn page navigation into
`role="tablist"`. The active tab is scrolled into view by a DOM-only effect (no state)
that sets the STRIP's own `scrollLeft`: never `scrollIntoView`, which also scrolls the window
and made the home page jump to the showcase on load (guarded in `site-config.spec.ts`).

## Empty state / 404

`app/[locale]/not-found.tsx` shows `EmptyUniverse` (`components/ui`, decorative SVG,
`aria-hidden`, theme tokens, CSS float/twinkle disabled under `prefers-reduced-motion`), the
404 code, a `notFound.text` line and a "back to home" button. Reuse `EmptyUniverse` for any
"nothing here" state rather than drawing a new illustration.
Status: every `notFound()` under `[locale]` (unknown path through the catch-all, unknown locale,
unknown slug, out-of-range `/page/N`) answers a real `404` + `robots: noindex`, because nothing
streams before the page (see _Pre-hydration splash → Navigation_: never add a `loading.tsx` or a
`<Suspense>` above such a page). e2e: `tests/e2e/http-status.spec.ts`.
Accepted limit (Next 16): a `notFound()` thrown before streaming gets an
empty HTML shell (`<html id="__next_error__">`, title and `noindex` in the head): the not-found UI
is in the RSC payload and the browser renders it. A visitor without JavaScript gets the 404 status
and the title, not the page body; crawlers get what matters (404 + noindex). Why: the not-found UI
is shown by a class error boundary (`next/dist/client/components/http-access-fallback/
error-boundary.js`, `getDerivedStateFromError`), and React's server renderer never uses error
boundaries: an error with no `<Suspense>` above it fails the shell (`fatalError` in
`next/dist/compiled/react-dom/cjs/react-dom-server.node.production.js`), and Next then sends its
error shell with the 404 status (`next/dist/server/app-render/app-render.js`, `getErrorRSCPayload`).
With a `<Suspense>` above (the former `loading.tsx`) the page area is client-rendered as well
(`<!--$!-->`), with a 200: the 404 body was never server HTML. Every 404 goes this way, the root
one included: `[locale]` matches any first segment (even `/file.xyz`, which the middleware skips),
its layout calls `notFound()` and `app/not-found.tsx` renders in the browser. Since that shell has
no root layout, the head boot script never runs there: `SplashLoader` also adds `js` on mount, so
the JS-only controls show on such a page. `tests/e2e/no-js.spec.ts` pins the no-JS 404 contract.
`components/ui/Terminal.tsx`: plain-text lines (never innerHTML) in a `role="log"` live region;
`live={false}` (static content: a sample, a listing) renders a named `role="region"` with no
`aria-live`, so nothing is announced.
`hooks/use-scripted-sequence.ts` reveals lines on an interval (setState in the interval
callback only) and shows everything at once under `prefers-reduced-motion`. A scripted demo is
a simulation: it must not call `/api/*` nor show AI quota/error states (see the
`TerminalShowcase` demo and `tests/e2e/site-config.spec.ts`).

## Accessibility

Target: WCAG 2.1 AA on everything axe-core can check. What the base guarantees:

- Skip link: the first focusable element of every localized page (`app/[locale]/layout.tsx`,
  `common.skipToContent`), off-screen until focused (`.skip-link`, `styles/a11y.css`), pointing at
  `<main id="main" tabIndex={-1}>` so focus really moves into the content (no ring on `<main>`). The
  root 404 (`app/not-found.tsx`) has none: it has no chrome before its `<main>` and no messages.
- Landmarks: `banner`, `main`, `contentinfo`, and named navigations (`nav.mainLabel`,
  `nav.footerLabel`, `nav.breadcrumbLabel`); every accessible name read by a visitor comes from
  `messages/<locale>.json` (no hard-coded English `aria-label`). `<html lang>` follows the locale.
- The cookie banner is a named `region` (`cookie.label`), not a `dialog`: it is non-blocking (no
  backdrop, no focus trap). Make it a real modal (focus trap, `aria-modal`, `inert` page) or keep it
  a region; never `role="dialog"` on a non-modal block.
- The pre-hydration splash is `aria-hidden` and holds no focusable element.
- The language switcher is a disclosure (button + list of buttons, `aria-expanded`,
  `aria-current` on the active language): Tab moves, Enter/Space picks, Escape closes and returns
  focus to the button. Do not give it `listbox`/`menu` roles without implementing arrow keys.
- Article code blocks and wide tables scroll horizontally, so they are focusable (`tabIndex=0`,
  `components/content/ArticleBody.tsx`): a keyboard user can scroll them.
- `:focus-visible` ring everywhere, `prefers-reduced-motion` kill-switch (`styles/a11y.css`).

Spec: `tests/e2e/a11y.spec.ts` runs `@axe-core/playwright` (tags `wcag2a`, `wcag2aa`, `wcag21a`,
`wcag21aa`) on home, articles list, an article, legal, privacy, cookies, sitemap and 404, in both
themes and in `fr` + `en`, and checks the keyboard path (skip link first, Enter focuses `<main>`,
Escape on the language switcher). No rule is disabled; the only exclusions are third-party iframes
(YouTube, Disqus), by selector. A new page type adds a line to its page list. A violation on a
brand colour is a design decision (`PALETTE` / `styles/tokens.css`): report it, do not silently
shift the palette. Example: the accents fail as text (`--accent-1` ~4.2:1 on the surfaces, `--accent-2`
~1.6:1 on the light backgrounds), so text uses `--accent-1-text` / `--accent-2-text`
(`styles/tokens.css`; ghost/outlined button labels, the brand word, the cookie banner link) while
fills, gradients and borders keep the accents; a site changing its accents re-checks both tokens.

axe catches roughly a third of the real problems. Manual checklist for a derived site (15 min,
Windows, NVDA + Chrome or Firefox), on home, a listing, an entry and a legal page:

1. Keyboard only (unplug the mouse): Tab from the address bar; the skip link appears first and
   Enter lands in the content. Every control is reachable, in a logical order, with a visible
   focus ring; nothing traps focus (cookie banner, video, language menu: Escape closes it).
2. Zoom 200% and a 320px-wide window: no horizontal scroll, no clipped text, the menu works.
3. NVDA (Insert+F7, Elements list): landmarks are named and in the page language; headings start
   at one `h1` and do not skip levels; links make sense out of context ("Learn more" is
   acceptable only next to its subject).
4. NVDA, read the page (Insert+Down): images are announced with a useful alt or skipped when
   decorative; the language switch is announced as a collapsed/expanded button; toasts and
   AI results are announced (live regions) without moving focus.
5. Forms (AI inputs): each field has an announced label, errors are announced and tied to the
   field; nothing relies on colour alone.
6. `prefers-reduced-motion` (Windows: Settings > Accessibility > Visual effects > Animation
   effects off): animations stop, nothing essential is lost.

## Design references and mockups

Mockups (attached to the agent, in `mockups/`, or described in the spec) are references, not
permission to break the architecture: map them to the existing components and CSS tokens, add no
`@mui/*` import outside `components/ui/material/`, keep the responsive strategy, the theme system
and the neutral component API. Visual changes go through `styles/**` (ordered by
`app/globals.css`), `components/ui/material/index.css` and the adapter components; business
components never depend on MUI class names. When a reference cannot be met within these rules,
say why and propose the closest compliant alternative.
