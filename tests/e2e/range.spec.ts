import { expect, test, type Page } from "@playwright/test";
import { UPDATE_NOTICE } from "../../constants/site";
import { BOARD_ID } from "../../games/sage-range/core/config";
import { createGame, stepGame } from "../../games/sage-range/core/engine";
import { encodeRun, runFromGame } from "../../games/sage-range/core/share";
import { LS_SAGE_RANGE } from "../../lib/storage";
import { DEFAULT_LOCALE, lp } from "./support/locale-path";
import { localized } from "./support/pathnames";

// SAGE RANGE smoke test: start → play → pause → results, language-agnostic (classes and data
// attributes, never copy). The game's test hook (window.__SAGE_RANGE_TEST__) fixes the seed,
// shortens the session to two seconds and skips the countdown; such runs never offer the leaderboard.

const RANGE = localized(DEFAULT_LOCALE, "/range");

/** A Recruit session played by a bot that fires the very tick each target opens: no human is that fast. */
function botCode(): string {
    const state = createGame({ difficulty: "recruit", seed: 11 });
    while (!state.over) {
        const open = state.targets.find((t) => t.phase === "open" && t.kind === "valid");
        stepGame(state, open ? [{ x: open.x, y: open.y - open.headDy }] : []);
    }
    return encodeRun(runFromGame(state));
}

/** A Recruit session with no shot: nothing for the server check to refuse. */
const calmCode = () => encodeRun({ difficulty: "recruit", seed: 3, shots: [], name: "" });

/** Browser storage of the game holding one Recruit best. */
async function storeBest(page: Page, code: string) {
    const saved = { best: { recruit: { score: 900, code, submitted: false, board: BOARD_ID } }, identity: "" };
    await page.addInitScript(
        ([key, value]) => localStorage.setItem(key, value),
        [LS_SAGE_RANGE, JSON.stringify(saved)],
    );
}

/** After a screen change, the difficulty picker heading sits fully below the site sticky header. */
async function expectPickerBelowHeader(page: Page) {
    await expect(page.locator(".sr")).toHaveAttribute("data-phase", "menu");
    const heading = page.locator(".sr-start .sr-heading").first();
    await expect(heading).toBeInViewport();
    // Polled: the position is read once the page scroll has settled.
    await expect
        .poll(async () => {
            const header = await page.locator(".site-header").boundingBox();
            const box = await heading.boundingBox();
            return box!.y - (header!.y + header!.height);
        })
        .toBeGreaterThanOrEqual(0);
}

test.describe("Sage Range", () => {
    test("desktop: start in training, shoot, pause, resume, then see the results", async ({ page, isMobile }) => {
        test.skip(isMobile, "touch devices get the explanatory screen");
        await page.addInitScript(() => {
            (window as { __SAGE_RANGE_TEST__?: object }).__SAGE_RANGE_TEST__ = {
                seed: 7,
                durationTicks: 120,
                countdownMs: 0,
                pointerLock: false,
            };
        });
        await page.goto(RANGE);
        const game = page.locator(".sr");
        await expect(game).toHaveAttribute("data-phase", "menu");

        // Training (the mode with a pause) is the default for a first visit.
        await expect(page.locator('.sr-mode__option[data-mode="training"]')).toHaveAttribute("aria-checked", "true");
        await page.locator(".sr-difficulty__option").first().click();
        await page.locator(".sr-start__go").click();
        await expect(game).toHaveAttribute("data-phase", "play");
        // During a session the stage covers the site chrome.
        await expect(page.locator(".sr-stage")).toBeVisible();

        const canvas = page.locator(".sr-canvas");
        await canvas.click({ position: { x: 20, y: 300 } });
        await page.keyboard.press("Escape");
        await expect(page.locator(".sr-pause")).toBeVisible();
        await page.keyboard.press("Escape");
        await expect(page.locator(".sr-pause")).toHaveCount(0);

        await expect(game).toHaveAttribute("data-phase", "results", { timeout: 15_000 });
        await expect(page.getByTestId("sr-final-score")).toHaveText(/\d/);
        await expect(page.locator(".sr-submit")).toHaveCount(0);
        // A training session never opens the next level: no "next level" button, a line says how.
        await expect(page.getByTestId("sr-next-level")).toHaveCount(0);
        await expect(page.getByTestId("sr-level-hint")).toBeVisible();
        const back = page.locator(".sr-actions a");
        await expect(back).toHaveAttribute("href", lp(DEFAULT_LOCALE, "/"));

        // The personal best is kept in the browser, under the site's declared key.
        const stored = await page.evaluate((key) => localStorage.getItem(key), LS_SAGE_RANGE);
        expect(stored === null || stored.includes('"best"')).toBe(true);

        // The results live in the address: it is the share link, and Back returns to it.
        await expect(page).toHaveURL(/#r=[A-Za-z0-9_-]+$/);
        const shareUrl = page.url();
        const score = await page.getByTestId("sr-final-score").textContent();

        await page.locator(".sr-actions .sr-btn--primary").click();
        await expect(game).toHaveAttribute("data-phase", "play");
        await page.goBack();
        await expect(game).toHaveAttribute("data-phase", "results");
        await expect(page.getByTestId("sr-final-score")).toHaveText(score as string);

        // Someone else opening the link sees the session, replayed, read-only. (A share code holds
        // no session length: this hooked two-second run replays over a full minute, so its score is
        // not compared here; games/sage-range/core/share.test.ts proves the round trip.)
        const other = await page.context().browser()!.newPage();
        await other.goto(shareUrl);
        await expect(other.locator(".sr")).toHaveAttribute("data-phase", "shared");
        await expect(other.locator(".sr-desktop").getByTestId("sr-final-score")).toHaveText(/\d/);
        await other.close();

        // Change difficulty from the bottom of the results: the start screen is not left under the header.
        await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
        await page.locator(".sr-actions button.sr-btn--ghost").first().click();
        await expectPickerBelowHeader(page);
    });

    test("competitive: Esc abandons the session, nothing is recorded", async ({ page, isMobile }) => {
        test.skip(isMobile, "touch devices get the explanatory screen");
        await page.addInitScript(() => {
            (window as { __SAGE_RANGE_TEST__?: object }).__SAGE_RANGE_TEST__ = {
                seed: 7,
                durationTicks: 600,
                countdownMs: 0,
                pointerLock: false,
            };
        });
        await page.goto(RANGE);
        const game = page.locator(".sr");
        await expect(game).toHaveAttribute("data-phase", "menu");
        await page.locator('.sr-mode__option[data-mode="competitive"]').click();
        await page.locator(".sr-start__go").click();
        await expect(game).toHaveAttribute("data-phase", "play");
        await page.keyboard.press("Escape");
        await expect(game).toHaveAttribute("data-phase", "abandoned");
        await expect(page.locator(".sr-pause")).toHaveCount(0);
        await expect(page).not.toHaveURL(/#r=/);
        // Restart plays the same level again, still competitive.
        await page.locator(".sr-abandoned .sr-btn--primary").click();
        await expect(game).toHaveAttribute("data-phase", "play");
    });

    test("update notice: checked before a session, hidden during it, shown under the header after it", async ({
        page,
        isMobile,
        request,
    }) => {
        test.skip(isMobile, "touch devices get the explanatory screen");
        test.skip(UPDATE_NOTICE !== "banner", "this site does not use the banner mode (UPDATE_NOTICE)");
        const running = (await (await request.get("/version.json")).json()).deployId;
        test.skip(running === "local", "the server was started without DEPLOY_ID: update checks are off");
        // The published deploy is faked: another one, with a newer game. No answer until the test gives it.
        let publish = () => {};
        const published = new Promise<void>((resolve) => (publish = resolve));
        await page.route("**/version.json", async (route) => {
            await published;
            await route.fulfill({ json: { deployId: "other-deploy", modules: { "sage-range": "99.0.0" } } });
        });
        await page.addInitScript(() => {
            (window as { __SAGE_RANGE_TEST__?: object }).__SAGE_RANGE_TEST__ = {
                seed: 7,
                durationTicks: 60,
                countdownMs: 500,
                pointerLock: false,
            };
        });
        await page.goto(RANGE);
        const game = page.locator(".sr");
        const bar = page.locator(".update-bar");
        const checked = page.waitForRequest("**/version.json");
        await page.locator(".sr-start__go").click();
        await checked;
        await expect(game).toHaveAttribute("data-phase", "menu");
        publish();
        await expect(game).toHaveAttribute("data-phase", "play");
        await expect(bar).toHaveCount(0);
        await page.keyboard.press("Escape");
        await expect(page.locator(".sr-pause")).toBeVisible();
        await expect(bar).toHaveCount(0);
        await page.keyboard.press("Escape");
        await expect(game).toHaveAttribute("data-phase", "results", { timeout: 15_000 });
        await expect(bar).toContainText("99.0.0");
        const header = (await page.locator(".site-header").boundingBox())!;
        expect((await bar.boundingBox())!.y).toBeGreaterThanOrEqual(header.y + header.height - 2);
    });

    test("narrow window: back to the range from a shared session lands below the header", async ({
        page,
        isMobile,
    }) => {
        test.skip(isMobile, "touch devices get the explanatory screen");
        await page.setViewportSize({ width: 420, height: 760 });
        await page.goto(`${RANGE}#r=${calmCode()}`);
        await expect(page.locator(".sr")).toHaveAttribute("data-phase", "shared");
        await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
        await page.locator(".sr-desktop .sr-actions button.sr-btn--ghost").first().click();
        await expectPickerBelowHeader(page);
    });

    test("keyboard: a radio group is one Tab stop, arrow keys move and select", async ({ page, isMobile }) => {
        test.skip(isMobile, "touch devices get the explanatory screen");
        await page.goto(RANGE);
        await expect(page.locator(".sr")).toHaveAttribute("data-phase", "menu");
        // Crosshair styles on the start screen; a fresh browser has the default (the first one).
        const styles = page.locator(".sr-settings__styles [role=radio]");
        await expect(styles.first()).toHaveAttribute("aria-checked", "true");
        // Only the checked option is in the Tab order.
        await expect(page.locator('.sr-settings__styles [tabindex="0"]')).toHaveCount(1);
        await styles.first().focus();
        await page.keyboard.press("ArrowRight");
        await expect(styles.nth(1)).toHaveAttribute("aria-checked", "true");
        await expect(styles.nth(1)).toBeFocused();
        await expect(styles.nth(1)).toHaveAttribute("tabindex", "0");
        // Wraps around backwards, then Home goes back to the first.
        await page.keyboard.press("ArrowLeft");
        await page.keyboard.press("ArrowLeft");
        await expect(styles.last()).toHaveAttribute("aria-checked", "true");
        await page.keyboard.press("Home");
        await expect(styles.first()).toHaveAttribute("aria-checked", "true");
        await expect(styles.first()).toBeFocused();
    });

    test("touch: an explanatory screen instead of a shrunk game", async ({ page, isMobile }) => {
        test.skip(!isMobile, "desktop flow covered above");
        await page.goto(RANGE);
        await expect(page.locator(".sr-mobile")).toBeVisible();
        await expect(page.locator(".sr-start__go")).toBeHidden();
    });

    test("leaderboard API answers and refuses a forged session", async ({ request }) => {
        const boards = await request.get("/api/range/scores");
        expect([200, 503]).toContain(boards.status());
        const forged = await request.post("/api/range/scores", {
            data: {
                version: 3,
                difficulty: "elite",
                seed: 1,
                identity: "https://steamcommunity.com/id/ace",
                shots: [
                    [0, 1, 1],
                    [1, 1, 1],
                ],
            },
        });
        expect(forged.status()).toBe(400);
    });

    test("a stored best faster than human is dropped, never offered to the board", async ({ page, isMobile }) => {
        test.skip(isMobile, "touch devices get the explanatory screen");
        await storeBest(page, botCode());
        await page.goto(RANGE);
        await expect(page.locator(".sr")).toHaveAttribute("data-phase", "menu");
        await expect(page.getByTestId("sr-best")).toHaveClass(/sr-best--none/);
        await expect(page.locator(".sr-best__actions")).toHaveCount(0);
    });

    test("a session the server refuses gets its own message, not the retry one", async ({ page, isMobile }) => {
        test.skip(isMobile, "touch devices get the explanatory screen");
        await storeBest(page, calmCode());
        let answer = "rejected";
        await page.route("**/api/range/scores", (route) =>
            route.request().method() === "POST"
                ? route.fulfill({ status: 400, json: { status: "error", error: answer } })
                : route.fulfill({ json: { status: "ok", boards: { recruit: [], regular: [], elite: [] } } }),
        );
        await page.goto(RANGE);
        await page.locator(".sr-best__actions .sr-btn--primary").click();
        await page.locator(".sr-submit input").fill("https://steamcommunity.com/id/ace");
        await page.locator(".sr-submit button[type=submit]").click();
        const error = page.locator(".sr-submit .sr-error");
        await expect(error).toBeVisible();
        const rejected = await error.textContent();

        answer = "unavailable";
        await page.locator(".sr-submit button[type=submit]").click();
        await expect(error).not.toHaveText(rejected as string);
    });
});
