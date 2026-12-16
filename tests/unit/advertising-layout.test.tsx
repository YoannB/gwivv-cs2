import { PageShell } from "@/components/layout/PageShell";
import { AdSlot } from "@/components/ui/AdSlot";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Mutable stand-ins for the two ad switches (read at render through live bindings).
const site = vi.hoisted(() => ({
    advertisingLayout: true,
    adsEnabled: false,
    pageWidth: "default" as "default" | "wide",
}));
vi.mock("@/constants/site", async (importOriginal) => {
    const actual = await importOriginal<Record<string, unknown>>();
    return {
        ...actual,
        get ADVERTISING_LAYOUT() {
            return site.advertisingLayout;
        },
        get ADS_ENABLED() {
            return site.adsEnabled;
        },
        get PAGE_WIDTH() {
            return site.pageWidth;
        },
    };
});

// The components/ui barrel reaches next-intl navigation (not resolvable under Vitest): stub it.
vi.mock("@/i18n/routing", () => ({
    Link: ({ children }: { children: unknown }) => children,
    usePathname: () => "/",
    useRouter: () => ({ replace: () => undefined }),
    getPathname: () => "/",
    routing: { locales: ["en"], defaultLocale: "en" },
}));

beforeEach(() => {
    site.advertisingLayout = true;
    site.adsEnabled = false;
    site.pageWidth = "default";
    vi.stubEnv("NODE_ENV", "development");
});
afterEach(() => {
    vi.unstubAllEnvs();
});

describe("PageShell", () => {
    it("advertising layout: two rails around the single container", () => {
        const html = renderToStaticMarkup(<PageShell>content</PageShell>);
        expect(html).toContain('class="page-shell"');
        expect(html.match(/page-shell__rail /g)).toHaveLength(2);
        expect(html.match(/class="container"/g)).toHaveLength(1);
        expect(html).toContain("rail-left");
        expect(html).toContain("rail-right");
    });

    it("advertising layout ignores PAGE_WIDTH", () => {
        site.pageWidth = "wide";
        const html = renderToStaticMarkup(<PageShell>content</PageShell>);
        expect(html).toContain('class="page-shell"');
        expect(html).not.toContain("page-shell--wide");
    });

    it('no advertising layout, PAGE_WIDTH "default": the ~912px column only, no grid, no rail, no slot', () => {
        site.advertisingLayout = false;
        const html = renderToStaticMarkup(<PageShell>content</PageShell>);
        expect(html).toBe('<div class="container page-shell--default">content</div>');
    });

    it('no advertising layout, PAGE_WIDTH "wide": the full container, no grid, no rail, no slot', () => {
        site.advertisingLayout = false;
        site.pageWidth = "wide";
        const html = renderToStaticMarkup(<PageShell>content</PageShell>);
        expect(html).toBe('<div class="container page-shell--wide">content</div>');
    });
});

describe("AdSlot", () => {
    const render = (label?: string) => renderToStaticMarkup(<AdSlot w={728} h={90} label={label} />);

    it("development placeholder with its size and label", () => {
        const html = render("seo-top");
        expect(html).toContain('class="ad-slot"');
        expect(html).toContain("728×90");
        expect(html).toContain('aria-label="Espace publicitaire seo-top"');
    });

    it("development placeholder without a label", () => {
        expect(render()).toContain('aria-label="Espace publicitaire"');
    });

    it("no advertising layout renders nothing, even in development", () => {
        site.advertisingLayout = false;
        expect(render("seo-top")).toBe("");
    });

    it("ads enabled (layout + client id) renders nothing until real tags are wired", () => {
        site.adsEnabled = true;
        expect(render("seo-top")).toBe("");
    });

    it("production renders no placeholder", () => {
        vi.stubEnv("NODE_ENV", "production");
        expect(render("seo-top")).toBe("");
    });
});
