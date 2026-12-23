import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page, type Request } from "@playwright/test";
import { LS_SAGE_RANGE } from "../../lib/storage";
import { FEEDBACK_ENDPOINT, FEEDBACK_FORM_NAME } from "../../lib/range-feedback";
import { DEFAULT_LOCALE } from "./support/locale-path";
import { localized } from "./support/pathnames";

// Sage Range feedback and score help, language-agnostic (test ids, roles, never copy). The feedback
// form posts to Netlify Forms (/__forms.html), mocked here with page.route: a real submission only
// works on a deploy where Netlify's form detection is on.

const RANGE = localized(DEFAULT_LOCALE, "/range");
const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];

async function expectNoAxeViolation(page: Page) {
    const results = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
    const report = results.violations.map((v) => ({
        rule: v.id,
        nodes: v.nodes.slice(0, 5).map((n) => n.target.join(" ")),
        why: v.nodes[0]?.failureSummary,
    }));
    expect(report).toEqual([]);
}

/** Saved settings: CS2 sensitivity 2.5; the test hook shortens the session and skips the countdown. */
async function setUp(page: Page) {
    await page.addInitScript(
        ([key, value]) => {
            localStorage.setItem(key, value);
            (window as { __SAGE_RANGE_TEST__?: object }).__SAGE_RANGE_TEST__ = {
                seed: 7,
                durationTicks: 120,
                countdownMs: 0,
                pointerLock: false,
            };
        },
        [LS_SAGE_RANGE, JSON.stringify({ settings: { cs2Sensitivity: 2.5 } })],
    );
}

/** Answers the form POST with `status` and hands back the request. */
function mockForms(page: Page, status = 200): Promise<Request> {
    return new Promise((resolve) => {
        void page.route(`**${FEEDBACK_ENDPOINT}`, async (route) => {
            if (route.request().method() !== "POST") return route.continue();
            resolve(route.request());
            await route.fulfill({ status, body: "" });
        });
    });
}

test.describe("Sage Range feedback", () => {
    test.skip(({ isMobile }) => isMobile, "touch devices get the explanatory screen");

    test("from the start screen: prefilled, sent urlencoded, thank-you state", async ({ page }) => {
        await setUp(page);
        const posted = mockForms(page);
        await page.goto(RANGE);
        await expect(page.locator(".sr")).toHaveAttribute("data-phase", "menu");

        await page.getByTestId("range-feedback-open-start").click();
        const form = page.getByTestId("range-feedback");
        await expect(form).toBeVisible();
        await expect(form.locator('input[name="sensitivity"]')).toHaveValue("2.50");
        // Level chips: the selected level (Recruit, the only one open) is checked.
        const radiogroups = form.getByRole("radiogroup");
        await expect(radiogroups).toHaveCount(2);
        await expect(radiogroups.nth(1).getByRole("radio").first()).toHaveAttribute("aria-checked", "true");
        await expectNoAxeViolation(page);

        // Nothing to send yet: the button waits for a felt sensitivity or a message.
        const send = form.locator('button[type="submit"]');
        await expect(send).toBeDisabled();
        await radiogroups.first().getByRole("radio").last().click();
        await form.locator('textarea[name="message"]').fill("Flicks feel fast & smooth");
        await send.click();

        const request = await posted;
        expect(request.headers()["content-type"]).toBe("application/x-www-form-urlencoded");
        const body = new URLSearchParams(request.postData() ?? "");
        expect(body.get("form-name")).toBe(FEEDBACK_FORM_NAME);
        expect(body.get("bot-field")).toBe("");
        expect(body.get("feel")).toBe("fast");
        expect(body.get("sensitivity")).toBe("2.50");
        expect(body.get("level")).toBe("recruit");
        expect(body.get("screen")).toBe("start");
        expect(body.get("message")).toBe("Flicks feel fast & smooth");

        await expect(page.getByTestId("range-feedback-sent")).toBeVisible();
        await expectNoAxeViolation(page);
    });

    test("from the results: prefilled with the level played; a refused POST shows the error", async ({ page }) => {
        await setUp(page);
        const posted = mockForms(page, 404);
        await page.goto(RANGE);
        const game = page.locator(".sr");
        await expect(game).toHaveAttribute("data-phase", "menu");
        await page.locator(".sr-start__go").click();
        await expect(game).toHaveAttribute("data-phase", "play");
        await expect(game).toHaveAttribute("data-phase", "results", { timeout: 15_000 });

        await page.getByTestId("range-feedback-open-results").click();
        const form = page.getByTestId("range-feedback");
        await expect(form.locator('input[name="sensitivity"]')).toHaveValue("2.50");
        await form.getByRole("radiogroup").first().getByRole("radio").nth(1).click();
        await form.locator('button[type="submit"]').click();

        const body = new URLSearchParams((await posted).postData() ?? "");
        expect(body.get("screen")).toBe("results");
        expect(body.get("level")).toBe("recruit");
        expect(body.get("feel")).toBe("right");
        await expect(page.getByTestId("range-feedback-error")).toBeVisible();
        // The form stays filled, ready for another try.
        await expect(form.locator('button[type="submit"]')).toBeEnabled();
    });

    test("the score help under the rules is closed, then opens", async ({ page }) => {
        await page.goto(RANGE);
        await expect(page.locator(".sr")).toHaveAttribute("data-phase", "menu");
        const help = page.getByTestId("sr-score-help");
        await expect(help).not.toHaveAttribute("open", "");
        await expect(help.locator("li").first()).toBeHidden();
        await help.locator("summary").click();
        await expect(help).toHaveAttribute("open", "");
        await expect(help.locator("li").first()).toBeVisible();
        await expect(help.locator("li").first()).toContainText(/\d/);
        // Scan from the top of the page: the header is translucent, so its contrast depends on what the
        // click happened to scroll under it (the orange mode button lowers it below AA in light mode).
        await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
        await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
        await expectNoAxeViolation(page);
    });
});
