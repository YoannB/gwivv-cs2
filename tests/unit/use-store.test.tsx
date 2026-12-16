// hooks/use-store.ts: selector subscriptions. A component re-renders only when the value it
// selected changes, so a toast does not re-render every component that reads the store.
import {
    useAiPending,
    useAiPendingSince,
    useAppSelector,
    useAppState,
    useConsent,
    useConsentPromptOpen,
    useThemeMode,
    useToasts,
    useUsage,
    useVideoDismissed,
    StoreContext,
} from "@/hooks/use-store";
import { createStore, type Store } from "@/lib/store";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let store: Store;
const renders = { pending: 0, toasts: 0, full: 0 };
let fields: unknown[] = [];
// Called from render: probes only report (no render-time reassignment of outer variables).
const rendered = (key: keyof typeof renders) => {
    renders[key] += 1;
};
const report = (values: unknown[]) => {
    fields = values;
};

function PendingProbe() {
    rendered("pending");
    useAiPending();
    return null;
}
function ToastsProbe() {
    rendered("toasts");
    useToasts();
    return null;
}
function FullProbe() {
    rendered("full");
    useAppState();
    return null;
}
function FieldsProbe() {
    const values = [
        useThemeMode(),
        useConsent(),
        useConsentPromptOpen(),
        useUsage().count,
        useAiPending(),
        useAiPendingSince(),
        useToasts().length,
        useVideoDismissed(),
        useAppSelector((s) => s.themeMode === "dark"),
    ];
    report(values);
    return <span>{String(values[0])}</span>;
}

function tree(children: React.ReactNode) {
    return <StoreContext.Provider value={store}>{children}</StoreContext.Provider>;
}

beforeEach(() => {
    renders.pending = renders.toasts = renders.full = 0;
    window.localStorage.clear();
    store = createStore({});
    store.setThemeMode("dark");
    root = createRoot(document.createElement("div"));
});

afterEach(() => {
    act(() => root.unmount());
});

describe("useAppSelector", () => {
    it("a toast re-renders the toast readers and the full snapshot, not the other selectors", () => {
        act(() =>
            root.render(
                tree(
                    <>
                        <PendingProbe />
                        <ToastsProbe />
                        <FullProbe />
                    </>,
                ),
            ),
        );
        act(() => {
            store.pushToast({ severity: "info", message: "m" });
        });
        expect(renders).toEqual({ pending: 1, toasts: 2, full: 2 });
        act(() => store.setAiPending(true));
        expect(renders).toEqual({ pending: 2, toasts: 2, full: 3 });
    });

    it("every field hook reads its field", () => {
        act(() => root.render(tree(<FieldsProbe />)));
        expect(fields).toEqual(["dark", null, false, 0, false, null, 0, false, true]);
        act(() => {
            store.setAiPending(true);
            store.dismissVideo();
        });
        expect(fields[4]).toBe(true);
        expect(fields[7]).toBe(true);
    });

    it("requires the provider", () => {
        expect(() => renderToString(<PendingProbe />)).toThrow(/AppStateProvider/);
    });

    it("server render reads the server snapshot (no hydration mismatch)", () => {
        expect(renderToString(tree(<FieldsProbe />))).toBe("<span>system</span>");
        expect(fields[8]).toBe(false);
    });
});
