import { expect, test } from "@playwright/test";
import { ARTICLES_ENABLED, HEADER_NAV, SPLASH } from "../../constants/site";
import { acceptCookiesButton, cookieBanner, header } from "./support/home";
import { lp } from "./support/locale-path";

// Pre-hydration splash (#app-splash) and its option SPLASH (constants/site.ts). The contract
// (docs/seo-layout.md → Pre-hydration splash):
// - it shows only when JavaScript runs (the boot script adds `js` on <html>; no JS = no splash);
// - with JS it leaves on hydration (SplashLoader → .is-leaving), or at SPLASH.maxMs at the latest
//   (tests/e2e/slow-js.spec.ts holds the bundles to prove that one);
// - it is hidden, never removed; `enabled: false` renders no splash at all.

test.describe("Pre-hydration splash", () => {
    test.describe("without JavaScript", () => {
        test.use({ javaScriptEnabled: false });

        test("there is no splash: the content shows at once", async ({ page }) => {
            await page.goto("/en");
            await expect(page.locator("html")).not.toHaveClass(/(^|\s)js(\s|$)/);
            await expect(page.locator("#app-splash")).toBeHidden();
            await expect(page.locator("main h1").first()).toBeVisible();
        });
    });

    test("the server HTML carries the splash content the site chose", async ({ request }) => {
        const html = await (await request.get("/en")).text();
        expect(html.includes('id="app-splash"')).toBe(SPLASH.enabled);
        if (!SPLASH.enabled) return;
        const splash = html.slice(
            html.indexOf('id="app-splash"'),
            html.indexOf("</div>", html.indexOf('id="app-splash"')),
        );
        expect(splash.includes("splash-logo")).toBe(SPLASH.logo);
        expect(splash.includes("loader__bar")).toBe(SPLASH.bar);
    });

    test("leaves on hydration (hidden, never removed) and no SVG id is duplicated", async ({ page }) => {
        test.skip(!SPLASH.enabled, "splash disabled (SPLASH.enabled = false)");
        await page.goto("/en");
        const splash = page.locator("#app-splash");
        await expect(splash).toHaveClass(/is-leaving/);
        await expect(splash).toBeHidden();
        await expect(splash).toHaveCount(1);
        // Splash + header logos (and any other SVG) coexist: url(#id) needs ids unique in the page.
        const ids = await page.locator("svg [id]").evaluateAll((nodes) => nodes.map((n) => n.id));
        expect(new Set(ids).size).toBe(ids.length);
    });

    test("the `js` class set by the boot script survives hydration and client navigation", async ({ page }) => {
        const html = page.locator("html");
        await page.goto(lp("fr", "/"));
        await expect(page.locator("#app-splash")).toHaveClass(/is-leaving/);
        await expect(html).toHaveClass(/(^|\s)js(\s|$)/);
        // The cookie banner (CI configures a tracker) would cover the footer links.
        if (await cookieBanner(page).isVisible()) {
            await acceptCookiesButton(page).click();
            await expect(cookieBanner(page)).toBeHidden();
        }
        // A client-side navigation (no reload): React must not reset <html>'s classes.
        await page.evaluate(() => ((window as unknown as { __noReload: boolean }).__noReload = true));
        await page.getByRole("contentinfo").getByRole("link", { name: "Mentions légales" }).click();
        await expect(page).toHaveURL(/\/fr\/mentions-legales$/);
        expect(await page.evaluate(() => (window as unknown as { __noReload?: boolean }).__noReload)).toBe(true);
        await expect(html).toHaveClass(/(^|\s)js(\s|$)/);
        if (ARTICLES_ENABLED) {
            await page.getByRole("contentinfo").getByRole("link", { name: "Articles" }).click();
            await expect(page).toHaveURL(/\/fr\/articles$/);
            await expect(html).toHaveClass(/(^|\s)js(\s|$)/);
        }
        await expect(header(page)).toBeVisible();
    });
});

// No loading.tsx under [locale] (it would turn every 404 into a 200): during a client navigation
// the current page stays on screen and one thin bar shows under the header (NavPending).
test.describe("Client navigation feedback", () => {
    test.skip(
        !ARTICLES_ENABLED || !(HEADER_NAV as readonly { href: string }[]).some((n) => n.href === "/articles"),
        "uses the header Articles link (not in the site header)",
    );

    test("a slow navigation shows the bar under the header, the page stays, then the bar leaves", async ({
        page,
        isMobile,
    }) => {
        test.skip(isMobile, "the header nav lives behind the burger on mobile");
        await page.goto(lp("fr", "/"));
        await expect(page.locator("#app-splash")).toHaveClass(/is-leaving/);
        if (await cookieBanner(page).isVisible()) await acceptCookiesButton(page).click();
        // Hold the RSC payload of the next page.
        await page.route(/[?&]_rsc=/, async (route) => {
            await new Promise((resolve) => setTimeout(resolve, 1_500));
            await route.continue().catch(() => {});
        });
        const h1 = await page.locator("main h1").first().textContent();
        await header(page).getByRole("link", { name: "Articles" }).click();
        const bar = header(page).locator(".nav-pending.is-pending");
        await expect(bar).toBeVisible();
        await expect(page.locator("main h1").first()).toHaveText(h1 ?? "");
        await expect(page).toHaveURL(/\/fr\/articles$/);
        await expect(page.locator(".nav-pending.is-pending")).toHaveCount(0);
    });
});
