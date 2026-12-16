// @vitest-environment node
import { switchTarget } from "@/lib/locale-switch";
import { describe, expect, it } from "vitest";

describe("switchTarget", () => {
    it("keeps the logical key of a static route (routing translates it)", () => {
        expect(switchTarget("/privacy", null)).toEqual({ pathname: "/privacy" });
    });

    it("takes the translated param from the target locale's hreflang alternate", () => {
        expect(switchTarget("/articles/[slug]", "https://example.com/fr/articles/ecrire-un-article")).toEqual({
            pathname: "/articles/[slug]",
            params: { slug: "ecrire-un-article" },
        });
    });

    it("decodes an encoded segment", () => {
        expect(switchTarget("/articles/[slug]", "https://example.com/de/artikel/%C3%BCber")).toEqual({
            pathname: "/articles/[slug]",
            params: { slug: "über" },
        });
    });

    it("without alternate (no translation), goes up to the parent route", () => {
        expect(switchTarget("/articles/[slug]", null)).toEqual({ pathname: "/articles" });
    });

    it("alternate without a usable segment: parent route", () => {
        expect(switchTarget("/articles/[slug]", "https://example.com/")).toEqual({ pathname: "/articles" });
    });

    it("param at the root: the parent is home", () => {
        expect(switchTarget("/[slug]", null)).toEqual({ pathname: "/" });
    });

    it("non-terminal dynamic route (unsupported): home", () => {
        expect(switchTarget("/[category]/list", "https://example.com/fr/x/list")).toEqual({ pathname: "/" });
    });

    it("a listing page route keeps the number of the current URL (same in every locale)", () => {
        expect(switchTarget("/articles/page/[n]", "https://example.com/fr/articles", "/fr/articles/page/3")).toEqual({
            pathname: "/articles/page/[n]",
            params: { n: "3" },
        });
    });

    it("a listing page route without a current URL: the listing", () => {
        expect(switchTarget("/articles/page/[n]", null)).toEqual({ pathname: "/articles" });
        expect(switchTarget("/page/[n]", null, "/")).toEqual({ pathname: "/" });
    });
});
