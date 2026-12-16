"use client";
import {
    FEED_ANNOUNCE_ATTR,
    FEED_NEXT_ATTR,
    FEED_PAGE_ATTR,
    FEED_STATUS_ATTR,
    navigateTo,
    readFeedFragment,
} from "@/lib/feed-fragment";
import { useRef, useState, type MouseEvent } from "react";

export interface FeedPagerProps {
    page: number;
    /** Newer page href (rel=prev), null on page 1. */
    newerHref: string | null;
    /** Older page href (rel=next), null on the last page. */
    olderHref: string | null;
    /** Already translated by the server. */
    labels: {
        nav: string;
        newer: string;
        more: string;
        loading: string;
        /** "Page N of T" of this page. */
        status: string;
        /** What a screen reader hears when this page is appended to the previous one. */
        announce: string;
    };
}

interface Chunk {
    href: string;
    html: string;
}

// A plain click (no modifier, main button): anything else is left to the browser (new tab…).
const isPlainClick = (e: MouseEvent) => e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;

// Focus target in an appended chunk: its first focusable link (the first card's title link; the
// decorative thumb link has tabindex=-1).
const FIRST_LINK = "a[href]:not([tabindex='-1'])";

// Pager of a paginated collection listing (docs/articles.md → Pagination). Server-rendered as real
// links (rel=prev / rel=next): without JS, "load more" navigates to the next page. With JS, a plain
// click fetches that page's HTML (the same response crawlers get: no API route), appends its cards
// below the current ones, moves the focus to the first new card, announces it (role=status) and
// replaces the URL with the loaded page (replaceState: Back leaves the listing instead of stepping
// through each batch, and a reload or a shared link lands on a real page). Any failure falls back
// to a normal navigation. No auto-load on scroll: the footer would become unreachable.
//
// The appended cards are server HTML rendered through dangerouslySetInnerHTML into nodes this
// component owns: no React-owned node is ever mutated. They are not hydrated: cards are plain
// links (a click is a full navigation). They carry no MUI part (plain global CSS only): their
// styles are already in every page, nothing has to be copied from the fetched one.
export function FeedPager({ page, newerHref, olderHref, labels }: FeedPagerProps) {
    const [chunks, setChunks] = useState<Chunk[]>([]);
    const [next, setNext] = useState(olderHref);
    const [status, setStatus] = useState(labels.status);
    const [current, setCurrent] = useState(page);
    const [announce, setAnnounce] = useState("");
    const [busy, setBusy] = useState(false);
    // href of the chunk whose first link takes the focus once committed (read by its ref callback).
    const focusChunk = useRef<string | null>(null);

    async function loadMore(e: MouseEvent<HTMLAnchorElement>) {
        if (!next || !isPlainClick(e)) return;
        e.preventDefault();
        if (busy) return;
        const href = next;
        setBusy(true);
        try {
            const res = await fetch(href, { headers: { Accept: "text/html" } });
            const doc = res.ok ? new DOMParser().parseFromString(await res.text(), "text/html") : null;
            const fragment = doc ? readFeedFragment(doc) : null;
            // Not a listing page (an error, the 404 page…): let the browser show it.
            if (!doc || !fragment) throw new Error("not a listing page");
            focusChunk.current = href;
            setChunks((list) => [...list, { href, html: fragment.html }]);
            setNext(fragment.next);
            setStatus(fragment.status);
            setCurrent(fragment.page);
            setAnnounce(fragment.announce);
            window.history.replaceState(null, "", href);
        } catch {
            navigateTo(href);
        } finally {
            setBusy(false);
        }
    }

    const focusFirstLink = (href: string) => (el: HTMLDivElement | null) => {
        if (!el || focusChunk.current !== href) return;
        focusChunk.current = null;
        el.querySelector<HTMLElement>(FIRST_LINK)?.focus();
    };

    return (
        <>
            {chunks.map((chunk) => (
                <div
                    key={chunk.href}
                    ref={focusFirstLink(chunk.href)}
                    className="article-feed feed-pager__chunk"
                    // Same-origin HTML rendered by this site's own server (escaped by React there).
                    dangerouslySetInnerHTML={{ __html: chunk.html }}
                />
            ))}
            <nav
                className="feed-pager"
                aria-label={labels.nav}
                {...{ [FEED_PAGE_ATTR]: current, [FEED_ANNOUNCE_ATTR]: labels.announce }}
            >
                {newerHref ? (
                    <a href={newerHref} rel="prev" className="feed-pager__link">
                        {labels.newer}
                    </a>
                ) : null}
                <p className="feed-pager__status muted" {...{ [FEED_STATUS_ATTR]: "" }}>
                    {status}
                </p>
                {next ? (
                    <a
                        href={next}
                        rel="next"
                        className="feed-pager__more"
                        onClick={loadMore}
                        aria-busy={busy || undefined}
                        aria-disabled={busy || undefined}
                        {...{ [FEED_NEXT_ATTR]: "" }}
                    >
                        {busy ? labels.loading : labels.more}
                    </a>
                ) : null}
            </nav>
            <p role="status" className="sr-only">
                {announce}
            </p>
        </>
    );
}
