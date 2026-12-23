import { expect, test } from "@playwright/test";
import { MODULES, SITE_VERSION_DISPLAY } from "../../constants/site";
import { AXONS_VERSION } from "../../lib/axons";
import { moduleVersions } from "../../lib/update-check";
import pkg from "../../package.json" with { type: "json" };
import { lp } from "./support/locale-path";

// Versions (docs/architecture.md → Versions). NEXT_PUBLIC_SITE_VERSION is inlined in the app only,
// so the expected site version is read from package.json here.

test.describe("Versions", () => {
    test("/version.json describes the deploy and is never cached", async ({ request }) => {
        const res = await request.get("/version.json");
        expect(res.status()).toBe(200);
        expect(res.headers()["content-type"]).toContain("application/json");
        expect(res.headers()["cache-control"]).toContain("no-store");
        const body = await res.json();
        expect(body).toEqual({
            deployId: expect.any(String),
            site: pkg.version,
            axons: AXONS_VERSION,
            modules: moduleVersions(MODULES),
        });
        expect(body.deployId).not.toBe("");
    });

    test("every page names the Axons release in its generator tag", async ({ page }) => {
        for (const path of [lp("en", "/"), lp("fr", "/no-such-page-xyz")]) {
            await page.goto(path);
            await expect(page.locator('meta[name="generator"]')).toHaveAttribute("content", `Axons ${AXONS_VERSION}`);
        }
    });

    test("the footer shows the site version", async ({ page }) => {
        test.skip(!SITE_VERSION_DISPLAY.enabled, "version hidden on this site (SITE_VERSION_DISPLAY)");
        await page.goto(lp("en", "/"));
        await expect(page.getByRole("contentinfo").getByText(pkg.version)).toBeVisible();
    });
});
