import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { UPDATE_NOTICE } from "../../constants/site";
import { blockDisqus } from "./support/disqus";
import { cookieBanner } from "./support/home";
import { lp } from "./support/locale-path";

// Update notice, banner mode (docs/architecture.md → Update notice): the published deploy is faked
// by answering /version.json. The blocking mode is covered by tests/unit/update-banner.test.tsx.

const bar = (page: Page) => page.locator(".update-bar");
let running = "";

/** Fakes the published deploy; the returned object changes it and counts the requests. */
async function publish(page: Page, deployId: string) {
    const published = { deployId, requests: 0 };
    await page.route("**/version.json", (route) => {
        published.requests += 1;
        return route.fulfill({ json: { deployId: published.deployId, modules: {} } });
    });
    return published;
}
async function open(page: Page) {
    await page.goto(lp("en", "/"));
    await expect(page.locator("#app-splash")).toHaveClass(/is-leaving/);
}
const interact = (page: Page) => page.locator("h1").click();

test.describe("Update notice", () => {
    test.skip(UPDATE_NOTICE !== "banner", "this site does not use the banner mode (UPDATE_NOTICE)");
    test.beforeEach(async ({ page, request }) => {
        running = (await (await request.get("/version.json")).json()).deployId;
        test.skip(running === "local", "the server was started without DEPLOY_ID: update checks are off");
        await blockDisqus(page);
    });

    test("an idle visitor triggers no request; interactions check at most every 5 minutes", async ({ page }) => {
        const published = await publish(page, running);
        await page.clock.install();
        await open(page);
        await page.clock.runFor(60 * 60_000);
        expect(published.requests).toBe(0);
        await interact(page);
        await expect.poll(() => published.requests).toBe(1);
        await page.clock.runFor(4 * 60_000);
        await interact(page);
        await page.keyboard.press("Shift");
        expect(published.requests).toBe(1);
        await expect(bar(page)).toHaveCount(0);
        published.deployId = "other-deploy";
        await page.clock.runFor(61_000);
        await page.keyboard.press("Shift");
        await expect(bar(page)).toBeVisible();
        expect(published.requests).toBe(2);
    });

    test("the button loads the new version and the bar does not come back", async ({ page }) => {
        const published = await publish(page, "other-deploy");
        await open(page);
        await interact(page);
        await expect(bar(page)).toContainText("A new version is available.");
        await page.evaluate(() => document.documentElement.setAttribute("data-old-tab", ""));
        published.deployId = running;
        await bar(page).getByRole("button", { name: "Refresh" }).click();
        await expect(page.locator("html[data-old-tab]")).toHaveCount(0);
        await expect(page.locator("#app-splash")).toHaveClass(/is-leaving/);
        const before = published.requests;
        await interact(page);
        await expect.poll(() => published.requests).toBeGreaterThan(before);
        await expect(bar(page)).toHaveCount(0);
    });

    test("returning to the tab checks; a failed check shows nothing", async ({ page }) => {
        let requests = 0;
        await page.route("**/version.json", (route) => {
            requests += 1;
            return requests === 1 ? route.abort() : route.fulfill({ json: { deployId: "other-deploy" } });
        });
        await open(page);
        const comeBack = () => page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
        await comeBack();
        await expect.poll(() => requests).toBe(1);
        await expect(bar(page)).toHaveCount(0);
        await comeBack();
        await expect(bar(page)).toBeVisible();
    });

    test("no hydration error with the notice mounted", async ({ page }) => {
        const errors: string[] = [];
        page.on("console", (m) => {
            if (m.type() === "error" && /hydrat|#418|#423|#425/i.test(m.text())) errors.push(m.text());
        });
        page.on("pageerror", (e) => errors.push(e.message));
        await publish(page, "other-deploy");
        await open(page);
        await interact(page);
        await expect(bar(page)).toBeVisible();
        expect(errors).toEqual([]);
    });

    for (const theme of ["dark", "light"] as const) {
        for (const width of [375, 1280]) {
            test(`${theme}, ${width}px: accessible, under the header, clear of the cookie banner`, async ({ page }) => {
                await page.emulateMedia({ colorScheme: theme });
                await page.setViewportSize({ width, height: 800 });
                await publish(page, "other-deploy");
                await open(page);
                await interact(page);
                await expect(bar(page)).toBeVisible();
                const box = (await bar(page).boundingBox())!;
                const header = (await page.getByRole("banner").boundingBox())!;
                expect(box.y).toBeGreaterThanOrEqual(header.y + header.height - 2);
                expect(box.x).toBeGreaterThanOrEqual(0);
                expect(box.x + box.width).toBeLessThanOrEqual(width);
                if (await cookieBanner(page).isVisible()) {
                    const cookies = (await cookieBanner(page).boundingBox())!;
                    expect(box.y + box.height).toBeLessThan(cookies.y);
                }
                const { violations } = await new AxeBuilder({ page })
                    .include(".update-bar-region")
                    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
                    .analyze();
                expect(violations.map((v) => `${v.id}: ${v.nodes[0]?.failureSummary}`)).toEqual([]);
            });
        }
    }
});
