import { expect, test } from "@playwright/test";
import { SPLASH } from "../../constants/site";
import { lp } from "./support/locale-path";
import { isUncovered } from "./support/visibility";

// JavaScript runs but its bundles are slow (bad network, stalled CDN): the splash is intended, so
// the content is covered at first, but the splash fades out once SPLASH.maxMs has passed even if
// hydration has not happened (the boot script's timer, docs/seo-layout.md → Pre-hydration splash).

// The app's own bundles are held well past maxMs: hydration cannot happen before the check.
const HOLD_MS = SPLASH.maxMs + 6_000;

test.describe("Slow JavaScript", () => {
    test.skip(!SPLASH.enabled, "splash disabled (SPLASH.enabled = false)");

    test("content is covered by the splash first, then visible once maxMs has passed", async ({ page }) => {
        test.setTimeout(HOLD_MS + 30_000);
        await page.route(/\/_next\/static\/.*\.js(\?.*)?$/, async (route) => {
            await new Promise((resolve) => setTimeout(resolve, HOLD_MS));
            await route.continue().catch(() => {});
        });
        const start = Date.now();
        await page.goto(lp("en", "/"), { waitUntil: "commit" });
        const h1 = page.locator("main h1").first();
        await expect(h1).toBeAttached();
        const splash = page.locator("#app-splash");
        await expect(splash).toBeVisible();
        expect(await isUncovered(h1)).toBe(false);

        // Visible after maxMs (+ the 0.4s fade), while the bundles are still held (no hydration).
        await expect.poll(() => isUncovered(h1), { timeout: SPLASH.maxMs + 3_000 }).toBe(true);
        const elapsed = Date.now() - start;
        expect(elapsed).toBeGreaterThanOrEqual(SPLASH.maxMs - 500);
        expect(elapsed).toBeLessThan(HOLD_MS);
        await expect(splash).toBeHidden();
        await expect(splash).not.toHaveClass(/is-leaving/); // the safety net did it, not hydration
        await expect(splash).toHaveCount(1); // hidden, never removed
    });
});
