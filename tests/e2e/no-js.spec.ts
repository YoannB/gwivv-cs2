import { expect, test, type Page } from "@playwright/test";
import { ARTICLES_ENABLED, SITE_NAME } from "../../constants/site";
import { hasEntries } from "./support/entries";
import { header, languageButton, themeToggle } from "./support/home";
import { lp } from "./support/locale-path";
import { localized, pagePath } from "./support/pathnames";
import { isUncovered } from "./support/visibility";

// A visitor without JavaScript (or a crawler that does not run it): every page is readable at once
// (no splash: it shows only when JS runs, docs/seo-layout.md → Pre-hydration splash), links work,
// and the controls that need JS are not offered (hidden under `html:not(.js)`) instead of
// sitting there inert.
// Site adaptation: the AI showcase left with the Axons home, and the article checks need entries in
// content/articles/ (skipped while it is empty, like articles.spec.ts).
test.use({ javaScriptEnabled: false });

const HAS_ARTICLES = ARTICLES_ENABLED && hasEntries("articles");

const PAGES = [
    { name: "home", path: lp("en", "/"), articles: false },
    { name: "articles listing", path: localized("fr", "/articles"), articles: true },
    { name: "articles page 2", path: pagePath("fr", "/articles/page/[n]", 2), articles: true },
    { name: "an article", path: "/fr/articles/visite-de-l-architecture", articles: true },
    { name: "a legal page", path: localized("fr", "/legal"), articles: false },
];

async function expectReadable(page: Page) {
    await expect(page).toHaveTitle(new RegExp(SITE_NAME));
    await expect(page.locator("#app-splash")).toBeHidden();
    const h1 = page.locator("main h1").first();
    await expect(h1).toBeVisible();
    expect(await isUncovered(h1)).toBe(true);
}

test.describe("Without JavaScript", () => {
    for (const p of PAGES) {
        test(`${p.name}: title and main content are visible at once`, async ({ page }) => {
            test.skip(p.articles && !HAS_ARTICLES, "no article entries");
            await page.goto(p.path);
            await expectReadable(page);
        });
    }

    // Every 404 is a notFound() thrown during the render: under [locale] (unknown path through the
    // catch-all, unknown slug, page), and even for a path like /file.xyz, which the middleware skips
    // but the `[locale]` segment still matches (its layout calls notFound(): app/not-found.tsx).
    // Next answers it before streaming (real 404 status) with an empty HTML shell
    // (`<html id="__next_error__">`): the not-found UI only exists in the RSC payload and is rendered
    // by the browser. Without JS the visitor gets the status, the title and noindex, not the page
    // body (a Next 16 limit, the price of the real status). docs/seo-layout.md → Empty state / 404.
    for (const path of [lp("fr", "/no-such-page-xyz"), "/no-such-file.xyz"]) {
        test(`404 ${path}: real status, title and noindex (its body needs JS)`, async ({ page }) => {
            const res = await page.goto(path);
            expect(res?.status()).toBe(404);
            await expect(page).toHaveTitle(new RegExp(SITE_NAME));
            await expect(page.locator('meta[name="robots"]').first()).toHaveAttribute("content", /noindex/);
        });
    }

    test("the footer navigation works (plain links)", async ({ page }) => {
        await page.goto(localized("fr", "/legal"));
        await page.getByRole("contentinfo").getByRole("link", { name: "Accueil" }).click();
        await expect(page).toHaveURL(/\/fr$/);
        await expectReadable(page);
    });

    test("the header navigation works on desktop", async ({ page, isMobile }) => {
        test.skip(isMobile, "the header nav lives behind the burger on mobile: the footer covers it");
        test.skip(!HAS_ARTICLES, "no article entries");
        await page.goto(lp("fr", "/"));
        await header(page).getByRole("link", { name: "Articles" }).click();
        await expect(page).toHaveURL(new RegExp(`${localized("fr", "/articles")}$`));
        await expectReadable(page);
    });

    test("load more is a plain link to page 2, and page 2 links back", async ({ page }) => {
        test.skip(!HAS_ARTICLES, "no article entries");
        await page.goto(localized("fr", "/articles"));
        await page.getByRole("link", { name: "Charger la suite" }).click();
        await expect(page).toHaveURL(new RegExp(`${pagePath("fr", "/articles/page/[n]", 2)}$`));
        await expectReadable(page);
        await page.locator('a[rel="prev"]').click();
        await expect(page).toHaveURL(new RegExp(`${localized("fr", "/articles")}$`));
    });

    test("JS-only controls are not offered (theme toggle, language menu, burger)", async ({ page }) => {
        await page.goto(lp("en", "/"));
        await expectReadable(page);
        await expect(themeToggle(page)).toBeHidden();
        await expect(languageButton(page)).toBeHidden();
        await expect(header(page).locator(".menu-toggle")).toBeHidden();
    });
});
