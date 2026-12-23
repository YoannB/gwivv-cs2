import { AXONS_VERSION } from "@/lib/axons";
import pkg from "@/package.json";
import { describe, expect, it } from "vitest";

describe("AXONS_VERSION (lib/axons.ts)", () => {
    it("is a version number", () => {
        expect(AXONS_VERSION).toMatch(/^\d+\.\d+\.\d+$/);
    });

    // In a derived site package.json carries the site's own name and version: nothing to compare.
    it.runIf(pkg.name === "axons")("equals the Axons package.json version: bump both in a release", () => {
        expect(AXONS_VERSION).toBe(pkg.version);
    });
});
