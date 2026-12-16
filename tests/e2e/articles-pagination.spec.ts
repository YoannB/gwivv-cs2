import { expect, test, type Page } from "@playwright/test";
import { ARTICLES_ENABLED } from "../../constants/site";
import { blockDisqus } from "./support/disqus";
import { hasEntries } from "./support/entries";
import { acceptCookiesButton, cookieBanner, languageButton, languageOption } from "./support/home";
import { lp } from "./support/locale-path";
import { localized, pagePath } from "./support/pathnames";

// Listing pagination (docs/articles.md → Pagination). The E2E server lists 1 entry per page
// (COLLECTION_PAGE_SIZE, tests/e2e/support/pagination.ts), so the 2 demo articles make a 2-page
// listing: page 1 = "Écrire un article dans Axons", page 2 = "L'architecture d'Axons en cinq minutes".

const LIST = localized("fr", "/articles");
const PAGE_2 = pagePath("fr", "/articles/page/[n]", 2);
const NEWEST = "Écrire un article dans Axons";
const OLDER = "L'architecture d'Axons en cinq minutes";

async function ready(page: Page) {
    await expect(page.locator("#app-splash")).toHaveClass(/is-leaving/);
    if (await cookieBanner(page).isVisible()) {
        await acceptCookiesButton(page).click();
        await expect(cookieBanner(page)).toBeHidden();
    }
}

const titles = (page: Page) => page.locator(".article-feed .article-teaser__title");
const more = (page: Page) => page.getByRole("link", { name: "Charger la suite" });

test.describe("Articles pagination", () => {
    test.skip(!ARTICLES_ENABLED, "articles section disabled (ARTICLES_ENABLED = false)");
    // Site: the pagination needs entries in content/articles/ (empty for now).
    test.skip(!hasEntries("articles"), "no entry in content/articles/");
    test.beforeEach(async ({ page }) => {
        await blockDisqus(page);
    });

    test("page 1 links to page 2 (rel=next), page 2 back to page 1 (rel=prev)", async ({ page }) => {
        await page.goto(LIST);
        await ready(page);
        await expect(titles(page)).toHaveText([NEWEST]);
        await expect(page.locator('a[rel="prev"]')).toHaveCount(0);
        await expect(page.locator('a[rel="next"]')).toHaveAttribute("href", PAGE_2);
        await expect(page.locator(".feed-pager__status")).toHaveText("Page 1 sur 2");

        await page.goto(PAGE_2);
        await ready(page);
        await expect(page.getByRole("heading", { level: 1, name: "Articles - page 2" })).toBeVisible();
        await expect(titles(page)).toHaveText([OLDER]);
        await expect(page.locator('a[rel="next"]')).toHaveCount(0);
        await expect(page.locator('a[rel="prev"]')).toHaveAttribute("href", LIST);
        await expect(page.locator(".feed-pager__status")).toHaveText("Page 2 sur 2");
    });

    test("page 2: own title, canonical and hreflang in every locale", async ({ page }) => {
        await page.goto(PAGE_2);
        await expect(page).toHaveTitle(/^Articles - page 2/);
        await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", new RegExp(`${PAGE_2}$`));
        await expect(page.locator('link[rel="alternate"][hreflang="es"]')).toHaveAttribute(
            "href",
            new RegExp(`${pagePath("es", "/articles/page/[n]", 2)}$`),
        );
        await expect(page.locator('link[rel="alternate"][hreflang="de"]')).toHaveAttribute(
            "href",
            new RegExp(`${pagePath("de", "/articles/page/[n]", 2)}$`),
        );
    });

    for (const n of ["3", "0", "02", "abc"]) {
        test(`page "${n}" is the 404 page, not indexable`, async ({ page }) => {
            const res = await page.goto(PAGE_2.replace(/2$/, n));
            // A real 404 (nothing streams before the page under [locale]), still noindex.
            expect(res?.status()).toBe(404);
            await expect(page.getByRole("heading", { level: 1, name: "404" })).toBeVisible();
            await expect(page.locator('meta[name="robots"]').first()).toHaveAttribute("content", /noindex/);
        });
    }

    test("/page/1 is a 308 to the listing, in every locale", async ({ request }) => {
        for (const locale of ["fr", "es", "de"]) {
            const res = await request.get(pagePath(locale, "/articles/page/[n]", 1), { maxRedirects: 0 });
            expect(res.status()).toBe(308);
            expect(new URL(res.headers().location, "http://localhost").pathname).toBe(localized(locale, "/articles"));
        }
    });

    test("load more appends page 2 in place, updates the URL, focuses and announces", async ({ page }) => {
        await page.goto(LIST);
        await ready(page);
        // Survives only if the page is not reloaded.
        await page.evaluate(() => ((window as unknown as { __noReload: boolean }).__noReload = true));
        await more(page).click();

        await expect(titles(page)).toHaveText([NEWEST, OLDER]);
        await expect(page).toHaveURL(new RegExp(`${PAGE_2}$`));
        expect(await page.evaluate(() => (window as unknown as { __noReload?: boolean }).__noReload)).toBe(true);
        await expect(titles(page).nth(1).getByRole("link")).toBeFocused();
        await expect(page.getByRole("status").filter({ hasText: "page 2 sur 2" })).toHaveText(
            "1 élément ajouté, page 2 sur 2. Fin de la liste.",
        );
        // Last page reached: no more "load more", the status follows.
        await expect(more(page)).toHaveCount(0);
        await expect(page.locator(".feed-pager__status")).toHaveText("Page 2 sur 2");

        // An appended card is a plain link: it opens the entry (full navigation).
        await titles(page).nth(1).getByRole("link").click();
        await expect(page).toHaveURL(/\/fr\/articles\/visite-de-l-architecture$/);
    });

    test("language switch keeps the page number, also after a load more", async ({ page }) => {
        await page.goto(PAGE_2);
        await ready(page);
        await languageButton(page).click();
        await languageOption(page, "Español").click();
        await expect(page).toHaveURL(new RegExp(`${pagePath("es", "/articles/page/[n]", 2)}$`));

        await page.goto(LIST);
        await ready(page);
        await more(page).click();
        await expect(page).toHaveURL(new RegExp(`${PAGE_2}$`));
        await languageButton(page).click();
        await languageOption(page, "Deutsch").click();
        await expect(page).toHaveURL(new RegExp(`${pagePath("de", "/articles/page/[n]", 2)}$`));
    });

    test("without JavaScript, load more is a plain link to page 2", async ({ browser }) => {
        const context = await browser.newContext({ javaScriptEnabled: false });
        const page = await context.newPage();
        await page.goto(LIST);
        // No splash without JS: the link is clickable at once.
        await more(page).click();
        await expect(page).toHaveURL(new RegExp(`${PAGE_2}$`));
        await expect(titles(page)).toHaveText([OLDER]);
        await context.close();
    });

    test("the cards carry no MUI/Emotion class (load more copies no style)", async ({ page }) => {
        // "Load more" appends the next page's card HTML as is: a MUI part there would need Emotion
        // CSS the current page may not have. Cards are plain global CSS (docs/articles.md → Pagination).
        for (const url of [LIST, PAGE_2]) {
            await page.goto(url);
            const classes = await page
                .locator("[data-feed-items] [class]")
                .evaluateAll((nodes) => nodes.flatMap((n) => [...n.classList]));
            expect(classes.length).toBeGreaterThan(0);
            expect(classes.filter((c) => /^(css-|Mui|mui-)/.test(c))).toEqual([]);
        }
    });

    test("the home has no pager (its block is not paginated)", async ({ page }) => {
        await page.goto(lp("fr", "/"));
        await expect(page.locator(".feed-pager")).toHaveCount(0);
    });
});
