// hooks/use-ai-call.ts: the one orchestration of an AI button (docs/ai-capabilities.md). Each `it`
// locks one branch of the credit invariant: the server's `quota.remaining` wins (sync) on success
// and on error; without it, only a useful accepted reply counts (+1). postJson is mocked (its
// own branches live in api.test.ts); the store is real.
import { useAiCall } from "@/hooks/use-ai-call";
import { StoreContext } from "@/hooks/use-store";
import { ApiError } from "@/lib/api";
import { createStore, type Store } from "@/lib/store";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const api = vi.hoisted(() => ({ postJson: vi.fn() }));
vi.mock("@/lib/api", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/lib/api")>()),
    postJson: api.postJson,
}));
vi.mock("next-intl", () => ({
    useLocale: () => "fr",
    useTranslations: (ns: string) => (key: string) => `${ns}.${key}`,
}));
const site = vi.hoisted(() => ({ enabled: true }));
vi.mock("@/constants/site", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@/constants/site")>();
    return {
        ...actual,
        get AI_ENABLED() {
            return site.enabled;
        },
        AI_DAILY_LIMIT: 5,
    };
});

const buildBody = vi.fn(({ locale, input }: { locale: string; input?: string }) => ({
    prompt: input ?? "fixed",
    agentId: "hello",
    inputs: { locale },
}));

let root: Root;
let store: Store;
let hook: ReturnType<typeof useAiCall>;
// Called from render: a probe only reports what the hook returned (no render-time reassignment).
const report = (value: ReturnType<typeof useAiCall>) => {
    hook = value;
};

function Probe({ onSuccess }: { onSuccess?: (reply: string) => boolean | void }) {
    report(useAiCall("/api/run", buildBody, onSuccess));
    return null;
}

function render(onSuccess?: (reply: string) => boolean | void) {
    act(() => {
        root.render(
            <StoreContext.Provider value={store}>
                <Probe onSuccess={onSuccess} />
            </StoreContext.Provider>,
        );
    });
}

async function call(input?: string) {
    await act(async () => {
        await hook.call(input);
    });
}

const count = () => store.getState().usage.count;
const toasts = () => store.getState().toasts.map(({ severity, message }) => ({ severity, message }));

beforeEach(() => {
    site.enabled = true;
    window.localStorage.clear();
    api.postJson.mockReset();
    buildBody.mockClear();
    store = createStore({});
    root = createRoot(document.createElement("div"));
});

afterEach(() => {
    act(() => root.unmount());
});

describe("useAiCall — guards", () => {
    it("does nothing while another AI call is pending", async () => {
        render();
        act(() => store.setAiPending(true));
        await call();
        expect(api.postJson).not.toHaveBeenCalled();
        expect(hook.pending).toBe(true);
    });

    it("does nothing when no call is allowed (AI off)", async () => {
        site.enabled = false;
        render();
        expect(hook.canCall).toBe(false);
        await call();
        expect(api.postJson).not.toHaveBeenCalled();
    });

    it("posts buildBody's body to the endpoint and clears pending afterwards", async () => {
        api.postJson.mockResolvedValue({ text: "hi" });
        render();
        await call("typed");
        expect(buildBody).toHaveBeenCalledWith({ locale: "fr", input: "typed" });
        expect(api.postJson).toHaveBeenCalledWith("/api/run", {
            prompt: "typed",
            agentId: "hello",
            inputs: { locale: "fr" },
        });
        expect(store.getState().aiPending).toBe(false);
    });
});

describe("useAiCall — useful reply", () => {
    it("without quota field: +1 and a success toast with the trimmed reply", async () => {
        api.postJson.mockResolvedValue({ text: "  hello  " });
        render();
        await call();
        expect(count()).toBe(1);
        expect(toasts()).toEqual([{ severity: "success", message: "hello" }]);
    });

    it("with quota.remaining: the server's count wins (no +1)", async () => {
        api.postJson.mockResolvedValue({ text: "hello", quota: { remaining: 2 } });
        render();
        await call();
        expect(count()).toBe(3);
    });

    it("onSuccess receives the reply instead of the success toast", async () => {
        const onSuccess = vi.fn();
        api.postJson.mockResolvedValue({ text: " out " });
        render(onSuccess);
        await call();
        expect(onSuccess).toHaveBeenCalledWith("out");
        expect(count()).toBe(1);
        expect(toasts()).toEqual([]);
    });
});

describe("useAiCall — unusable reply", () => {
    it("empty reply without quota field: `empty` toast, nothing counted", async () => {
        api.postJson.mockResolvedValue({ text: "   " });
        render();
        await call();
        expect(count()).toBe(0);
        expect(toasts()).toEqual([{ severity: "error", message: "errors.empty" }]);
    });

    it("missing text is an empty reply", async () => {
        api.postJson.mockResolvedValue({});
        render();
        await call();
        expect(toasts()).toEqual([{ severity: "error", message: "errors.empty" }]);
    });

    it("empty reply with quota.remaining: synced on the server (refunded there)", async () => {
        api.postJson.mockResolvedValue({ text: "", quota: { remaining: 5 } });
        store.incrementUsage();
        render();
        await call();
        expect(count()).toBe(0);
    });

    it("onSuccess rejecting the reply: `generic` toast, nothing counted locally", async () => {
        api.postJson.mockResolvedValue({ text: "prose" });
        render(() => false);
        await call();
        expect(count()).toBe(0);
        expect(toasts()).toEqual([{ severity: "error", message: "errors.generic" }]);
    });

    it("onSuccess rejecting with quota.remaining: the server's count shows it as used", async () => {
        api.postJson.mockResolvedValue({ text: "prose", quota: { remaining: 4 } });
        render(() => false);
        await call();
        expect(count()).toBe(1);
    });
});

describe("useAiCall — errors", () => {
    it("ApiError with remaining: synced, toast of its code", async () => {
        api.postJson.mockRejectedValue(new ApiError("rate", 429, "quota", 0));
        render();
        await call();
        expect(count()).toBe(5);
        expect(toasts()).toEqual([{ severity: "error", message: "errors.rate" }]);
        expect(store.getState().aiPending).toBe(false);
    });

    it("ApiError without remaining: nothing counted", async () => {
        api.postJson.mockRejectedValue(new ApiError("busy", 429));
        render();
        await call();
        expect(count()).toBe(0);
        expect(toasts()).toEqual([{ severity: "error", message: "errors.busy" }]);
    });

    it("any other error: `generic` toast, nothing counted", async () => {
        api.postJson.mockRejectedValue(new Error("boom"));
        render();
        await call();
        expect(count()).toBe(0);
        expect(toasts()).toEqual([{ severity: "error", message: "errors.generic" }]);
    });
});
