// Pure feature switches derived from configuration (no process.env read here: constants/site.ts
// passes the inlined values, so every branch is unit-testable).

/**
 * The AI layer is on when the build saw an OpenRouter key (`flag === "true"`, computed by
 * next.config.ts) and the daily limit is positive. Anything else hides every AI surface.
 */
export function isAiEnabled(flag: string | undefined, dailyLimit: number): boolean {
    return flag === "true" && dailyLimit > 0;
}

/**
 * Ads are on only on a site designed for them (advertising layout) that also has an ad network
 * client id: a tracker that does not run is never declared (cookie banner, legal pages).
 */
export function isAdsEnabled(advertisingLayout: boolean, advertisingClientId: string | undefined): boolean {
    return advertisingLayout && (advertisingClientId ?? "").trim() !== "";
}

/**
 * A consent banner is needed only when a tracker that requires consent is configured: GTM, ads,
 * or a third-party comment service (Disqus places its own cookies).
 */
export function isConsentRequired(cfg: { gtmId: string; adsEnabled: boolean; commentsEnabled?: boolean }): boolean {
    return cfg.gtmId.trim() !== "" || cfg.adsEnabled || cfg.commentsEnabled === true;
}

/** Content width of a site without the advertising layout (docs/seo-layout.md → Container & rails). */
export const PAGE_WIDTHS = ["default", "wide"] as const;
export type PageWidth = (typeof PAGE_WIDTHS)[number];

/** Returns `value` as a PageWidth, or throws (fail-fast at build) when it is not one. */
export function validatePageWidth(value: unknown): PageWidth {
    if ((PAGE_WIDTHS as readonly unknown[]).includes(value)) return value as PageWidth;
    throw new Error(`Invalid PAGE_WIDTH: expected one of ${PAGE_WIDTHS.join(", ")} (got ${String(value)}).`);
}

// A CSS background-position made of keywords, percentages and lengths only (it reaches an inline
// style: no ";", quote or parenthesis).
const POSITION = /^[a-z0-9.%\s-]+$/i;

/** Returns `value` as a CSS background-position ("center bottom", "70% center"), or throws. */
export function validateBackgroundPosition(value: unknown, name: string): string {
    if (typeof value === "string" && value.trim() !== "" && POSITION.test(value)) return value;
    throw new Error(
        `Invalid ${name}: expected a CSS background-position such as "center bottom" (got ${String(value)}).`,
    );
}

// Site image paths reach CSS `url()` (inline custom properties): a root-relative public/ path to
// an image, with no quote, parenthesis, backslash or whitespace that could break out of `url()`.
const IMAGE_PATH = /^\/(?!\/)[^"'()\\\s]+\.(?:webp|avif|jpe?g|png|svg)$/i;

/** Returns `value` as a root-relative image path (`/backgrounds/x.webp`), or throws (fail-fast at build). */
export function validateImagePath(value: unknown, name: string): string {
    if (typeof value === "string" && IMAGE_PATH.test(value)) return value;
    throw new Error(
        `Invalid ${name}: expected a root-relative image path such as "/backgrounds/site.webp" (got ${String(value)}).`,
    );
}

/**
 * Fixed site background of the wide page mode (docs/seo-layout.md → Site background): one image
 * per screen shape, only the matching one is downloaded. `light` keeps it in the light theme
 * (default: dark theme only).
 */
export interface SiteBackground {
    /** Default variant (landscape, e.g. 16:10). */
    readonly default: string;
    /** Screens at least 16:9. */
    readonly wide?: string;
    /** Portrait screens (at most 3:4). */
    readonly portrait?: string;
    /** CSS background-position of the portrait variant (default "center"). */
    readonly portraitPosition?: string;
    /** Also shown in the light theme (default false: dark theme only). */
    readonly light?: boolean;
}

/**
 * Returns `value` as the site background (or null), or throws (fail-fast at build) on a bad path,
 * a bad position, or a background declared on a site whose PAGE_WIDTH is not "wide".
 */
export function validateSiteBackground(value: SiteBackground | null, pageWidth: PageWidth): SiteBackground | null {
    if (value === null) return null;
    if (pageWidth !== "wide") {
        throw new Error(`Invalid SITE_BACKGROUND: it needs PAGE_WIDTH "wide" (got "${pageWidth}").`);
    }
    validateImagePath(value.default, "SITE_BACKGROUND.default");
    if (value.wide !== undefined) validateImagePath(value.wide, "SITE_BACKGROUND.wide");
    if (value.portrait !== undefined) validateImagePath(value.portrait, "SITE_BACKGROUND.portrait");
    if (value.portraitPosition !== undefined) {
        validateBackgroundPosition(value.portraitPosition, "SITE_BACKGROUND.portraitPosition");
    }
    return value;
}

/** The site background shows only without the advertising layout, in the wide page mode, when one is declared. */
export function isSiteBackgroundOn(
    advertisingLayout: boolean,
    pageWidth: PageWidth,
    background: SiteBackground | null,
): background is SiteBackground {
    return !advertisingLayout && pageWidth === "wide" && background !== null;
}

/**
 * Google Search Console verification token (`GOOGLE_SITE_VERIFICATION`, the `content` value of
 * `<meta name="google-site-verification">`): trimmed, "" when missing or blank (no tag emitted).
 */
export function parseSiteVerification(value: string | undefined): string {
    return (value ?? "").trim();
}
