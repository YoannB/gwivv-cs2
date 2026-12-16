import { expect, test, type Page } from "@playwright/test";
import { LS_THEME_MODE } from "../../lib/storage";
import { acceptCookiesButton, cookieBanner } from "./support/home";

// v0.3.0 site configuration: consent can be re-opened from the footer, and the security
// headers keep same-origin framing. (The terminal/tabs demo left with the Axons home: their
// behaviour stays covered by tests/unit/terminal.test.tsx.)
// These specs assume a consent-requiring tracker is configured (CI sets a fake Disqus shortname).

async function hydrated(page: Page) {
    await expect(page.locator("#app-splash")).toHaveClass(/is-leaving/);
}

test.describe("Site configuration", () => {
    test("an unknown URL shows the localized 404, not the frozen splash", async ({ page }) => {
        // app/[locale]/[...rest] keeps the 404 inside the [locale] layout: Next's default 404 has
        // no SplashLoader, so the splash would stay on screen.
        // Unprefixed path first: once a locale is visited, its cookie redirects "/dsqd" there.
        for (const [url, button] of [
            ["/dsqd", "Back to home"],
            ["/fr/dsqd", "Retour à l'accueil"],
            ["/de/a/b", "Zurück zur Startseite"],
        ]) {
            await page.goto(url);
            await hydrated(page);
            await expect(page.getByRole("banner")).toBeVisible();
            await expect(page.getByRole("heading", { level: 1, name: "404" })).toBeVisible();
            await expect(page.getByRole("link", { name: button })).toBeVisible();
        }
    });

    test("a path outside any locale shows the neutral 404 without splash", async ({ page }) => {
        const response = await page.goto("/x.y");
        expect(response?.status()).toBe(404);
        await expect(page.locator("#app-splash")).toBeHidden();
        await expect(page.getByRole("heading", { level: 1, name: "404" })).toBeVisible();
    });

    test("home stays at the top of the page after hydration", async ({ page }) => {
        // The showcase Tabs scroll their own strip only: scrollIntoView on mount would scroll the
        // window down to the terminal demo.
        await page.goto("/fr");
        await hydrated(page);
        await page.waitForTimeout(300);
        expect(await page.evaluate(() => window.scrollY)).toBe(0);
    });

    test('"Manage my cookies" reopens the banner after a choice', async ({ page }) => {
        await page.goto("/");
        await hydrated(page);
        await acceptCookiesButton(page).click();
        await expect(cookieBanner(page)).toBeHidden();

        await page.getByRole("contentinfo").getByRole("button", { name: "Manage cookies" }).click();
        await expect(cookieBanner(page)).toBeVisible();

        // Re-opening keeps the previous choice: the visitor can now change it.
        await acceptCookiesButton(page).click();
        await expect(cookieBanner(page)).toBeHidden();
    });

    test("no ad placeholder in a production build", async ({ page }) => {
        // CI serves `next start` (production): placeholders are a development aid only, the
        // slots must render nothing until real tags exist (docs/seo-layout.md → Ads).
        test.skip(!process.env.CI, "local runs use next dev, where placeholders are expected");
        await page.goto("/");
        await hydrated(page);
        await expect(page.locator(".ad-slot")).toHaveCount(0);
    });

    test("the no-ads layout reserves no ad space and keeps the 1280px wide column", async ({ page }) => {
        // CI sets no NEXT_PUBLIC_ADVERTISING_LAYOUT and the site sets PAGE_WIDTH "wide": no rail
        // grid, the content is a single centered .container of 1280px (docs/seo-layout.md →
        // Container & rails discipline). Site adaptation of the Axons "default" (~912px) check.
        test.skip(!process.env.CI, "a local .env.local may turn the advertising layout on");
        await page.setViewportSize({ width: 1600, height: 900 });
        await page.goto("/");
        await hydrated(page);
        await expect(page.locator(".page-shell, .page-shell__rail")).toHaveCount(0);
        const column = page.locator("main > .container.page-shell--wide");
        await expect(column).toHaveCount(1);
        const box = await column.boundingBox();
        expect(box).not.toBeNull();
        expect(Math.abs(box!.width - 1280)).toBeLessThanOrEqual(2);
        expect(Math.abs(box!.x + box!.width / 2 - 800)).toBeLessThanOrEqual(10);
    });

    test("the body keeps the --bg-0 token over MUI CssBaseline, in both themes", async ({ page }) => {
        // MUI CssBaseline injects body { background-color: transparent } after base.css.
        for (const mode of ["dark", "light"]) {
            // Stored as writeLS stores it (JSON): the boot script and hydrateClient decode it.
            await page.addInitScript(([k, v]) => localStorage.setItem(k, v), [LS_THEME_MODE, JSON.stringify(mode)]);
            await page.goto("/");
            await hydrated(page);
            const [bg, token] = await page.evaluate(() => {
                const probe = document.createElement("div");
                probe.style.backgroundColor = "var(--bg-0)";
                document.body.append(probe);
                const resolved = getComputedStyle(probe).backgroundColor;
                probe.remove(); // test-owned probe node, not a React-owned one
                return [getComputedStyle(document.body).backgroundColor, resolved];
            });
            expect(bg).toBe(token);
            expect(bg).not.toBe("rgba(0, 0, 0, 0)");
        }
    });

    test("the favicon is app/icon.svg, served as SVG", async ({ page, request }) => {
        await page.goto("/");
        const href = await page.locator("link[rel=icon]").first().getAttribute("href");
        expect(href).toBeTruthy();
        const res = await request.get(href as string);
        expect(res.status()).toBe(200);
        expect(res.headers()["content-type"]).toContain("image/svg+xml");
        expect(await res.text()).toContain("<svg");
    });

    test("headers: framing limited to the same origin by default", async ({ request }) => {
        const res = await request.get("/");
        expect(res.headers()["x-frame-options"]).toBe("SAMEORIGIN");
        expect(res.headers()["content-security-policy"]).toContain("frame-ancestors 'self'");
    });
});
