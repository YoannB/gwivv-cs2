// @vitest-environment node
import {
    isAdsEnabled,
    isAiEnabled,
    isConsentRequired,
    isSiteBackgroundOn,
    parseSiteVerification,
    validateBackgroundPosition,
    validateImagePath,
    validatePageWidth,
    validateSiteBackground,
} from "@/lib/flags";
import { describe, expect, it } from "vitest";

describe("isAiEnabled", () => {
    it("key seen at build time and positive limit => enabled", () => {
        expect(isAiEnabled("true", 3)).toBe(true);
    });
    it.each([
        ["false", 3],
        [undefined, 3],
        ["TRUE", 3],
        ["true", 0],
        ["true", -1],
    ] as const)("otherwise disabled (%j, %j)", (flag, limit) => {
        expect(isAiEnabled(flag, limit)).toBe(false);
    });
});

describe("isAdsEnabled", () => {
    it("advertising layout and a client id => enabled", () => {
        expect(isAdsEnabled(true, "ca-pub-123")).toBe(true);
    });
    it.each([
        [true, ""],
        [true, "   "],
        [true, undefined],
        [false, "ca-pub-123"],
        [false, undefined],
    ] as const)("otherwise disabled (layout %j, client id %j)", (layout, clientId) => {
        expect(isAdsEnabled(layout, clientId)).toBe(false);
    });
});

describe("isConsentRequired", () => {
    it("no tracker configured => no banner", () => {
        expect(isConsentRequired({ gtmId: "", adsEnabled: false })).toBe(false);
        expect(isConsentRequired({ gtmId: "   ", adsEnabled: false })).toBe(false);
    });
    it("a GTM id => banner", () => {
        expect(isConsentRequired({ gtmId: "GTM-ABC123", adsEnabled: false })).toBe(true);
    });
    it("ads enabled => banner", () => {
        expect(isConsentRequired({ gtmId: "", adsEnabled: true })).toBe(true);
    });
    it("third-party comments active => banner", () => {
        expect(isConsentRequired({ gtmId: "", adsEnabled: false, commentsEnabled: true })).toBe(true);
        expect(isConsentRequired({ gtmId: "", adsEnabled: false, commentsEnabled: false })).toBe(false);
    });
});

describe("validatePageWidth", () => {
    it.each(["default", "wide"])("accepts %j", (value) => {
        expect(validatePageWidth(value)).toBe(value);
    });
    it.each(["", "Wide", "full", undefined, 912])("throws on %j (fail-fast at build)", (value) => {
        expect(() => validatePageWidth(value)).toThrow(/Invalid PAGE_WIDTH/);
    });
});

describe("validateImagePath", () => {
    it.each(["/backgrounds/site.webp", "/images/a-b_c.AVIF", "/x.jpg", "/x.jpeg", "/x.png", "/x.svg"])(
        "accepts %j",
        (value) => {
            expect(validateImagePath(value, "X")).toBe(value);
        },
    );
    it.each([
        "backgrounds/site.webp",
        "//cdn.example.com/x.webp",
        "https://example.com/x.webp",
        "/x.gif",
        '/x".webp',
        "/x'.webp",
        "/x).webp",
        "/a b.webp",
        "/a\\b.webp",
        "",
        undefined,
        42,
    ])("throws on %j", (value) => {
        expect(() => validateImagePath(value, "X")).toThrow(/Invalid X/);
    });
});

describe("validateBackgroundPosition", () => {
    it.each(["center", "center bottom", "70% center", "right 10px top -2.5rem"])("accepts %j", (value) => {
        expect(validateBackgroundPosition(value, "P")).toBe(value);
    });
    it.each(["", "   ", "center; color: red", "url(x)", '"center"', undefined, 3])("throws on %j", (value) => {
        expect(() => validateBackgroundPosition(value, "P")).toThrow(/Invalid P/);
    });
});

describe("validateSiteBackground", () => {
    const full = {
        default: "/backgrounds/a.webp",
        wide: "/backgrounds/b.webp",
        portrait: "/backgrounds/c.webp",
        portraitPosition: "center bottom",
        light: true,
    };
    it("null is no background, whatever the width", () => {
        expect(validateSiteBackground(null, "default")).toBeNull();
        expect(validateSiteBackground(null, "wide")).toBeNull();
    });
    it("accepts a minimal and a full background in the wide mode", () => {
        expect(validateSiteBackground({ default: "/a.webp" }, "wide")).toEqual({ default: "/a.webp" });
        expect(validateSiteBackground(full, "wide")).toBe(full);
    });
    it('throws when PAGE_WIDTH is not "wide"', () => {
        expect(() => validateSiteBackground(full, "default")).toThrow(/needs PAGE_WIDTH "wide"/);
    });
    it.each([
        [{ ...full, default: "a.webp" }, /SITE_BACKGROUND\.default/],
        [{ ...full, wide: "/b.gif" }, /SITE_BACKGROUND\.wide/],
        [{ ...full, portrait: "/c.webp)" }, /SITE_BACKGROUND\.portrait/],
        [{ ...full, portraitPosition: "bottom;" }, /SITE_BACKGROUND\.portraitPosition/],
    ])("throws on a bad field (%#)", (value, message) => {
        expect(() => validateSiteBackground(value, "wide")).toThrow(message);
    });
});

describe("isSiteBackgroundOn", () => {
    const bg = { default: "/a.webp" };
    it("on only without ads, in the wide mode, with a background", () => {
        expect(isSiteBackgroundOn(false, "wide", bg)).toBe(true);
        expect(isSiteBackgroundOn(true, "wide", bg)).toBe(false);
        expect(isSiteBackgroundOn(false, "default", bg)).toBe(false);
        expect(isSiteBackgroundOn(false, "wide", null)).toBe(false);
    });
});

describe("parseSiteVerification", () => {
    it.each([[undefined], [""], ["   "], ["\t\n"]])("missing or blank => no token (%j)", (value) => {
        expect(parseSiteVerification(value)).toBe("");
    });
    it("a token is trimmed", () => {
        expect(parseSiteVerification("  abc-DEF_123  ")).toBe("abc-DEF_123");
        expect(parseSiteVerification("abc-DEF_123")).toBe("abc-DEF_123");
    });
});
