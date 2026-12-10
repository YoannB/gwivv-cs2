// @vitest-environment node
import { describe, expect, it } from "vitest";
import { interpolatedX } from "./draw";

describe("interpolatedX", () => {
    it("draws a moving target between its last two tick positions", () => {
        expect(interpolatedX(110, 100, 0)).toBe(100);
        expect(interpolatedX(110, 100, 0.25)).toBe(102.5);
        expect(interpolatedX(90, 100, 0.5)).toBe(95);
        expect(interpolatedX(110, 100, 1)).toBe(110);
    });

    it("draws a target that has no previous position where it is", () => {
        expect(interpolatedX(110, undefined, 0.5)).toBe(110);
    });
});
