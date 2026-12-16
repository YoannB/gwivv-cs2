// @vitest-environment node
import { readFrontMatter, scalarField, splitFrontMatter } from "@/lib/frontmatter";
import { describe, expect, it } from "vitest";

describe("splitFrontMatter", () => {
    it("splits the YAML front matter from the body (body trimmed)", () => {
        expect(splitFrontMatter("---\na: 1\n---\n\n# Hi\n\n", "f")).toEqual({ data: { a: 1 }, body: "# Hi" });
    });

    it("tolerates the BOM, CRLF line endings and leading blank lines", () => {
        expect(splitFrontMatter("﻿\n\n---\r\na: x\r\n---\r\nBody", "f")).toEqual({
            data: { a: "x" },
            body: "Body",
        });
    });

    it("keeps an inner --- of the body (first closing delimiter wins)", () => {
        expect(splitFrontMatter("---\na: 1\n---\nintro\n---\nend", "f").body).toBe("intro\n---\nend");
    });

    it("returns null data for an empty front matter", () => {
        expect(splitFrontMatter("---\n---\nBody", "f")).toEqual({ data: null, body: "Body" });
    });

    it("rejects a file without an opening --- (label first)", () => {
        expect(() => splitFrontMatter("a: 1\n---\nBody", "Article x/en.md")).toThrow(
            /^Article x\/en\.md: YAML front matter missing/,
        );
    });

    it("rejects an empty file", () => {
        expect(() => splitFrontMatter("", "f")).toThrow(/YAML front matter missing/);
    });

    it("rejects an unclosed front matter", () => {
        expect(() => splitFrontMatter("---\na: 1\nBody", "f")).toThrow(/not closed/);
    });

    it("wraps a YAML syntax error with the label", () => {
        expect(() => splitFrontMatter("---\ndescription: Step 1: read\n---\nb", "Invalid skill")).toThrow(
            /^Invalid skill: invalid YAML front matter \(/,
        );
    });

    it("reads ' #' as a YAML comment", () => {
        expect(splitFrontMatter("---\nname: a #b\n---\n", "f").data).toEqual({ name: "a" });
    });

    it("rejects a tab used for indentation", () => {
        expect(() => splitFrontMatter("---\nmetadata:\n\tmodel: x\n---\n", "f")).toThrow(/invalid YAML/);
    });
});

describe("readFrontMatter", () => {
    it("returns an object front matter", () => {
        expect(readFrontMatter("---\na: 1\n---\nb", "f")).toEqual({ data: { a: 1 }, body: "b" });
    });

    it.each([
        ["empty", ""],
        ["scalar", "just text"],
        ["list", "- a\n- b"],
    ])("rejects a %s front matter", (_, yaml) => {
        expect(() => readFrontMatter(`---\n${yaml}\n---\nb`, "f")).toThrow(
            /^f: the YAML front matter must be an object/,
        );
    });
});

describe("scalarField", () => {
    const data = { s: "  text  ", blank: "  ", n: 0.5, b: true, nil: null, list: ["a"], obj: { a: 1 } };

    it("trims a string", () => {
        expect(scalarField(data, "s", "f")).toBe("text");
    });
    it("turns a blank string into undefined", () => {
        expect(scalarField(data, "blank", "f")).toBeUndefined();
    });
    it("turns a number into its text", () => {
        expect(scalarField(data, "n", "f")).toBe("0.5");
    });
    it("turns a boolean into its text", () => {
        expect(scalarField(data, "b", "f")).toBe("true");
    });
    it("treats a missing key and null as absent", () => {
        expect(scalarField(data, "missing", "f")).toBeUndefined();
        expect(scalarField(data, "nil", "f")).toBeUndefined();
    });
    it.each(["list", "obj"])("rejects a %s", (key) => {
        expect(() => scalarField(data, key, "Invalid agent")).toThrow(
            `Invalid agent: field "${key}" must be a single value, not a list or an object.`,
        );
    });
});
