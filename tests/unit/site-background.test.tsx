import { SiteBackground } from "@/components/layout/SiteBackground";
import { Band } from "@/components/ui/Band";
import type { SiteBackground as SiteBackgroundConfig } from "@/lib/flags";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Mutable stand-ins for the build-inlined layout settings (read at render through live bindings).
const site = vi.hoisted(() => ({
    advertisingLayout: false,
    pageWidth: "wide" as "default" | "wide",
    background: null as SiteBackgroundConfig | null,
}));
vi.mock("@/constants/site", async (importOriginal) => {
    const actual = await importOriginal<Record<string, unknown>>();
    return {
        ...actual,
        get ADVERTISING_LAYOUT() {
            return site.advertisingLayout;
        },
        get PAGE_WIDTH() {
            return site.pageWidth;
        },
        get SITE_BACKGROUND() {
            return site.background;
        },
    };
});

beforeEach(() => {
    site.advertisingLayout = false;
    site.pageWidth = "wide";
    site.background = { default: "/backgrounds/site-16x10.webp" };
});

describe("SiteBackground", () => {
    it("no background declared: nothing", () => {
        site.background = null;
        expect(renderToStaticMarkup(<SiteBackground />)).toBe("");
    });

    it("advertising layout: nothing (ignored, like PAGE_WIDTH)", () => {
        site.advertisingLayout = true;
        expect(renderToStaticMarkup(<SiteBackground />)).toBe("");
    });

    it('PAGE_WIDTH "default": nothing', () => {
        site.pageWidth = "default";
        expect(renderToStaticMarkup(<SiteBackground />)).toBe("");
    });

    it("default variant only: dark theme only, decorative", () => {
        expect(renderToStaticMarkup(<SiteBackground />)).toBe(
            '<div class="site-bg site-bg--dark-only" aria-hidden="true" style="--site-bg-default:url(&quot;/backgrounds/site-16x10.webp&quot;)"></div>',
        );
    });

    it("every variant, kept in the light theme", () => {
        site.background = {
            default: "/backgrounds/a.webp",
            wide: "/backgrounds/b.webp",
            portrait: "/backgrounds/c.webp",
            portraitPosition: "center bottom",
            light: true,
        };
        const html = renderToStaticMarkup(<SiteBackground />);
        expect(html).toContain('class="site-bg"');
        expect(html).toContain("--site-bg-wide:url(&quot;/backgrounds/b.webp&quot;)");
        expect(html).toContain("--site-bg-portrait:url(&quot;/backgrounds/c.webp&quot;)");
        expect(html).toContain("--site-bg-portrait-position:center bottom");
    });
});

describe("Band", () => {
    it("defaults: top + bottom fades, no shade, centered picture", () => {
        const html = renderToStaticMarkup(<Band image="/images/band.webp">copy</Band>);
        expect(html).toBe(
            '<section class="band band--fade-top band--fade-bottom band--shade-none band--mobile-shade-none" style="--band-image:url(&quot;/images/band.webp&quot;);--band-position:center;--band-position-mobile:center">copy</section>',
        );
    });

    it("copy on the left: fades towards it, shade, mobile crop, section attributes", () => {
        const html = renderToStaticMarkup(
            <Band
                image="/images/band.webp"
                fade={["top", "bottom", "left"]}
                shade="left"
                position="right center"
                mobilePosition="70% center"
                id="range"
                className="range-teaser"
                ariaLabelledby="range-title"
            >
                copy
            </Band>,
        );
        expect(html).toContain('id="range"');
        expect(html).toContain('aria-labelledby="range-title"');
        expect(html).toContain(
            'class="band band--fade-top band--fade-bottom band--fade-left band--shade-left band--mobile-shade-bottom range-teaser"',
        );
        expect(html).toContain("--band-position:right center;--band-position-mobile:70% center");
    });

    it("explicit mobile shade wins", () => {
        const html = renderToStaticMarkup(
            <Band image="/images/band.webp" shade="right" mobileShade="full">
                copy
            </Band>,
        );
        expect(html).toContain("band--shade-right band--mobile-shade-full");
    });

    it("a bad image path or position fails the render (the build)", () => {
        expect(() => renderToStaticMarkup(<Band image='/x.webp")'>copy</Band>)).toThrow(/Invalid Band image/);
        expect(() =>
            renderToStaticMarkup(
                <Band image="/x.webp" position="center; color: red">
                    copy
                </Band>,
            ),
        ).toThrow(/Invalid Band position/);
    });
});
