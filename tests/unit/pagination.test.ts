// @vitest-environment node
import {
    DEFAULT_PAGE_SIZE,
    firstPageRedirect,
    pageCount,
    pageSegments,
    paginate,
    parsePageParam,
    parsePageSizeOverride,
    validatePageSize,
} from "@/lib/articles/pagination";
import { PATHNAMES } from "@/i18n/pathnames";
import { describe, expect, it } from "vitest";

describe("validatePageSize", () => {
    it("accepts an absent value and integers >= 1", () => {
        expect(() => validatePageSize(undefined, "x")).not.toThrow();
        expect(() => validatePageSize(1, "x")).not.toThrow();
        expect(() => validatePageSize(DEFAULT_PAGE_SIZE, "x")).not.toThrow();
    });

    it.each([0, -3, 2.5, Number.NaN, "10", null])("rejects %s", (value) => {
        expect(() => validatePageSize(value, 'collection "a"')).toThrow(
            /collection "a": pageSize must be an integer >= 1/,
        );
    });
});

describe("parsePageSizeOverride (COLLECTION_PAGE_SIZE)", () => {
    it("absent or empty: no override", () => {
        expect(parsePageSizeOverride(undefined)).toBeUndefined();
        expect(parsePageSizeOverride("")).toBeUndefined();
    });

    it("an integer >= 1", () => {
        expect(parsePageSizeOverride("1")).toBe(1);
        expect(parsePageSizeOverride("25")).toBe(25);
    });

    it.each(["0", "01", "-1", "1.5", "ten"])("rejects %s", (raw) => {
        expect(() => parsePageSizeOverride(raw)).toThrow(/COLLECTION_PAGE_SIZE/);
    });
});

describe("parsePageParam", () => {
    it("pages >= 2 in canonical form", () => {
        expect(parsePageParam("2")).toBe(2);
        expect(parsePageParam("10")).toBe(10);
    });

    it.each(["1", "0", "02", "-2", "2.0", "abc", "", " 2", "99999999999999999999"])("rejects %j", (raw) => {
        expect(parsePageParam(raw)).toBeNull();
    });
});

describe("pageCount", () => {
    it("rounds up, with at least one page", () => {
        expect(pageCount(0, 10)).toBe(1);
        expect(pageCount(10, 10)).toBe(1);
        expect(pageCount(11, 10)).toBe(2);
        expect(pageCount(25, 10)).toBe(3);
    });
});

describe("paginate", () => {
    const items = Array.from({ length: 25 }, (_, i) => i);

    it("first page: no prev, next = 2", () => {
        expect(paginate(items, 1, 10)).toEqual({
            items: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
            page: 1,
            total: 3,
            prev: null,
            next: 2,
        });
    });

    it("middle page", () => {
        expect(paginate(items, 2, 10)).toMatchObject({
            items: [10, 11, 12, 13, 14, 15, 16, 17, 18, 19],
            prev: 1,
            next: 3,
        });
    });

    it("last page holds the remainder, no next", () => {
        expect(paginate(items, 3, 10)).toMatchObject({ items: [20, 21, 22, 23, 24], prev: 2, next: null });
    });

    it("an exact multiple has no empty last page", () => {
        expect(paginate(items.slice(0, 20), 3, 10)).toBeNull();
    });

    it("an empty list has its page 1 (empty), nothing else", () => {
        expect(paginate([], 1, 10)).toEqual({ items: [], page: 1, total: 1, prev: null, next: null });
        expect(paginate([], 2, 10)).toBeNull();
    });

    it("out of range: null", () => {
        expect(paginate(items, 0, 10)).toBeNull();
        expect(paginate(items, 4, 10)).toBeNull();
    });
});

describe("pageSegments", () => {
    it("collects the localized segment before [n] of every page route", () => {
        expect(pageSegments(PATHNAMES)).toEqual(new Set(["page", "pagina", "seite"]));
    });

    it("accepts a single-path route and ignores the others", () => {
        expect(pageSegments({ "/": "/", "/page/[n]": "/page/[n]", "/a/[slug]": "/a/[slug]" })).toEqual(
            new Set(["page"]),
        );
    });
});

describe("firstPageRedirect", () => {
    const segments = new Set(["page", "pagina"]);

    it("strips the page segment and the 1", () => {
        expect(firstPageRedirect("/articles/page/1", segments)).toBe("/articles");
        expect(firstPageRedirect("/es/articulos/pagina/1/", segments)).toBe("/es/articulos");
    });

    it("a root listing goes to /", () => {
        expect(firstPageRedirect("/page/1", segments)).toBe("/");
    });

    it("leaves any other path alone", () => {
        expect(firstPageRedirect("/articles/page/2", segments)).toBeNull();
        expect(firstPageRedirect("/articles/page/10", segments)).toBeNull();
        expect(firstPageRedirect("/articles/other/1", segments)).toBeNull();
        expect(firstPageRedirect("/articles", segments)).toBeNull();
    });
});
