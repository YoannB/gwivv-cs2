// Cover of an entry page (docs/articles.md → Cover image): unchanged without the optional fields,
// a link to the full image with `imageFull`, no frame with `imageFrame: false`. In-memory entry
// handed to the real page factory (the content source is mocked), like the archive test.
import type { Article, ArticleEntry } from "@/lib/articles/parse";
import type { CoverZoomProps } from "@/components/content/CoverZoom";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const source = vi.hoisted(() => ({ entry: undefined as ArticleEntry | undefined }));

vi.mock("server-only", () => ({}));
// next-intl's navigation factory imports "next/navigation", which does not resolve under Vitest.
vi.mock("@/i18n/routing", () => ({
    Link: ({ children }: { children: ReactNode }) => children,
    usePathname: () => "/",
    useRouter: () => ({ replace: () => undefined }),
    getPathname: () => "/",
    routing: { locales: ["fr"], defaultLocale: "fr" },
}));
vi.mock("next/navigation", () => ({
    notFound: () => {
        throw new Error("notFound");
    },
}));
// Messages are returned as "<namespace>.<key>" so the assertions name what is rendered.
vi.mock("next-intl/server", () => ({
    getTranslations:
        async ({ namespace }: { namespace: string }) =>
        (key: string) =>
            `${namespace}.${key}`,
    getFormatter: async () => ({ dateTime: () => "12 mars 2015" }),
}));
vi.mock("@/lib/articles/source", () => ({
    getEntry: () => source.entry,
    getEntries: () => [],
    collectionToday: async () => "2026-11-18",
}));
// No comments, whatever the build env says (CI sets a Disqus shortname): not under test.
vi.mock("@/constants/site", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/constants/site")>()),
    COMMENTS: null,
}));
// The interactive part is covered by tests/unit/cover-zoom.test.tsx: here, what the page passes to it.
vi.mock("@/components/content/CoverZoom", () => ({
    CoverZoom: ({ href, alt, labels, children }: CoverZoomProps) => (
        <a href={href} data-alt={alt} data-labels={Object.values(labels).join()}>
            {children}
        </a>
    ),
}));
// The page frame (MUI breadcrumb and card) is not under test.
vi.mock("@/components/content/StaticPage", () => ({
    StaticPage: ({ title, body }: { title: string; body: ReactNode }) => (
        <main>
            <h1>{title}</h1>
            {body}
        </main>
    ),
}));

const { collectionEntry } = await import("@/components/content/CollectionPages");

async function renderCover(fields: Partial<Article>) {
    const article: Article = {
        id: "demo",
        locale: "fr",
        slug: "demo",
        title: "Titre",
        description: "Résumé.",
        date: "2026-11-10",
        body: "Corps.",
        ...fields,
    };
    source.entry = { id: "demo", translations: { fr: article } };
    const { Page } = collectionEntry("articles");
    const html = renderToStaticMarkup(await Page({ params: Promise.resolve({ locale: "fr", slug: "demo" }) }));
    const doc = new DOMParser().parseFromString(html, "text/html");
    return { img: doc.querySelector("article img"), link: doc.querySelector("article a") };
}

const image = "/articles/demo/cover.png";

describe("the cover of an entry page", () => {
    it("no image: no cover", async () => {
        expect(await renderCover({})).toEqual({ img: null, link: null });
    });

    it("image alone (or imageFrame: true): the plain framed cover, no link", async () => {
        for (const fields of [{ image }, { image, imageFrame: true }]) {
            const { img, link } = await renderCover(fields);
            expect(img?.outerHTML).toBe(`<img src="${image}" alt="" class="article__cover">`);
            expect(link).toBeNull();
        }
    });

    it("imageFrame: false drops the frame", async () => {
        const { img } = await renderCover({ image, imageFrame: false });
        expect(img?.className).toBe("article__cover article__cover--bare");
    });

    it("imageFull: the cover sits in a link to it, with translated labels", async () => {
        const { img, link } = await renderCover({ image, imageFull: "/articles/demo/full.png", imageFrame: false });
        expect(link?.getAttribute("href")).toBe("/articles/demo/full.png");
        expect(link?.getAttribute("data-alt")).toBe("Titre");
        expect(link?.getAttribute("data-labels")).toBe(
            "entryCover.open,entryCover.dialog,entryCover.zoomIn,entryCover.zoomOut",
        );
        expect(link?.contains(img)).toBe(true);
        expect(img?.className).toContain("article__cover--bare");
    });
});
