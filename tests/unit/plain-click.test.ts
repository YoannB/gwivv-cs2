// @vitest-environment node
import { isPlainClick } from "@/lib/plain-click";
import { describe, expect, it } from "vitest";

const click = { button: 0, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false };

describe("isPlainClick", () => {
    it("accepts the main button without modifier", () => {
        expect(isPlainClick(click)).toBe(true);
    });

    it.each([{ button: 1 }, { metaKey: true }, { ctrlKey: true }, { shiftKey: true }, { altKey: true }])(
        "leaves %o to the browser",
        (init) => {
            expect(isPlainClick({ ...click, ...init })).toBe(false);
        },
    );
});
