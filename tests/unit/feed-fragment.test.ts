// What FeedPager reads from a fetched listing page (lib/feed-fragment.ts), on parsed documents.
import { navigateTo, readFeedFragment } from "@/lib/feed-fragment";
import { describe, expect, it } from "vitest";

const parse = (html: string) => new DOMParser().parseFromString(html, "text/html");

// The markup a listing page carries (ArticleFeed with feedItems + the FeedPager nav).
const listingPage = ({ next = '<a href="/fr/articles/page/3" data-feed-next="">more</a>', page = "2" } = {}) => `
    <div class="article-feed" data-feed-items=""><article>A</article><article>B</article></div>
    <nav data-feed-page="${page}" data-feed-announce="2 éléments ajoutés, page 2 sur 3.">
        <p data-feed-status="">Page 2 sur 3</p>${next}
    </nav>`;

describe("readFeedFragment", () => {
    it("reads the cards, the page, the localized texts and the next link", () => {
        expect(readFeedFragment(parse(listingPage()))).toEqual({
            html: "<article>A</article><article>B</article>",
            page: 2,
            status: "Page 2 sur 3",
            announce: "2 éléments ajoutés, page 2 sur 3.",
            next: "/fr/articles/page/3",
        });
    });

    it("the last page has no next link", () => {
        expect(readFeedFragment(parse(listingPage({ next: "" })))?.next).toBeNull();
    });

    it("missing texts read as empty", () => {
        const doc = parse('<div data-feed-items=""></div><nav data-feed-page="3"></nav>');
        expect(readFeedFragment(doc)).toEqual({ html: "", page: 3, status: "", announce: "", next: null });
    });

    it("not a listing page (e.g. the 404 page): null", () => {
        expect(readFeedFragment(parse("<h1>404</h1>"))).toBeNull();
        expect(readFeedFragment(parse('<div data-feed-items=""></div>'))).toBeNull();
        expect(readFeedFragment(parse(listingPage({ page: "x" })))).toBeNull();
        expect(readFeedFragment(parse(listingPage({ page: "0" })))).toBeNull();
    });
});

describe("navigateTo", () => {
    it("navigates the window (a hash here: jsdom implements no other navigation)", () => {
        navigateTo("#page-2");
        expect(window.location.hash).toBe("#page-2");
    });
});
