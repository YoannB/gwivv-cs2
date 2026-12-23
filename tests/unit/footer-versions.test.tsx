import type { SiteVersionDisplay } from "@/constants/site";
import { AXONS_URL, AXONS_VERSION } from "@/lib/axons";
import messages from "@/messages/en.json";
import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

// Footer version and credit (docs/architecture.md → Versions). Only the site settings vary; the
// localized Link (next-intl navigation, not loadable under Vitest) and the consent store are stubbed.
vi.mock("@/i18n/routing", () => ({ Link: ({ children }: { children: ReactNode }) => <a>{children}</a> }));
vi.mock("@/components/ui", () => ({ Logo: () => null, NavPending: () => null }));
vi.mock("@/hooks/use-consent", () => ({ useCookieConsent: () => ({ reopen: () => {} }) }));

async function footer(settings: { version?: string; display: SiteVersionDisplay; credit?: boolean }) {
    vi.resetModules();
    vi.doMock("@/constants/site", async (original) => ({
        ...(await original<typeof import("@/constants/site")>()),
        SITE_VERSION: settings.version ?? "1.2.3",
        SITE_VERSION_DISPLAY: settings.display,
        MADE_WITH_AXONS: settings.credit ?? false,
    }));
    const { Footer } = await import("@/components/layout/Footer");
    const root = document.createElement("div");
    root.innerHTML = renderToStaticMarkup(
        <NextIntlClientProvider locale="en" messages={messages} timeZone="UTC">
            <Footer />
        </NextIntlClientProvider>,
    );
    return root;
}

afterEach(() => {
    vi.doUnmock("@/constants/site");
});

describe("Footer — site version", () => {
    it("links the version when href is set", async () => {
        const root = await footer({ display: { enabled: true, href: "https://example.com/notes" } });
        const link = root.querySelector('a[href="https://example.com/notes"]');
        expect(link?.textContent).toBe("Version 1.2.3");
    });
    it("is plain text without href", async () => {
        const root = await footer({ display: { enabled: true, href: null } });
        expect(root.textContent).toContain("Version 1.2.3");
        expect([...root.querySelectorAll("a")].some((a) => a.textContent?.includes("1.2.3"))).toBe(false);
    });
    it.each([
        ["disabled", { display: { enabled: false, href: null } }],
        ["unknown version", { version: "", display: { enabled: true, href: null } }],
    ])("shows nothing: %s", async (_name, settings) => {
        expect((await footer(settings)).textContent).not.toContain("Version");
    });
});

describe("Footer — Made with Axons", () => {
    const display = { enabled: false, href: null };
    it("is absent when off", async () => {
        expect((await footer({ display })).textContent).not.toContain("Made with");
    });
    it("links to the Axons repository, without the version", async () => {
        const root = await footer({ display, credit: true });
        const links = [...root.querySelectorAll(`a[href="${AXONS_URL}"]`)];
        expect(links.some((a) => a.textContent === "Axons")).toBe(true);
        expect(root.textContent).toContain("Made with Axons");
        expect(root.textContent).not.toContain(AXONS_VERSION);
    });
});
