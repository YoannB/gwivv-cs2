import { expect, test } from "@playwright/test";
import { ARTICLES_ENABLED } from "../../constants/site";
import { hasEntries } from "./support/entries";
import { lp } from "./support/locale-path";
import { localized, pagePath } from "./support/pathnames";

// HTTP status a crawler gets (docs/seo-layout.md → Empty state / 404). A page under [locale] that
// calls notFound() answers a real 404: nothing streams before the page (no app/[locale]/loading.tsx,
// no Suspense above a page that can 404), so the status is still open when notFound() runs.
// `request` = no browser, no JS: the raw response, as a crawler sees it.

test.describe("HTTP status", () => {
    test("an unknown URL is a 404, in the default locale and under a prefix", async ({ request }) => {
        expect((await request.get(lp("en", "/no-such-page-xyz"))).status()).toBe(404);
        expect((await request.get(lp("fr", "/no-such-page-xyz"))).status()).toBe(404);
    });

    test("an unknown locale /xx is a 404", async ({ request }) => {
        expect((await request.get("/xx")).status()).toBe(404);
    });

    test("the 404 page keeps its noindex", async ({ request }) => {
        const html = await (await request.get(lp("fr", "/no-such-page-xyz"))).text();
        expect(html).toMatch(/<meta name="robots" content="noindex/);
    });

    test.describe("articles", () => {
        test.skip(!ARTICLES_ENABLED, "articles section disabled (ARTICLES_ENABLED = false)");

        test("an unknown article slug is a 404", async ({ request }) => {
            const res = await request.get(`${localized("fr", "/articles")}/no-such-article-xyz`);
            expect(res.status()).toBe(404);
        });

        test("an out-of-range listing page /page/99 is a 404", async ({ request }) => {
            expect((await request.get(pagePath("fr", "/articles/page/[n]", 99))).status()).toBe(404);
        });

        test("a valid listing page and article answer 200", async ({ request }) => {
            // Site: page 2 and the Axons demo article need entries in content/articles/.
            test.skip(!hasEntries("articles"), "no entry in content/articles/");
            expect((await request.get(pagePath("fr", "/articles/page/[n]", 2))).status()).toBe(200);
            expect((await request.get("/fr/articles/visite-de-l-architecture")).status()).toBe(200);
        });

        test("/fr/articles/page/1 is a 308 to the listing", async ({ request }) => {
            const res = await request.get(pagePath("fr", "/articles/page/[n]", 1), { maxRedirects: 0 });
            expect(res.status()).toBe(308);
            expect(new URL(res.headers().location, "http://localhost").pathname).toBe(localized("fr", "/articles"));
        });
    });
});
