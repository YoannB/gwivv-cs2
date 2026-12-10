// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
    CS2_FOCAL_UNITS,
    DEFAULT_SETTINGS,
    SENSITIVITY_MAX,
    SENSITIVITY_MIN,
    crosshairGeometry,
    parseSensitivity,
    parseSettings,
    unitsPerCount,
} from "./settings";

describe("parseSensitivity", () => {
    it("keeps two decimals and clamps", () => {
        expect(parseSensitivity(1.35)).toBe(1.35);
        expect(parseSensitivity(0.8756)).toBe(0.876);
        expect(parseSensitivity(" 1,5 ")).toBe(1.5);
        expect(parseSensitivity("0")).toBe(SENSITIVITY_MIN);
        expect(parseSensitivity(99)).toBe(SENSITIVITY_MAX);
    });

    it("refuses what is not a number", () => {
        expect(parseSensitivity("")).toBeNull();
        expect(parseSensitivity("abc")).toBeNull();
        expect(parseSensitivity(Number.NaN)).toBeNull();
        expect(parseSensitivity(null)).toBeNull();
    });
});

describe("parseSettings", () => {
    it("falls back to the defaults (sound off)", () => {
        expect(DEFAULT_SETTINGS.sound).toBe(false);
        expect(parseSettings(null)).toBe(DEFAULT_SETTINGS);
        expect(parseSettings({})).toEqual(DEFAULT_SETTINGS);
        expect(parseSettings({ cs2Sensitivity: "fast", crosshair: { style: "star", color: "red", size: 11 } })).toEqual(
            DEFAULT_SETTINGS,
        );
        expect(parseSettings({ cs2Sensitivity: Number.NaN, crosshair: { size: 2.5 }, sound: "yes" })).toEqual(
            DEFAULT_SETTINGS,
        );
    });

    it("keeps valid values", () => {
        expect(
            parseSettings({ cs2Sensitivity: 1.35, crosshair: { style: "t", color: "#3DF07A", size: 10 }, sound: true }),
        ).toEqual({
            cs2Sensitivity: 1.35,
            crosshair: { style: "t", color: "#3df07a", size: 10 },
            sound: true,
        });
    });

    it("drops the former desktop-relative sensitivity and the former sound flag", () => {
        expect(parseSettings({ sensitivity: 3 }).cs2Sensitivity).toBe(1);
        expect(parseSettings({ muted: false }).sound).toBe(false);
    });
});

describe("unitsPerCount", () => {
    it("turns CS2's 0.022 degrees per count into arena units at the screen centre", () => {
        // 106.26 degrees across the 1600-unit arena: focal length 600 units.
        expect(CS2_FOCAL_UNITS).toBeCloseTo(600, 10);
        expect(unitsPerCount(1)).toBeCloseTo(0.022 * (Math.PI / 180) * 600, 12);
        expect(unitsPerCount(2)).toBeCloseTo(unitsPerCount(1) * 2, 12);
    });
});

describe("crosshairGeometry", () => {
    it("grows with the size", () => {
        const small = crosshairGeometry(1);
        const large = crosshairGeometry(10);
        for (const key of ["length", "gap", "thickness", "dot"] as const)
            expect(large[key]).toBeGreaterThan(small[key]);
    });
});
