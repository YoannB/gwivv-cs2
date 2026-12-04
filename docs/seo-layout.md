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
server markup, painted before any script, full-screen `position: fixed` (no layout shift), hidden
on hydration by `SplashLoader` through `.is-leaving` (never removed; see `docs/react-effects.md`).
Its content is `SPLASH` (`constants/site.ts`):

- `bar` (`true` in the demo): the `.loader__bar` progress bar.
- `logo` (`false` in the demo): the REAL `Logo` with the `.splash-logo` class (120px,
  `logoBreath` keyframes), above the bar. The grid
  uses `place-content: center` so the two stay together in the middle.

The splash logo is animated by its keyframes on `.splash-logo` (`styles/ui/loader.css`), the same
way the header logo and the loader are styled: never redraw the logo in CSS (a mask or `::before` duplicating the paths). The global
`prefers-reduced-motion` rule (`styles/a11y.css`) freezes every CSS animation, the splash's
included; an SMIL `<animate*>` in the drawing is NOT covered by it. The logo's SVG ids come from
`useId` (`components/ui/Logo.tsx`), so splash and header never share a gradient/mask id. The root 404
hides the splash by CSS (`body:has(.root-not-found)`), whatever it shows. Unit:
`tests/unit/app-splash.test.tsx`; e2e (JS disabled = the pre-hydration paint):
`tests/e2e/splash.spec.ts`.

## Detach-on-scroll video player

BIDIRECTIONAL but geometry-locked. The trigger sentinel is `position:absolute` at the TOP of
the media (independent of the fixed state), and an in-flow PLACEHOLDER takes the same height
the moment the media goes `fixed`, so the block height is identical in both states and the
sentinel is never displaced by the toggle (no flow↔fixed oscillation). The caption is rendered
OUTSIDE the media component (in flow) so the placeholder equals the media to the pixel. Pinning
fires the instant the top leaves the viewport and un-pins the instant it re-appears. The
embedded iframe is NEVER unmounted to "pause": `everMounted` is sticky-true and play/pause is
driven by the provider postMessage API (YouTube `enablejsapi=1`); the poster shows only until
first mount. The media is sized and centered (normal ≤ 560px, short ≤ 320px), never full-width.
While pinned, `hooks/use-footer-clearance.ts` writes the visible footer height into the CSS
variable `--footer-clearance` (scroll/resize, rAF-throttled, no React state) and the fixed
player's `bottom` adds it, so the player rises above the footer and never hides its links
(Manage cookies, GitHub). The detach sentinel is unaffected (no oscillation).
A SHORT video (the `SEO_RESOURCES` video entry has `short: true`) adds `.seo-video-slot--short`:
the placeholder takes the 9:16 ratio (a 16:9 placeholder under a portrait player made the
content below jump by the height difference on pin) and the player is narrower in flow (200px)
and when pinned (180px, 150px under 900px).
The player is DISMISSIBLE: a `.seo-video-close` button (CSS-only visibility, shown solely under
`.is-pinned`) calls `store.dismissVideo()`, an IN-MEMORY `videoDismissed` flag on
`lib/store.ts` (NOT persisted, NOT hydrated in `getServerState` beyond the `false` default).
Dismissed ⇒ the component forces `pinned = mode === 'fixed' && !videoDismissed`, so the reader
returns to flow at its original slot and never re-pins on scroll; the flag survives SPA
navigation (provider stays mounted) and resets on full reload / F5 (new document ⇒ new store
from the factory). No geometry changes on dismiss (placeholder == media height), so no jump and
no oscillation.

## Container & rails discipline

ONE `.container` layer per content column. Pages already wrapped in `PageShell`'s `Container`
must NOT add a second `.container` on inner blocks (Hero grid, Feature strip, …): double
max-width + double padding crushes the center column and is a top cause of cramped layouts AND
of mobile horizontal overflow. The center column width is governed by the side rails; keep them
symmetric and THIN (160px wide). Never 300+300 (that steals 600px from the content and squeezes
the feature strip). Three SEO resources are listed full-width in a single column (no auto-fill
grid that leaves an orphan gap); horizontal leaderboards are centered (`margin-inline:auto`).

## SEO block empty state

`SeoResources` follows the site's data: `HERO_VIDEO_ID` empty => no player block at all (no black
frame, no poster request to `i.ytimg.com`); `SEO_RESOURCES` empty => no cards grid (nor its ad
slots); both empty => the `#seo` section is not rendered. The detach-on-scroll hooks live in the
`SeoVideo` sub-component, mounted only when there is a video (hooks stay unconditional).

## Site chrome switches

`constants/site.ts`: `HEADER_NAV_ENABLED` (false = no header nav and no burger; the footer and the
HTML sitemap page still list every page), `GITHUB_LINK_ENABLED` (header and footer GitHub links),
`BRAND_ACCENT_FROM` (the brand word is `SITE_NAME[0..n)` plain + the rest in `<b>`, header AND
footer). Optional messages: `nav.tagline` (+ `nav.taglineSub`) render a two-line tagline after
the brand (`.brand-tagline`, hidden below 760px); `footer.poweredBy` (rich tags `<next>`,
`<netlify>`) adds a credits line in the footer meta column. Absent keys render nothing (`t.has`).

Header links: `HEADER_SECTIONS` (anchors `/#<id>` to the home sections, labels `nav.<key>`) come
first, then the pages of `HEADER_NAV` (here none: every page is `header: false` and lives in the
footer and the HTML sitemap). On the home, `hooks/use-active-section.ts` marks the section in view
(`is-active` + `aria-current="location"`), an external store over scroll, resize and hash changes.
Each anchored section sets `scroll-margin-top` to clear the sticky header; `html` scrolls smoothly
unless the reader prefers reduced motion.

## Mobile guards

`html, body { overflow-x: clip }` (clip, NOT hidden: hidden creates a scroll container that
breaks the sticky header and the fixed video). Below 900px the rails are `display:none` and the
header nav becomes an absolutely-positioned dropdown; the video stays `fixed` but is dismissable
(see _Detach-on-scroll_ above) and toasts move to top-center (see _Toasts_ in
`docs/ui-material.md`), so the bottom is free. Header row must not overflow on narrow screens:
below 900px reduce gaps; below 600px hide the header `LimitBadge` and compact the language
switcher (hide the redundant current-locale text via `font-size:0` on `.lang__btn`, restored on
`.lang__flag`/`.lang__caret`); below 480px hide the brand WORD (`.brand > span { display:none }`)
keeping the `Logo`, because the `<Link class="brand">` carries `aria-label={SITE_NAME}` so the
accessible name survives (no a11y regression). This guarantees the theme toggle is never cut off
by `overflow-x: clip`. Clamp the hero title font-size on small screens so the longest rotating
word (nowrap) cannot overflow horizontally. The mobile nav panel is scrollable when taller than
the viewport (`max-height: calc(100dvh - 64px)` with a `vh` fallback, `overflow-y:auto`).

## Ads, bots, and the dev-only reset

Ad slots render placeholders in development and are hidden in production until real tags and
consent exist (`components/ui/AdSlot.tsx`, `ADS_ENABLED`). The cookie banner itself renders
ONLY when a tracker needing consent is configured (`CONSENT_REQUIRED` = GTM id set OR ads
enabled OR comments active, pure `lib/flags.ts`): no banner theatre on a tracker-free site (CNIL).
It lists exactly the configured purposes (`cookie.purposes.{analytics,ads,comments}`); "Accept"
grants them all, "Refuse" none (Disqus comments: docs/articles.md → Comments). When it exists,
the footer "Manage cookies" button re-opens it (`reopenConsent`, in-memory; the stored choice
stays in effect until a new one is made) and withdrawing a previous "yes" reloads the page,
because an injected GTM (or Disqus) cannot be unloaded. The decision to render is taken SOLELY
on the build-inlined `ADS_ENABLED` constant — NEVER on `typeof window !== 'undefined'` inside an
SSR'd component, because the server (window undefined) and client (window defined) would render
different trees and throw a hydration mismatch (the exact class of bug already killed in
`AdSlot` and the `ENVIRONMENT_FALLBACK` family). When `ADS_ENABLED` is true and real tags/consent
are not wired, the slot renders `null` deterministically on both sides; the rail keeps its fixed
grid width, so there is no CLS. The anti-bot icon from the mockup is NOT rendered. The limiter
reset button is gated by `process.env.NODE_ENV === 'development'` and inlined away in production
builds. Resetting must push an info toast from the click handler (user intent), not from an Effect.

## Social images (og:image, Twitter card)

Every page shares as a 1200x630 PNG card (title, description, site name + logo, host, and a
section badge on collection entries) in the page's language. `lib/seo.ts` adds `og:image`
(+ width, height, alt = the page title, type) and `twitter:card=summary_large_image` +
`twitter:image` through `pageMetadata` / `articleMetadata`: absolute URLs on `SITE_URL`.

- URL = `/og/<locale><logical path>.png` (`lib/og/model.ts`, pure, 100% branch): the LOGICAL route
  key (`/legal`, `/articles/<slug>`), never the localized path; the home is `index.png`. The `.png`
  dot keeps it out of the locale middleware (the matcher skips paths with a dot), so no rewrite or
  redirect ever touches an image.
- Route = `app/og/[locale]/[...path]/route.tsx`: `generateStaticParams` lists every image
  (`OG_PAGES` × served locales + every served translation of each enabled collection entry) and
  `dynamicParams = false`, so ALL images are PRERENDERED at build (`●` in the build output) and any
  other path answers 404. Nothing is drawn at request time; a new page or entry needs a rebuild,
  like the page itself. `next start` serves them from the build cache (`x-nextjs-cache: HIT`); on
  Netlify the adapter serves the prerendered responses from its cache and the CDN, purged on deploy.
- Which page has its OWN image: `OG_PAGES` (`constants/site.ts`) = the app's pages (home
  `meta.home`, sitemap, legal, privacy, cookies; a new page adds `"/about": "pages.about"`: logical
  href → messages namespace with `title` and `description`, else `intro`), then the listing of
  every enabled collection. Entries are automatic (front matter title/description, collection
  title as the section badge). A page outside `OG_PAGES` shares the home image (alt = site name).
  The texts are read from the SAME messages as the page metadata, so the card never drifts;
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
- Tracing: loaders read files with a LITERAL `path.join(process.cwd(), …)`, so the tracer lists
  them in `.next/server/app/og/[locale]/[...path]/route.js.nft.json` (only needed if an image is
  ever rendered on demand). Covered by `tests/e2e/og-images.spec.ts` (tags, 200, `image/png`,
  1200x630 from the PNG header) and `tests/unit/og-*.test.ts`.

## Tabs, Terminal & scripted sequences (generic, no MUI)

`components/ui/Tabs.tsx`: a tab WITH `href` is a real link inside a `<nav>` (`aria-current=page`)
so the URL stays the source of truth (direct URL, reload, back/forward); a tab WITHOUT `href`
is a `<button aria-pressed>` switching a panel via `onSelect`. Do not turn page navigation into
`role="tablist"`. The active tab is scrolled into view by a DOM-only effect (no state)
that sets the STRIP's own `scrollLeft`: never `scrollIntoView`, which also scrolls the window
and made the home page jump to the showcase on load (guarded in `site-config.spec.ts`).

## Empty state / 404

`app/[locale]/not-found.tsx` shows `EmptyUniverse` (`components/ui`, decorative SVG,
`aria-hidden`, theme tokens, CSS float/twinkle disabled under `prefers-reduced-motion`), the
404 code, a `notFound.text` line and a "back to home" button. Reuse `EmptyUniverse` for any
"nothing here" state rather than drawing a new illustration.
`components/ui/Terminal.tsx`: plain-text lines (never innerHTML) in a `role="log"` live region;
`live={false}` (static content: a sample, a listing) renders a named `role="region"` with no
`aria-live`, so nothing is announced.
`hooks/use-scripted-sequence.ts` reveals lines on an interval (setState in the interval
callback only) and shows everything at once under `prefers-reduced-motion`. A scripted demo is
a SIMULATION: it must not call `/api/*` nor show AI quota/error states (see the
`TerminalShowcase` demo and `tests/e2e/site-config.spec.ts`).

## Accessibility

Target: WCAG 2.1 AA on everything axe-core can check. What the base guarantees:

- Skip link: the FIRST focusable element of every localized page (`app/[locale]/layout.tsx`,
  `common.skipToContent`), off-screen until focused (`.skip-link`, `styles/a11y.css`), pointing at
  `<main id="main" tabIndex={-1}>` so focus really moves into the content (no ring on `<main>`). The
  root 404 (`app/not-found.tsx`) has none: it has no chrome before its `<main>` and no messages.
- Landmarks: `banner`, `main`, `contentinfo`, and NAMED navigations (`nav.mainLabel`,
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
`wcag21aa`) on home, articles list, an article, legal, privacy, cookies, sitemap and 404, in BOTH
themes and in `fr` + `en`, and checks the keyboard path (skip link first, Enter focuses `<main>`,
Escape on the language switcher). No rule is disabled; the only exclusions are third-party iframes
(YouTube, Disqus), by selector. A new page type adds a line to its page list. A violation on a
brand colour is a DESIGN decision (`PALETTE` / `styles/tokens.css`): report it, do not silently
shift the palette. Example: the accents fail as TEXT (`--accent-1` ~4.2:1 on the surfaces, `--accent-2`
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
