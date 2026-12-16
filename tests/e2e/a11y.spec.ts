import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { ARTICLES_ENABLED, RANGE_ENABLED } from "../../constants/site";
import { blockDisqus } from "./support/disqus";
import { hasEntries } from "./support/entries";
import { lp } from "./support/locale-path";
import { localized, pagePath } from "./support/pathnames";

// Minimum accessibility (docs/seo-layout.md → Accessibility): axe-core, WCAG 2.0/2.1 A + AA rules,
// on every public page type, in both themes and two locales. No rule is disabled: a failure is a
// real violation to fix in the code (or, for a brand colour, a design decision to take).
// Third-party iframes (Disqus, YouTube) are not ours to fix: they are excluded by selector, and
// Disqus is blocked anyway (never loaded from a spec, tests/e2e/comments.spec.ts covers it).

const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];
const LOCALES = ["fr", "en"] as const;
const THEMES = ["dark", "light"] as const;

// Hydrated (SplashLoader hid the splash) and settled: the scan sees the page a visitor uses.
async function ready(page: Page) {
    await expect(page.locator("#app-splash")).toHaveClass(/is-leaving/);
    await page.waitForTimeout(300);
}

async function scan(page: Page) {
    const results = await new AxeBuilder({ page })
        .withTags(WCAG_TAGS)
        // Third-party embeds (their markup is not ours): YouTube player, Disqus thread.
        .exclude('iframe[src*="youtube"]')
        .exclude("#disqus_thread")
        .analyze();
    // A readable failure: rule, impact, and the first offending nodes.
    const report = results.violations.map((v) => ({
        rule: v.id,
        impact: v.impact,
        help: v.help,
        nodes: v.nodes.slice(0, 5).map((n) => n.target.join(" ")),
        // axe's own explanation for the first node (contrast ratio and colours, missing name...).
        why: v.nodes[0]?.failureSummary,
    }));
    expect(report).toEqual([]);
}

// The served URL of the first entry of the article listing (slugs are translated per locale).
async function firstArticleUrl(page: Page, locale: string): Promise<string> {
    await page.goto(localized(locale, "/articles"));
    const href = await page.locator(".article-feed .article-teaser__title a").first().getAttribute("href");
    if (!href) throw new Error("no article in the listing");
    return href;
}

for (const theme of THEMES) {
    test.describe(`axe WCAG 2.1 AA, ${theme} theme`, () => {
        // The demo follows the system theme on a first visit (initialThemeMode="system").
        test.use({ colorScheme: theme });
        test.beforeEach(async ({ page }) => {
            await blockDisqus(page);
        });

        for (const locale of LOCALES) {
            const pages: [string, string][] = [
                ["home", lp(locale, "/")],
                ["legal", localized(locale, "/legal")],
                ["privacy", localized(locale, "/privacy")],
                ["cookies", localized(locale, "/cookies")],
                ["sitemap", localized(locale, "/sitemap")],
                ["404", lp(locale, "/this-page-does-not-exist")],
            ];
            // Site page (not in Axons): the Sage Range start screen.
            if (RANGE_ENABLED) pages.push(["range", localized(locale, "/range")]);
            // Page 2 exists because the E2E server lists 1 entry per page (support/pagination.ts).
            if (ARTICLES_ENABLED) {
                pages.push(["articles list", localized(locale, "/articles")]);
                // Site: only with entries in content/articles/ (empty listing = no page 2).
                if (hasEntries("articles")) {
                    pages.push(["articles list page 2", pagePath(locale, "/articles/page/[n]", 2)]);
                }
            }

            for (const [name, url] of pages) {
                test(`${locale} ${name}`, async ({ page }) => {
                    await page.goto(url);
                    await ready(page);
                    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
                    await scan(page);
                });
            }

            test(`${locale} article`, async ({ page }) => {
                test.skip(!ARTICLES_ENABLED, "articles section disabled (ARTICLES_ENABLED = false)");
                // Site: content/articles/ may be empty (the demo entries were removed); no entry to scan.
                test.skip(!hasEntries("articles"), "no entry in content/articles/");
                await page.goto(await firstArticleUrl(page, locale));
                await ready(page);
                await scan(page);
            });
        }
    });
}

test.describe("Keyboard", () => {
    test("Tab from page load reaches the skip link first, Enter moves focus into <main>", async ({ page }) => {
        await page.goto(lp("en", "/"));
        await ready(page);
        await page.keyboard.press("Tab");
        const skip = page.locator(".skip-link");
        await expect(skip).toBeFocused();
        await expect(skip).toBeVisible();
        await expect(skip).toHaveAttribute("href", "#main");
        await page.keyboard.press("Enter");
        await expect(page.locator("main#main")).toBeFocused();
        // The next Tab continues inside the content, not back in the header.
        await page.keyboard.press("Tab");
        expect(await page.evaluate(() => !!document.activeElement?.closest("main"))).toBe(true);
    });

    test("the skip link is localized", async ({ page }) => {
        await page.goto(lp("fr", "/"));
        await ready(page);
        await expect(page.locator(".skip-link")).toHaveText("Aller au contenu");
    });

    test("language switcher: Enter opens, Escape closes and returns focus to the button", async ({ page }) => {
        await page.goto(lp("en", "/"));
        await ready(page);
        const header = page.getByRole("banner");
        const button = header.locator(".lang__btn");
        await button.focus();
        await page.keyboard.press("Enter");
        await expect(button).toHaveAttribute("aria-expanded", "true");
        const options = header.locator(".lang__opt");
        await page.keyboard.press("Tab");
        await expect(options.first()).toBeFocused();
        await page.keyboard.press("Escape");
        await expect(button).toHaveAttribute("aria-expanded", "false");
        await expect(options).toHaveCount(0);
        await expect(button).toBeFocused();
    });

    test("the pre-hydration splash is hidden from assistive tech and holds no focusable element", async ({ page }) => {
        await page.goto(lp("en", "/"));
        const splash = page.locator("#app-splash");
        await expect(splash).toHaveAttribute("aria-hidden", "true");
        await expect(splash.locator("a, button, input, select, textarea, [tabindex]")).toHaveCount(0);
    });
});
