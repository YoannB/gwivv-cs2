import type { Locator } from "@playwright/test";

/**
 * Is the element really seen by the visitor: its center hits it (or a descendant) on screen?
 * `toBeVisible()` alone ignores what is painted on top: a full-screen overlay (the splash) leaves
 * the content "visible" for Playwright while the visitor only sees the overlay.
 */
export async function isUncovered(locator: Locator): Promise<boolean> {
    await locator.scrollIntoViewIfNeeded();
    return locator.evaluate((el) => {
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) return false;
        const hit = document.elementFromPoint(r.left + r.width / 2, r.top + Math.min(r.height / 2, 10));
        return hit !== null && (hit === el || el.contains(hit));
    });
}
