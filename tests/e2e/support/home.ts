import { expect, type Page } from "@playwright/test";

export function header(page: Page) {
    return page.getByRole("banner");
}

export function cookieBanner(page: Page) {
    return page.locator("[data-cookie-banner]");
}

export function acceptCookiesButton(page: Page) {
    return cookieBanner(page).getByRole("button", { name: /Accept/i });
}

export function themeToggle(page: Page) {
    return header(page).locator(".theme-toggle");
}

export function languageButton(page: Page) {
    return header(page).locator(".lang__btn");
}

export function languageOption(page: Page, name: string) {
    return header(page).locator(".lang__opt", { hasText: name });
}

/**
 * Shows the main nav. Below 900px it lives in the burger menu, closed (`display: none`, so out of
 * the accessibility tree) on load and again after every link click: open it when collapsed. The
 * click is retried until React has hydrated the burger (a click before hydration does nothing).
 */
export async function showMainNav(page: Page) {
    const toggle = header(page).getByRole("button", { name: "Menu", exact: true });
    if (!(await toggle.isVisible())) return;
    await expect(async () => {
        if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
        await expect(toggle).toHaveAttribute("aria-expanded", "true", { timeout: 1000 });
    }).toPass();
}
