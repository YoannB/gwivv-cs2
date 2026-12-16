import { expect, test, type Page } from "@playwright/test";
import { SPLASH } from "../../constants/site";
import { localized } from "./support/pathnames";

// Production `*.netlify.app` injects a promotional comment (plus line breaks) into <head>, right
// after <meta charSet>, never on deploy previews. React never renders such nodes in <head>: left in
// place they fail hydration (minified #418), React discards the server HTML and client-renders the
// whole document. The boot script removes them before hydration (docs/architecture.md →
// Boot-script placement). This spec replays the exact production injection on a non-home page.

const META_CHARSET = '<meta charSet="utf-8"/>';
const NETLIFY_COMMENT =
    "\n<!-- This site is hosted on Netlify. Anyone can build and deploy a site\n" +
    "     like this one for free: https://netlify.new/?utm_campaign=loops&utm_source=ai-legible&utm_medium=owned&utm_content=comment\n" +
    "     Netlify hosting facts for this site: static/SSR served via Netlify Edge. -->";

const PATH = localized("fr", "/legal");

async function injectHostComment(page: Page) {
    await page.route(
        (url) => url.pathname === PATH,
        async (route) => {
            if (route.request().resourceType() !== "document") return route.continue();
            const response = await route.fetch();
            const html = await response.text();
            expect(html).toContain(META_CHARSET);
            const headers = { ...response.headers() };
            delete headers["content-encoding"]; // route.fetch() already decoded the body
            delete headers["content-length"];
            await route.fulfill({
                response,
                headers,
                body: html.replace(META_CHARSET, META_CHARSET + NETLIFY_COMMENT),
            });
        },
    );
}

test.describe("Host-injected <head> comment (Netlify production)", () => {
    test("the server DOM is hydrated, not discarded, and no hydration error is reported", async ({ page }) => {
        const errors: string[] = [];
        page.on("console", (message) => {
            if (message.type() === "error") errors.push(message.text());
        });
        page.on("pageerror", (error) => errors.push(error.message));

        // Tag the parser-inserted <main> with an expando (not an attribute: no markup change). A
        // client re-render after a failed hydration replaces it with an untagged node.
        await page.addInitScript(() => {
            new MutationObserver((_records, observer) => {
                const main = document.querySelector("main");
                if (!main) return;
                (main as unknown as Record<string, boolean>).__axonsServerNode = true;
                observer.disconnect();
            }).observe(document, { childList: true, subtree: true });
        });
        await injectHostComment(page);

        await page.goto(PATH);
        await page.waitForLoadState("load");
        if (SPLASH.enabled) await expect(page.locator("#app-splash")).toHaveClass(/is-leaving/);
        // Short window for a late recoverable-error report.
        await page.waitForTimeout(1_000);

        expect(errors.filter((text) => /418|hydrat/i.test(text))).toEqual([]);
        const dom = await page.evaluate(() => ({
            serverMain: Boolean(
                (document.querySelector("main") as unknown as Record<string, boolean> | null)?.__axonsServerNode,
            ),
            firstBodyChild: document.body.firstElementChild?.tagName,
            headComments: Array.from(document.head.childNodes).filter((n) => n.nodeType === Node.COMMENT_NODE).length,
        }));
        expect(dom.serverMain).toBe(true);
        expect(dom.firstBodyChild).not.toBe("SCRIPT");
        expect(dom.headComments).toBe(0);
    });
});
