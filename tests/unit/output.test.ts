// @vitest-environment node
import {
    MIN_MODEL_MS,
    REQUEST_BUDGET_MS,
    TEXT_OUTPUT,
    checkOutput,
    extractJsonObject,
    modelTimeoutMs,
    parseOutputContract,
} from "@/lib/ai/output";
import { describe, expect, it } from "vitest";

const JSON_CONTRACT = { kind: "json" as const, fields: ["corrected"] };

describe("parseOutputContract", () => {
    it("defaults to text with no field", () => {
        expect(parseOutputContract(undefined, undefined)).toEqual(TEXT_OUTPUT);
    });
    it("accepts an explicit text kind", () => {
        expect(parseOutputContract("text", undefined)).toEqual({ kind: "text", fields: [] });
    });
    it("accepts json without fields", () => {
        expect(parseOutputContract("json", undefined)).toEqual({ kind: "json", fields: [] });
    });
    it("splits, trims and drops empty field names", () => {
        expect(parseOutputContract("json", " corrected , ,notes ")).toEqual({
            kind: "json",
            fields: ["corrected", "notes"],
        });
    });
    it("rejects an unknown kind", () => {
        expect(() => parseOutputContract("xml", undefined)).toThrow(/"output" must be "text" or "json"/);
    });
    it("rejects an empty field list", () => {
        expect(() => parseOutputContract("json", " , ")).toThrow(/"outputFields" is empty/);
    });
    it("rejects fields without output: json", () => {
        expect(() => parseOutputContract(undefined, "corrected")).toThrow(/requires "output: json"/);
    });
});

describe("extractJsonObject", () => {
    it("parses a bare object (surrounding whitespace ignored)", () => {
        expect(extractJsonObject('  {"a":1}\n')).toEqual({ a: 1 });
    });
    it("reads a ```json fence", () => {
        expect(extractJsonObject('Here:\n```json\n{"a":"x"}\n```\nDone.')).toEqual({ a: "x" });
    });
    it("reads a fence without language, on one line", () => {
        expect(extractJsonObject('```{"a":2}```')).toEqual({ a: 2 });
    });
    it("skips a fence that is not an object and keeps looking", () => {
        expect(extractJsonObject('```\nnot json\n```\nthen {"a":3}')).toEqual({ a: 3 });
    });
    it("finds an object inside surrounding text", () => {
        expect(extractJsonObject('Sure! {"a":"b"} Hope it helps.')).toEqual({ a: "b" });
    });
    it("ignores braces and escaped quotes inside strings", () => {
        expect(extractJsonObject('x {"a":"}{ \\" \\\\","b":{"c":1}} y')).toEqual({ a: '}{ " \\', b: { c: 1 } });
    });
    it("falls back to an inner object when the outer one is broken", () => {
        expect(extractJsonObject('{"a": {"b":1}, oops}')).toEqual({ b: 1 });
    });
    it("skips an unbalanced brace", () => {
        expect(extractJsonObject('{ never closed {"a":1')).toBeNull();
    });
    it("rejects an array", () => {
        expect(extractJsonObject("[1,2]")).toBeNull();
    });
    it("rejects null", () => {
        expect(extractJsonObject("null")).toBeNull();
    });
    it("rejects a scalar", () => {
        expect(extractJsonObject("42")).toBeNull();
    });
    it("rejects text without any object", () => {
        expect(extractJsonObject("no json here")).toBeNull();
    });
});

describe("checkOutput", () => {
    it("text contract: reply unchanged", () => {
        expect(checkOutput(TEXT_OUTPUT, "hello")).toEqual({ ok: true, text: "hello" });
    });
    it("json contract: an empty reply keeps its own path (unchanged)", () => {
        expect(checkOutput(JSON_CONTRACT, "  ")).toEqual({ ok: true, text: "  " });
    });
    it("json contract: no object => unusable", () => {
        expect(checkOutput(JSON_CONTRACT, "Sorry, I cannot.")).toEqual({ ok: false, reason: "no JSON object" });
    });
    it("json contract: missing field => unusable", () => {
        expect(checkOutput(JSON_CONTRACT, '{"other":"x"}')).toEqual({
            ok: false,
            reason: 'field "corrected" missing or empty',
        });
    });
    it("json contract: non-string field => unusable", () => {
        expect(checkOutput(JSON_CONTRACT, '{"corrected":3}').ok).toBe(false);
    });
    it("json contract: blank field => unusable", () => {
        expect(checkOutput(JSON_CONTRACT, '{"corrected":"  "}').ok).toBe(false);
    });
    it("json contract: usable reply returned as canonical JSON", () => {
        expect(checkOutput(JSON_CONTRACT, '```json\n{ "corrected": "ok", "n": 1 }\n```')).toEqual({
            ok: true,
            text: '{"corrected":"ok","n":1}',
        });
    });
    it("json contract without fields: any object is usable", () => {
        expect(checkOutput({ kind: "json", fields: [] }, "{}")).toEqual({ ok: true, text: "{}" });
    });
});

describe("modelTimeoutMs", () => {
    it("no deadline: the agent timeout", () => {
        expect(modelTimeoutMs(25_000, undefined, 0)).toBe(25_000);
    });
    it("plenty of budget: the agent timeout", () => {
        expect(modelTimeoutMs(10_000, 30_000, 0)).toBe(10_000);
    });
    it("budget shorter than the agent timeout: what is left", () => {
        expect(modelTimeoutMs(25_000, REQUEST_BUDGET_MS, 3_000)).toBe(REQUEST_BUDGET_MS - 3_000);
    });
    it("exactly the minimum left: still calls the model", () => {
        expect(modelTimeoutMs(25_000, 10_000, 10_000 - MIN_MODEL_MS)).toBe(MIN_MODEL_MS);
    });
    it("less than the minimum left: null", () => {
        expect(modelTimeoutMs(25_000, 10_000, 10_000 - MIN_MODEL_MS + 1)).toBeNull();
    });
});
