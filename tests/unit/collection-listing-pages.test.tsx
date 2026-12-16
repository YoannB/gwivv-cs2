// Listing pagination through the real page factories (docs/articles.md → Pagination): page 1 is the
// listing route, page N >= 2 the page route, out-of-range / non-canonical numbers hit notFound(),
// and a collection that fits in one page (or declares no pageHref) renders exactly as before. The
// content source is mocked with in-memory entries: nothing is added to the site.
import type { ListedArticle } from "@/lib/articles/parse";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const source = vi.hoisted(() => ({ count: 0 }));
const env = vi.hoisted(() => ({ collectionPageSize: undefined as number | undefined }));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/env-server", () => ({ SERVER_ENV: env }));
// Paths as next-intl builds them for a non-default locale ("/fr/..."), params filled in.
vi.mock("@/i18n/routing", () => ({
    Link: ({ children }: { children: ReactNode }) => children,
    usePathname: () => "/",
    useRouter: () => ({ replace: () => undefined }),
    getPathname: ({ locale, href }: { locale: string; href: string | { pathname: string; params: object } }) => {
        const path =
            typeof href === "string"
                ? href
                : Object.entries(href.params).reduce((p, [k, v]) => p.replace(`[${k}]`, String(v)), href.pathname);
        return `/${locale}${path === "/" ? "" : path}`;
    },
    routing: { locales: ["fr", "en"], defaultLocale: "en" },
}));
vi.mock("next/navigation", () => ({
    notFound: () => {
        throw new Error("notFound");
    },
}));
// Messages are "<namespace>.<key>" (+ their values) so the assertions name what is rendered.
vi.mock("next-intl/server", () => ({
    getTranslations:
        async ({ namespace }: { namespace: string }) =>
        (key: string, values?: Record<string, unknown>) =>
            `${namespace}.${key}${values ? JSON.stringify(values) : ""}`,
    getFormatter: async () => ({ dateTime: () => "1 janvier 2026" }),
}));
vi.mock("@/lib/articles/source", () => ({
    getEntries: (): ListedArticle[] =>
        Array.from({ length: source.count }, (_, i) => ({
            isFallback: false,
            article: {
                id: `e${i + 1}`,
                locale: "fr",
                slug: `entree-${i + 1}`,
                title: `Entrée ${i + 1}`,
                description: "D",
                date: "2026-01-01",
                body: "B",
            },
        })),
    getEntry: () => undefined,
    collectionToday: async () => "2026-11-18",
}));
// Two extra collections on top of the real articles one: "plain" (no page route: never paginated)
// and "small" (its own pageSize: 4).
vi.mock("@/constants/site", async (importOriginal) => {
    const site = await importOriginal<typeof import("@/constants/site")>();
    const extra = {
        plain: { ...site.ARTICLES_COLLECTION, id: "plain", pageHref: undefined },
        small: { ...site.ARTICLES_COLLECTION, id: "small", pageSize: 4 },
        off: { ...site.ARTICLES_COLLECTION, id: "off", enabled: false },
    } as Record<string, unknown>;
    return { ...site, getCollection: (id: string) => extra[id] ?? site.getCollection(id) };
});
// ArticleFeed is an async Server Component (not renderable by renderToStaticMarkup inside a tree):
// replaced by its titles; the real one is checked below (its data-feed-items marker).
vi.mock("@/components/content/ArticleFeed", async (importOriginal) => ({
    RealArticleFeed: (await importOriginal<typeof import("@/components/content/ArticleFeed")>()).ArticleFeed,
    ArticleFeed: ({ items, feedItems }: { items: ListedArticle[]; feedItems?: boolean }) => (
        <div className="article-feed" data-feed-items={feedItems ? "" : undefined}>
            {items.map(({ article }) => (
                <h2 key={article.id} className="article-teaser__title">
                    {article.title}
                </h2>
            ))}
        </div>
    ),
}));
// The page frame (MUI breadcrumb and card) is not under test: title, crumbs and body only.
vi.mock("@/components/content/StaticPage", () => ({
    StaticPage: ({
        title,
        crumbs,
        body,
    }: {
        title: string;
        crumbs: { label: string; href?: string }[];
        body: ReactNode;
    }) => (
        <main>
            <h1>{title}</h1>
            <ol>
                {crumbs.map((c) => (
                    <li key={c.label} data-href={c.href}>
                        {c.label}
                    </li>
                ))}
            </ol>
            {body}
        </main>
    ),
}));

const { collectionListing, collectionListingPage } = await import("@/components/content/CollectionPages");
const { RealArticleFeed } = (await import("@/components/content/ArticleFeed")) as unknown as {
    RealArticleFeed: typeof import("@/components/content/ArticleFeed").ArticleFeed;
};

const params = (n?: string) => Promise.resolve(n === undefined ? { locale: "fr" } : { locale: "fr", n });

async function page1(id = "articles") {
    const html = renderToStaticMarkup(await collectionListing(id).Page({ params: params() }));
    return new DOMParser().parseFromString(html, "text/html");
}
async function pageN(n: string, id = "articles") {
    const html = renderToStaticMarkup(
        await collectionListingPage(id).Page({ params: params(n) as Promise<{ locale: string; n: string }> }),
    );
    return new DOMParser().parseFromString(html, "text/html");
}
const titles = (doc: Document) => [...doc.querySelectorAll(".article-teaser__title")].map((t) => t.textContent);

beforeEach(() => {
    source.count = 0;
    env.collectionPageSize = undefined;
});

describe("paginated listing (25 entries, default page size 10)", () => {
    beforeEach(() => {
        source.count = 25;
    });

    it("page 1: the 10 newest, a link to page 2, no newer link", async () => {
        const doc = await page1();
        expect(titles(doc)).toHaveLength(10);
        expect(titles(doc)[0]).toBe("Entrée 1");
        expect(doc.querySelector("h1")?.textContent).toBe("pages.articles.title");
        expect(doc.querySelector("[data-feed-items]")).not.toBeNull();
        expect(doc.querySelector('a[rel="prev"]')).toBeNull();
        expect(doc.querySelector('a[rel="next"]')?.getAttribute("href")).toBe("/fr/articles/page/2");
        expect(doc.querySelector("[data-feed-status]")?.textContent).toBe('pagination.status{"page":1,"total":3}');
        expect(doc.querySelectorAll("li")).toHaveLength(2);
    });

    it("page 2: entries 11-20, newer = page 1, older = page 3, its own title and crumb", async () => {
        const doc = await pageN("2");
        expect(titles(doc)).toEqual(Array.from({ length: 10 }, (_, i) => `Entrée ${i + 11}`));
        expect(doc.querySelector("h1")?.textContent).toBe(
            'pagination.pageTitle{"title":"pages.articles.title","page":2}',
        );
        expect(doc.querySelector('a[rel="prev"]')?.getAttribute("href")).toBe("/fr/articles");
        expect(doc.querySelector('a[rel="next"]')?.getAttribute("href")).toBe("/fr/articles/page/3");
        const crumbs = [...doc.querySelectorAll("li")];
        expect(crumbs[1].getAttribute("data-href")).toBe("/fr/articles");
        expect(crumbs[2].textContent).toBe('pagination.status{"page":2,"total":3}');
        expect(doc.querySelector("nav")?.getAttribute("data-feed-announce")).toBe(
            'pagination.added{"count":10,"page":2,"total":3}',
        );
    });

    it("last page: the remainder, no older link, the end announced", async () => {
        const doc = await pageN("3");
        expect(titles(doc)).toHaveLength(5);
        expect(doc.querySelector('a[rel="next"]')).toBeNull();
        expect(doc.querySelector("nav")?.getAttribute("data-feed-announce")).toBe(
            'pagination.added{"count":5,"page":3,"total":3} pagination.end',
        );
    });

    it.each(["4", "1", "0", "02", "abc"])('page "%s" is notFound()', async (n) => {
        await expect(pageN(n)).rejects.toThrow("notFound");
    });

    it("a collection's own pageSize wins over the default", async () => {
        expect(titles(await page1("small"))).toHaveLength(4);
        expect(titles(await pageN("7", "small"))).toEqual(["Entrée 25"]);
    });

    it("COLLECTION_PAGE_SIZE (tests only) wins over every page size", async () => {
        env.collectionPageSize = 20;
        expect(titles(await page1())).toHaveLength(20);
        expect(titles(await pageN("2"))).toHaveLength(5);
        await expect(pageN("3")).rejects.toThrow("notFound");
    });

    it("a collection without pageHref is never paginated: every entry on page 1, no pager", async () => {
        const doc = await page1("plain");
        expect(titles(doc)).toHaveLength(25);
        expect(doc.querySelector(".feed-pager")).toBeNull();
        await expect(pageN("2", "plain")).rejects.toThrow("notFound");
    });
});

describe("a disabled collection", () => {
    it("answers notFound() on every listing page and its metadata", async () => {
        source.count = 25;
        await expect(page1("off")).rejects.toThrow("notFound");
        await expect(pageN("2", "off")).rejects.toThrow("notFound");
        await expect(collectionListing("off").generateMetadata({ params: params() })).rejects.toThrow("notFound");
        await expect(
            collectionListingPage("off").generateMetadata({
                params: params("2") as Promise<{ locale: string; n: string }>,
            }),
        ).rejects.toThrow("notFound");
    });
});

describe("a listing that fits in one page renders as before", () => {
    it("10 entries: no pager, no page 2", async () => {
        source.count = 10;
        const doc = await page1();
        expect(titles(doc)).toHaveLength(10);
        expect(doc.querySelector(".feed-pager")).toBeNull();
        expect(doc.querySelector('[role="status"]')).toBeNull();
        await expect(pageN("2")).rejects.toThrow("notFound");
    });

    it("no entry: the empty message", async () => {
        const doc = await page1();
        expect(doc.querySelector("main p")?.textContent).toBe("pages.articles.empty");
        await expect(pageN("2")).rejects.toThrow("notFound");
    });
});

describe("metadata", () => {
    beforeEach(() => {
        source.count = 25;
    });

    it("page 1: the listing's own metadata", async () => {
        const meta = await collectionListing("articles").generateMetadata({ params: params() });
        expect(meta.title).toBe("pages.articles.title");
        expect(meta.alternates?.canonical).toMatch(/\/fr\/articles$/);
    });

    it("page 2: its own title, description, canonical and alternates", async () => {
        const meta = await collectionListingPage("articles").generateMetadata({
            params: params("2") as Promise<{ locale: string; n: string }>,
        });
        expect(meta.title).toBe('pagination.pageTitle{"title":"pages.articles.title","page":2}');
        expect(meta.description).toBe('pagination.pageDescription{"intro":"pages.articles.intro","page":2,"total":3}');
        expect(meta.alternates?.canonical).toMatch(/\/fr\/articles\/page\/2$/);
        expect(meta.alternates?.languages).toMatchObject({ en: expect.stringMatching(/\/en\/articles\/page\/2$/) });
    });

    it.each(["4", "1", "x"])('page "%s": notFound()', async (n) => {
        await expect(
            collectionListingPage("articles").generateMetadata({
                params: params(n) as Promise<{ locale: string; n: string }>,
            }),
        ).rejects.toThrow("notFound");
    });

    it("a collection without pageHref has no page 2 metadata", async () => {
        await expect(
            collectionListingPage("plain").generateMetadata({
                params: params("2") as Promise<{ locale: string; n: string }>,
            }),
        ).rejects.toThrow("notFound");
    });
});

describe("ArticleFeed marker", () => {
    it("only a paginated listing's feed carries data-feed-items (FeedPager reads the next page's cards there)", async () => {
        source.count = 1;
        const { getEntries } = await import("@/lib/articles/source");
        const items = getEntries("articles", "fr");
        const marked = renderToStaticMarkup(await RealArticleFeed({ items, locale: "fr", feedItems: true }));
        const plain = renderToStaticMarkup(await RealArticleFeed({ items, locale: "fr" }));
        expect(marked).toContain('<div class="article-feed" data-feed-items="">');
        expect(plain).toContain('<div class="article-feed">');
    });
});
