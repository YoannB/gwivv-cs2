// What the "load more" control of a paginated listing takes from the next page's own HTML
// (components/content/FeedPager.tsx, docs/articles.md → Pagination). Only DOM APIs (no React, no
// next-intl): unit-tested on parsed documents. Every text read here was translated by the server.

/** On the listing's card container (ArticleFeed): its children are the cards. */
export const FEED_ITEMS_ATTR = "data-feed-items";
/** On the pager <nav>: the page number it shows. */
export const FEED_PAGE_ATTR = "data-feed-page";
/** On the pager <nav>: what a screen reader hears once this page is appended (localized). */
export const FEED_ANNOUNCE_ATTR = "data-feed-announce";
/** On the "load more" link: href of the next (older) page. */
export const FEED_NEXT_ATTR = "data-feed-next";
/** On the pager's "Page N of T" text. */
export const FEED_STATUS_ATTR = "data-feed-status";

/** Plain navigation, FeedPager's fallback when the next page cannot be appended (stubbed in tests). */
export function navigateTo(href: string): void {
    window.location.assign(href);
}

export interface FeedFragment {
    /** The cards' HTML (server-rendered, same origin). */
    html: string;
    page: number;
    status: string;
    announce: string;
    /** Next page href, null on the last page. */
    next: string | null;
}

/** The cards and pager state of a fetched listing page, or null when it is not one (e.g. the 404 page). */
export function readFeedFragment(doc: Document): FeedFragment | null {
    const items = doc.querySelector(`[${FEED_ITEMS_ATTR}]`);
    const nav = doc.querySelector(`[${FEED_PAGE_ATTR}]`);
    if (!items || !nav) return null;
    const page = Number(nav.getAttribute(FEED_PAGE_ATTR));
    if (!Number.isInteger(page) || page < 1) return null;
    return {
        html: items.innerHTML,
        page,
        status: nav.querySelector(`[${FEED_STATUS_ATTR}]`)?.textContent ?? "",
        announce: nav.getAttribute(FEED_ANNOUNCE_ATTR) ?? "",
        next: nav.querySelector(`a[${FEED_NEXT_ATTR}]`)?.getAttribute("href") ?? null,
    };
}
