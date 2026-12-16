// hooks/use-daily-limiter.ts: what every AI surface reads (limit, count, canCall, hidden) and the
// three ways the counter moves (local increment, server sync, dev reset). Real store and React
// root in jsdom; the build-time switches of constants/site.ts are mocked per test.
import { useDailyLimiter } from "@/hooks/use-daily-limiter";
import { StoreContext } from "@/hooks/use-store";
import { createStore, type Store } from "@/lib/store";
import { todayISO } from "@/lib/usage";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const site = vi.hoisted(() => ({ enabled: true, limit: 3 }));
vi.mock("@/constants/site", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@/constants/site")>();
    return {
        ...actual,
        get AI_ENABLED() {
            return site.enabled;
        },
        get AI_DAILY_LIMIT() {
            return site.limit;
        },
    };
});

let root: Root;
let container: HTMLDivElement;
let store: Store;
let result: ReturnType<typeof useDailyLimiter>;
// Called from render: the probe only reports what the hook returned.
const report = (value: ReturnType<typeof useDailyLimiter>) => {
    result = value;
};

function Probe() {
    report(useDailyLimiter());
    return null;
}

function render() {
    act(() => {
        root.render(
            <StoreContext.Provider value={store}>
                <Probe />
            </StoreContext.Provider>,
        );
    });
}

beforeEach(() => {
    site.enabled = true;
    site.limit = 3;
    window.localStorage.clear();
    store = createStore({});
    container = document.createElement("div");
    root = createRoot(container);
});

afterEach(() => {
    act(() => root.unmount());
});

describe("useDailyLimiter", () => {
    it("exposes the limit and today's count", () => {
        render();
        expect(result).toMatchObject({ limit: 3, count: 0, remaining: 3, canCall: true, hidden: false });
    });

    it("increment() counts one call and re-renders", () => {
        render();
        act(() => result.increment());
        expect(result).toMatchObject({ count: 1, remaining: 2, canCall: true });
    });

    it("blocks the calls once the limit is reached", () => {
        render();
        act(() => {
            result.increment();
            result.increment();
            result.increment();
        });
        expect(result).toMatchObject({ count: 3, remaining: 0, canCall: false });
    });

    it("sync() aligns the count on the server's remaining credits", () => {
        render();
        act(() => result.sync(1));
        expect(result).toMatchObject({ count: 2, remaining: 1 });
        expect(store.getState().usage).toEqual({ date: todayISO(), count: 2 });
    });

    it("reset() empties the count", () => {
        render();
        act(() => {
            result.increment();
            result.reset();
        });
        expect(result.count).toBe(0);
    });

    it("hides every AI surface when the AI layer is off", () => {
        site.enabled = false;
        render();
        expect(result).toMatchObject({ hidden: true, canCall: false, remaining: 3 });
    });

    it("requires the provider", () => {
        const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
        expect(() => act(() => root.render(<Probe />))).toThrow(/AppStateProvider/);
        spy.mockRestore();
    });
});
