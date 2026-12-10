// @vitest-environment node
import { describe, expect, it } from "vitest";
import { ARENA_HEIGHT, ARENA_WIDTH, RAILS } from "../core/config";
import { backdropLayer, createBackdropCache, railLineY, type MakeCanvas } from "./backdrop";

/** A 2D context that records its calls and property writes; `filter` exists only when asked. */
function fakeContext(withFilter: boolean) {
    const calls: string[] = [];
    const filters: string[] = [];
    const target: Record<string, unknown> = {};
    if (withFilter) target.filter = "none";
    const ctx = new Proxy(target, {
        get(t, key) {
            if (key in t) return t[key as string];
            if (key === "createLinearGradient") return () => ({ addColorStop() {} });
            return (...args: unknown[]) => {
                calls.push(`${String(key)}(${args.length})`);
            };
        },
        set(t, key, value) {
            if (key === "filter") filters.push(value as string);
            t[key as string] = value;
            return true;
        },
    });
    return { ctx, calls, filters };
}

interface FakeCanvas {
    width: number;
    height: number;
    getContext: () => unknown;
}

function maker(contexts: (unknown | null)[]) {
    const made: FakeCanvas[] = [];
    const make = (() => {
        const ctx = contexts[made.length] ?? null;
        const canvas: FakeCanvas = { width: 0, height: 0, getContext: () => ctx };
        made.push(canvas);
        return canvas;
    }) as unknown as MakeCanvas;
    return { make, made };
}

const picture = (complete = true, naturalWidth = 1920) =>
    ({ complete, naturalWidth, naturalHeight: 1080, src: "band.webp" }) as HTMLImageElement;
const view = { dpr: 2, scale: 0.5 };

describe("railLineY", () => {
    it("sits just under the targets of the rail", () => {
        expect(railLineY(RAILS[2], 100)).toBe(RAILS[2].y + 100 + 6);
    });
});

describe("backdropLayer", () => {
    it("paints once at the canvas resolution and reuses the bitmap", () => {
        const main = fakeContext(true);
        const { make, made } = maker([main.ctx]);
        const cache = createBackdropCache(make);
        const layer = backdropLayer(cache, view, picture(), 80);
        expect(layer).toBe(made[0]);
        expect(made[0].width).toBe(ARENA_WIDTH);
        expect(made[0].height).toBe(ARENA_HEIGHT);
        expect(main.filters).toEqual(["blur(6px)", "none"]);
        const painted = main.calls.length;
        expect(backdropLayer(cache, view, picture(), 80)).toBe(layer);
        expect(main.calls.length).toBe(painted);
    });

    it("repaints the same canvas when the size or the picture changes", () => {
        const main = fakeContext(true);
        const { make, made } = maker([main.ctx]);
        const cache = createBackdropCache(make);
        backdropLayer(cache, view, null, 80);
        expect(main.filters).toEqual([]);
        backdropLayer(cache, view, picture(false), 80);
        expect(main.filters).toEqual([]);
        backdropLayer(cache, view, picture(true, 0), 80);
        expect(main.filters).toEqual([]);
        backdropLayer(cache, view, picture(), 80);
        expect(main.filters).toEqual(["blur(6px)", "none"]);
        backdropLayer(cache, { dpr: 1, scale: 0.25 }, picture(), 80);
        expect(made).toHaveLength(1);
        expect(made[0].width).toBe(ARENA_WIDTH / 4);
    });

    it("never makes an empty bitmap", () => {
        const { make, made } = maker([fakeContext(true).ctx]);
        backdropLayer(createBackdropCache(make), { dpr: 0, scale: 0 }, null, 80);
        expect(made[0].width).toBe(1);
        expect(made[0].height).toBe(1);
    });

    it("blurs through a small copy where ctx.filter is unsupported", () => {
        const main = fakeContext(false);
        const small = fakeContext(false);
        const { make, made } = maker([main.ctx, small.ctx]);
        backdropLayer(createBackdropCache(make), view, picture(), 80);
        expect(made).toHaveLength(2);
        expect(made[1].width).toBe(Math.round(ARENA_WIDTH / 8));
        expect(small.calls).toContain("drawImage(5)");
        expect(main.calls).toContain("drawImage(5)");
    });

    it("leaves the picture out when the small copy has no context", () => {
        const main = fakeContext(false);
        const { make } = maker([main.ctx, null]);
        backdropLayer(createBackdropCache(make), view, picture(), 80);
        expect(main.calls).not.toContain("drawImage(5)");
        expect(main.calls).toContain("fillRect(4)");
    });

    it("returns null when no 2D context can be made", () => {
        const { make } = maker([null]);
        const cache = createBackdropCache(make);
        expect(backdropLayer(cache, view, null, 80)).toBeNull();
        expect(backdropLayer(cache, view, null, 80)).toBeNull();
    });

    it("makes real canvases by default", () => {
        expect(createBackdropCache().make).toBeTypeOf("function");
    });
});
