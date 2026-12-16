// FeedPager (docs/articles.md → Pagination): real links server-side; with JS a plain click appends
// the next page's cards (its own HTML, fetch mocked here), replaces the URL, focuses the first new
// card and announces it; anything else falls back to a normal navigation. Real React root in jsdom.
import { FeedPager, type FeedPagerProps } from "@/components/content/FeedPager";
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const nav = vi.hoisted(() => ({ navigateTo: vi.fn() }));
vi.mock("@/lib/feed-fragment", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/lib/feed-fragment")>()),
    navigateTo: nav.navigateTo,
}));
// next-intl navigation is not resolvable under Vitest: stubbed in case a card part reaches it.
vi.mock("@/i18n/routing", () => ({
    Link: ({ children }: { children: ReactNode }) => children,
    usePathname: () => "/",
    useRouter: () => ({ replace: () => undefined }),
    getPathname: () => "/",
    routing: { locales: ["fr"], defaultLocale: "fr" },
}));

const labels = (status: string, announce: string): FeedPagerProps["labels"] => ({
    nav: "Pagination",
    newer: "Plus récents",
    more: "Charger la suite",
    loading: "Chargement...",
    status,
    announce,
});

const PAGE_1: FeedPagerProps = {
    page: 1,
    newerHref: null,
    olderHref: "/fr/articles/page/2",
    labels: labels("Page 1 sur 3", "1 élément ajouté, page 1 sur 3."),
};

// A listing page as the server renders it: its cards + its own pager (the real component).
function listingHtml(page: number, total: number, cards: string, head = "") {
    const pager = renderToStaticMarkup(
        <FeedPager
            page={page}
            newerHref={`/fr/articles/page/${page - 1}`}
            olderHref={page < total ? `/fr/articles/page/${page + 1}` : null}
            labels={labels(
                `Page ${page} sur ${total}`,
                `1 élément ajouté, page ${page} sur ${total}.${page === total ? " Fin de la liste." : ""}`,
            )}
        />,
    );
    return `<!doctype html><html><head>${head}</head><body><main><div class="article-feed" data-feed-items="">${cards}</div>${pager}</main></body></html>`;
}

const card = (title: string, slug: string) =>
    `<article class="article-teaser"><a href="/fr/articles/${slug}" tabindex="-1" aria-hidden="true"></a><h2><a href="/fr/articles/${slug}">${title}</a></h2></article>`;

const respond = (html: string, ok = true) => Promise.resolve({ ok, text: () => Promise.resolve(html) } as Response);

let root: Root | null = null;
let container: HTMLDivElement;
const fetchMock = vi.fn();

function render(props: FeedPagerProps) {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => root!.render(<FeedPager {...props} />));
}

const more = () => container.querySelector<HTMLAnchorElement>("a[data-feed-next]");
const status = () => container.querySelector('[role="status"]')?.textContent;
const chunks = () => container.querySelectorAll(".feed-pager__chunk");

async function click(el: Element, init: MouseEventInit = {}) {
    let prevented = false;
    // After React (bubbling to window): record, then stop jsdom's unimplemented navigation.
    const guard = (e: Event) => {
        prevented = e.defaultPrevented;
        e.preventDefault();
    };
    window.addEventListener("click", guard);
    await act(async () => {
        el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0, ...init }));
    });
    window.removeEventListener("click", guard);
    return prevented;
}

beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    window.history.replaceState(null, "", "/fr/articles");
});

afterEach(() => {
    act(() => root?.unmount());
    root = null;
    container?.remove();
    fetchMock.mockReset();
    nav.navigateTo.mockReset();
    vi.unstubAllGlobals();
});

describe("FeedPager — server markup (no JS)", () => {
    it("renders real links: rel=prev / rel=next, the page status, an empty live region", () => {
        const html = renderToStaticMarkup(
            <FeedPager
                page={2}
                newerHref="/fr/articles"
                olderHref="/fr/articles/page/3"
                labels={labels("Page 2 sur 3", "x")}
            />,
        );
        const doc = new DOMParser().parseFromString(html, "text/html");
        expect(doc.querySelector('nav[aria-label="Pagination"]')?.getAttribute("data-feed-page")).toBe("2");
        expect(doc.querySelector('a[rel="prev"]')?.getAttribute("href")).toBe("/fr/articles");
        expect(doc.querySelector('a[rel="next"]')?.getAttribute("href")).toBe("/fr/articles/page/3");
        expect(doc.querySelector('a[rel="next"]')?.textContent).toBe("Charger la suite");
        expect(doc.querySelector("[data-feed-status]")?.textContent).toBe("Page 2 sur 3");
        expect(doc.querySelector('[role="status"]')?.textContent).toBe("");
    });

    it("first page: no newer link; last page: no load more", () => {
        const first = renderToStaticMarkup(<FeedPager {...PAGE_1} />);
        expect(first).not.toContain('rel="prev"');
        const last = renderToStaticMarkup(<FeedPager {...PAGE_1} page={3} newerHref="/p/2" olderHref={null} />);
        expect(last).not.toContain('rel="next"');
    });
});

describe("FeedPager — load more", () => {
    it("appends the next page's cards, replaces the URL, focuses the first new card and announces it", async () => {
        fetchMock.mockReturnValueOnce(respond(listingHtml(2, 3, card("Deux", "deux"))));
        render(PAGE_1);
        const prevented = await click(more()!);

        expect(prevented).toBe(true);
        expect(fetchMock).toHaveBeenCalledWith("/fr/articles/page/2", { headers: { Accept: "text/html" } });
        expect(chunks()).toHaveLength(1);
        expect(chunks()[0].textContent).toBe("Deux");
        expect(window.location.pathname).toBe("/fr/articles/page/2");
        // The title link, not the decorative thumb link (tabindex=-1).
        expect(document.activeElement).toBe(chunks()[0].querySelector("h2 a"));
        expect(status()).toBe("1 élément ajouté, page 2 sur 3.");
        expect(container.querySelector("[data-feed-status]")?.textContent).toBe("Page 2 sur 3");
        expect(container.querySelector("nav")?.getAttribute("data-feed-page")).toBe("2");
        expect(more()?.getAttribute("href")).toBe("/fr/articles/page/3");

        // The last page: appended too, then no more link and the end is announced.
        fetchMock.mockReturnValueOnce(respond(listingHtml(3, 3, card("Trois", "trois"))));
        await click(more()!);
        expect(chunks()).toHaveLength(2);
        expect(window.location.pathname).toBe("/fr/articles/page/3");
        expect(document.activeElement).toBe(chunks()[1].querySelector("h2 a"));
        expect(status()).toBe("1 élément ajouté, page 3 sur 3. Fin de la liste.");
        expect(more()).toBeNull();
        expect(nav.navigateTo).not.toHaveBeenCalled();
    });

    it("busy while loading: loading label, aria-busy, a second click does not fetch again", async () => {
        let resolve: (r: Response) => void = () => undefined;
        fetchMock.mockReturnValueOnce(new Promise<Response>((r) => (resolve = r)));
        render(PAGE_1);
        await click(more()!);
        expect(more()?.textContent).toBe("Chargement...");
        expect(more()?.getAttribute("aria-busy")).toBe("true");
        expect(more()?.getAttribute("aria-disabled")).toBe("true");
        expect(await click(more()!)).toBe(true);
        expect(fetchMock).toHaveBeenCalledTimes(1);

        await act(async () => resolve(await respond(listingHtml(2, 3, card("Deux", "deux")))));
        expect(more()?.textContent).toBe("Charger la suite");
        expect(more()?.hasAttribute("aria-busy")).toBe(false);
    });

    it.each([
        ["ctrl", { ctrlKey: true }],
        ["meta", { metaKey: true }],
        ["shift", { shiftKey: true }],
        ["alt", { altKey: true }],
        ["middle button", { button: 1 }],
    ])("a %s click is left to the browser", async (_name, init) => {
        render(PAGE_1);
        expect(await click(more()!, init)).toBe(false);
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it.each([
        ["a network error", () => Promise.reject(new Error("offline"))],
        ["an HTTP error", () => respond("", false)],
        ["a page that is not a listing (the 404 page)", () => respond("<h1>404</h1>")],
    ])("%s falls back to a normal navigation", async (_name, reply) => {
        fetchMock.mockImplementationOnce(reply);
        render(PAGE_1);
        await click(more()!);
        expect(nav.navigateTo).toHaveBeenCalledWith("/fr/articles/page/2");
        expect(chunks()).toHaveLength(0);
        expect(window.location.pathname).toBe("/fr/articles");
        expect(more()?.textContent).toBe("Charger la suite");
    });
});

describe("FeedPager — a card with a status badge", () => {
    // The badge is plain global CSS (EntryBadges, .entry-badge): appended as is, it needs no style
    // from the fetched page (no MUI/Emotion class, nothing copied into <head>).
    it("appends the badge as plain markup, styled by the page's own CSS", async () => {
        const { EntryBadges } = await import("@/components/content/EntryBadges");
        const markup = renderToStaticMarkup(
            <article className="article-teaser">
                <h2>
                    <a href="#nouveau">Nouveau</a>
                </h2>
                <EntryBadges badges={[{ kind: "new", label: "Nouveau" }]} />
            </article>,
        );
        expect(markup).not.toMatch(/\b(css-|Mui)/);
        const styles = document.head.querySelectorAll("style").length;

        fetchMock.mockReturnValueOnce(respond(listingHtml(2, 3, markup)));
        render(PAGE_1);
        await click(more()!);

        expect(chunks()[0].querySelector(".entry-badge.entry-badge--new")?.textContent).toBe("Nouveau");
        expect(document.head.querySelectorAll("style")).toHaveLength(styles);
    });
});
