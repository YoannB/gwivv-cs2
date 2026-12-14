// @vitest-environment node
import { describe, expect, it } from "vitest";
import { canvasDpr, interpolatedX, MAX_CANVAS_PIXELS } from "./draw";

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

describe("canvasDpr", () => {
    it("keeps the screen's ratio, at most 2, while the bitmap stays small enough", () => {
        expect(canvasDpr(1280, 720, 1.5)).toBe(1.5);
        expect(canvasDpr(800, 450, 3)).toBe(2);
        expect(canvasDpr(800, 450, 0)).toBe(1);
    });

    it("lowers the ratio so the bitmap never exceeds MAX_CANVAS_PIXELS", () => {
        const dpr = canvasDpr(1920, 1080, 2);
        expect(dpr).toBe(1);
        const big = canvasDpr(3840, 2160, 1);
        expect(3840 * 2160 * big * big).toBeCloseTo(MAX_CANVAS_PIXELS, 0);
    });
});
