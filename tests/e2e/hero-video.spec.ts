import { expect, test } from "@playwright/test";
import { HERO_VIDEO_ID } from "../../constants/site";

// The home video loads ahead (docs/seo-layout.md → Detach-on-scroll video player → Loading): once
// the page has loaded, the player is mounted, paused (autoplay=0), as soon as it is about one screen
// below the viewport, so it is ready when the visitor reaches it. YouTube itself is blocked here:
// the spec checks our iframe, not the provider.

test.describe("Home video loading", () => {
    test.skip(HERO_VIDEO_ID === "", "no hero video (HERO_VIDEO_ID empty)");

    test("is mounted paused before it is reached, then plays where it is", async ({ page }) => {
        await page.route(/youtube-nocookie\.com|youtube\.com/, (route) => route.abort());
        await page.goto("/", { waitUntil: "load" });
        await expect(page.locator("#app-splash")).toHaveClass(/is-leaving/);
        const figure = page.locator("figure.video-embed");
        const iframe = figure.locator("iframe");

        // Half a screen below the viewport: not visible, but within the warm margin.
        await figure.evaluate((el) => {
            const top = el.getBoundingClientRect().top + window.scrollY;
            window.scrollTo(0, Math.max(0, top - window.innerHeight * 1.5));
        });
        expect(await figure.evaluate((el) => el.getBoundingClientRect().top > window.innerHeight)).toBe(true);
        await expect(iframe).toHaveAttribute("src", /[?&]autoplay=0(&|$)/);
        await expect(figure.locator(".video-embed__poster-img")).toHaveCount(0);

        // Reached: the same iframe stays (never remounted, the src does not change).
        await figure.scrollIntoViewIfNeeded();
        await expect(iframe).toHaveCount(1);
        await expect(iframe).toHaveAttribute("src", /[?&]autoplay=0(&|$)/);
    });
});
