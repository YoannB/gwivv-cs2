// Pure module (no next-intl, no process.env, no fs): pagination of a collection listing
// (docs/articles.md → Pagination). Page 1 is the listing itself; page N >= 2 lives at the
// collection's `pageHref` ("/articles/page/[n]"). Edge-safe: middleware.ts imports it.

/** Default number of entries per listing page (COLLECTION_DEFAULTS.pageSize overrides it). */
export const DEFAULT_PAGE_SIZE = 10;

/** Name of the page-number param of every paginated route ("/<listing>/page/[n]"). */
export const PAGE_PARAM = "n";

// Canonical page number: digits, no leading zero ("02", "0", "-1", "abc" are not pages).
const PAGE_NUMBER = /^[1-9][0-9]*$/;

/** Throws when `value` is set and is not an integer >= 1 (fail-fast at build). */
export function validatePageSize(value: unknown, where: string): void {
    if (value === undefined) return;
    if (typeof value !== "number" || !Number.isInteger(value) || value < 1) {
        throw new Error(`Invalid ${where}: pageSize must be an integer >= 1 (got ${String(value)}).`);
    }
}

/**
 * `COLLECTION_PAGE_SIZE` (tests only, server env): empty/absent => undefined, else an integer >= 1
 * replacing the page size of every collection. Anything else throws.
 */
export function parsePageSizeOverride(raw: string | undefined): number | undefined {
    if (!raw) return undefined;
    if (!PAGE_NUMBER.test(raw)) throw new Error(`Invalid COLLECTION_PAGE_SIZE "${raw}": expected an integer >= 1.`);
    return Number(raw);
}

/** The page number of a `[n]` param, or null when it is not a canonical page >= 2. */
export function parsePageParam(raw: string): number | null {
    if (!PAGE_NUMBER.test(raw)) return null;
    const page = Number(raw);
    return page >= 2 && Number.isSafeInteger(page) ? page : null;
}

/** Number of pages of `total` entries (an empty collection still has its page 1). */
export function pageCount(total: number, size: number): number {
    return Math.max(1, Math.ceil(total / size));
}

export interface ListingPage<T> {
    items: T[];
    page: number;
    total: number;
    /** Previous (newer) page number, null on page 1. */
    prev: number | null;
    /** Next (older) page number, null on the last page. */
    next: number | null;
}

/** Page `page` of `items` (newest first), or null when it is out of range. */
export function paginate<T>(items: readonly T[], page: number, size: number): ListingPage<T> | null {
    const total = pageCount(items.length, size);
    if (page < 1 || page > total) return null;
    return {
        items: items.slice((page - 1) * size, page * size),
        page,
        total,
        prev: page > 1 ? page - 1 : null,
        next: page < total ? page + 1 : null,
    };
}

/**
 * Where a "/page/1" URL goes (308, middleware.ts): the same path without its last two segments,
 * when the second to last one is a localized page segment. null for any other path.
 */
export function firstPageRedirect(pathname: string, pageSegments: ReadonlySet<string>): string | null {
    const match = /^(.*)\/([^/]+)\/1\/?$/.exec(pathname);
    if (!match || !pageSegments.has(match[2])) return null;
    return match[1] || "/";
}

/** Localized page segments ("page", "pagina", "seite"…) of every `…/<segment>/[n]` pathname. */
export function pageSegments(pathnames: Readonly<Record<string, unknown>>): Set<string> {
    const segments = new Set<string>();
    const suffix = `/[${PAGE_PARAM}]`;
    for (const [key, value] of Object.entries(pathnames)) {
        if (!key.endsWith(suffix)) continue;
        const paths = typeof value === "string" ? [value] : Object.values(value as Record<string, string>);
        for (const path of paths) {
            const parts = path.split("/");
            segments.add(parts[parts.length - 2]);
        }
    }
    return segments;
}
