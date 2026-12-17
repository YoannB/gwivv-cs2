// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";

// Root layout metadata (app/layout.tsx) with and without GOOGLE_SITE_VERIFICATION
// (docs/articles.md → Search Console verification). The env is read once per module load.

// The layout component is not rendered here: only its request-bound locale helper is stubbed.
vi.mock("next-intl/server", () => ({ getLocale: async () => "en" }));
// lib/seo.ts reads the localized routing (next-intl navigation, not loadable under Vitest).
vi.mock("@/i18n/routing", () => ({ routing: { locales: ["en"], defaultLocale: "en" }, getPathname: () => "/" }));
// The site's display fonts (next/font/google) are a build-time transform, not callable under Vitest.
vi.mock("next/font/google", () => {
    const font = () => ({ className: "", variable: "", style: { fontFamily: "" } });
    return { Barlow_Condensed: font, Permanent_Marker: font };
});
async function rootMetadata(token: string | undefined) {
    vi.resetModules();
    vi.stubEnv("GOOGLE_SITE_VERIFICATION", token);
    const { metadata } = await import("@/app/layout");
    return metadata as Record<string, unknown>;
}

afterEach(() => {
    vi.unstubAllEnvs();
});

describe("root layout metadata — Search Console verification", () => {
    it("a token (trimmed) => verification.google on every page", async () => {
        const metadata = await rootMetadata("  token-123  ");
        expect(metadata.verification).toEqual({ google: "token-123" });
        expect(metadata.metadataBase).toBeInstanceOf(URL);
    });
    it.each([[undefined], [""], ["   "]])("missing or blank => no verification (%j)", async (token) => {
        expect(await rootMetadata(token)).not.toHaveProperty("verification");
    });
});
