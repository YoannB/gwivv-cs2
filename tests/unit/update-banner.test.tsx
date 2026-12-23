// The update notice on the page: both modes, what holds it back, the confirmation, the module
// message, checkForUpdate. Only the network, the reload and the site settings are faked.
import { UpdateBanner } from "@/components/layout/UpdateBanner";
import { useDirtyGuard } from "@/hooks/use-dirty-guard";
import { StoreContext } from "@/hooks/use-store";
import { useCheckForUpdate, useUpdateHold } from "@/hooks/use-update-check";
import { createStore } from "@/lib/store";
import type { UpdateNoticeMode } from "@/lib/update-check";
import messages from "@/messages/en.json";
import { NextIntlClientProvider } from "next-intl";
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// This tab runs deploy "a" (inlined at build in the app). `mode` is the site's setting.
const site = vi.hoisted(() => {
    process.env.NEXT_PUBLIC_DEPLOY_ID = "a";
    return { mode: "banner" };
});
vi.mock("@/constants/site", async (original) => ({
    ...(await original<typeof import("@/constants/site")>()),
    get UPDATE_NOTICE() {
        return site.mode;
    },
    MODULES: [
        { id: "game", version: "1.2", notesHref: "/game/notes" },
        { id: "quiz", version: "1", notesHref: "https://example.com/quiz" },
    ],
}));
vi.mock("@/i18n/routing", () => ({
    Link: ({ children, ...props }: { children: ReactNode; href: string }) => <a {...props}>{children}</a>,
}));

const catalogue = {
    ...messages,
    update: { ...messages.update, modules: { game: "New game version: {version}." } },
};
const reload = vi.fn();
const fetchMock = vi.fn();
let root: Root;
let checkForUpdate: () => Promise<boolean>;
// The checker is one per document: each test starts a day later, past its 5-minute limit.
let today = Date.now();

/** Mounts the notice of a site in `mode`, with a page that plays or holds unsaved text. */
async function mount(mode: UpdateNoticeMode, page: { playing?: boolean; dirty?: boolean } = {}) {
    site.mode = mode;
    const store = createStore({});
    const expose = (check: () => Promise<boolean>) => {
        checkForUpdate = check;
    };
    function Page({ playing = false, dirty = false }: typeof page) {
        useUpdateHold(playing);
        useDirtyGuard(dirty);
        expose(useCheckForUpdate());
        return null;
    }
    const tree = (props: typeof page) => (
        <NextIntlClientProvider locale="en" messages={catalogue}>
            <StoreContext.Provider value={store}>
                <UpdateBanner mode={mode} />
                <Page {...props} />
            </StoreContext.Provider>
        </NextIntlClientProvider>
    );
    const render = (props: typeof page) => act(async () => root.render(tree(props)));
    await render(page);
    return { store, render, tree };
}

const deployed = (modules: Record<string, string> = {}, deployId = "b") =>
    fetchMock.mockImplementation(async () => ({ ok: true, json: async () => ({ deployId, modules }) }));
const click = () => act(async () => document.body.click());
const bar = () => document.querySelector(".update-bar");
const dialog = () => document.querySelector('[role="dialog"]');
const button = (scope: Element | null, name: string) =>
    [...(scope?.querySelectorAll("button") ?? [])].find((b) => b.textContent === name)!;

beforeEach(() => {
    today += 24 * 3_600_000;
    vi.useFakeTimers({ toFake: ["Date"], now: today });
    window.sessionStorage.clear();
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal("location", { ...window.location, reload });
    deployed();
    root = createRoot(document.body.appendChild(document.createElement("div")));
});
afterEach(() => {
    act(() => root.unmount());
    document.body.replaceChildren();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    reload.mockReset();
    fetchMock.mockReset();
});

describe("checks", () => {
    it("an idle visitor triggers nothing; the first click or key press does", async () => {
        vi.useFakeTimers({ now: today });
        await mount("banner");
        await act(async () => vi.advanceTimersByTimeAsync(3_600_000));
        expect(fetchMock).not.toHaveBeenCalled();
        await act(async () => document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "a", bubbles: true })));
        expect(bar()!.textContent).toContain("A new version is available.");
        await click();
        expect(fetchMock).toHaveBeenCalledTimes(1);
    });
    it("checks on return to the tab, not when leaving it, and drops the bar after a rollback to this deploy", async () => {
        await mount("banner");
        const state = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
        const change = () => act(async () => document.dispatchEvent(new Event("visibilitychange")));
        await change();
        expect(fetchMock).not.toHaveBeenCalled();
        state.mockReturnValue("visible");
        await change();
        expect(bar()).not.toBeNull();
        fetchMock.mockRejectedValue(new TypeError("offline"));
        await change();
        expect(bar()).not.toBeNull();
        deployed({}, "a");
        await change();
        expect(bar()).toBeNull();
        state.mockRestore();
    });
    it("the server renders an empty live region even when an update is known", async () => {
        const { store, tree } = await mount("banner");
        await act(async () => store.setAvailableUpdate({ deployId: "b", module: null, retried: false }));
        expect(bar()).not.toBeNull();
        expect(renderToString(tree({}))).toContain('<div class="update-bar-region" role="status"></div>');
    });
});

describe("banner", () => {
    it("reloads on its button only, and cannot be closed", async () => {
        await mount("banner");
        await click();
        expect(bar()?.querySelectorAll("button")).toHaveLength(1);
        expect(reload).not.toHaveBeenCalled();
        await act(async () => button(bar(), "Refresh").click());
        expect(reload).toHaveBeenCalledOnce();
    });
    it("confirms first when a guarded input is dirty", async () => {
        await mount("banner", { dirty: true });
        await click();
        await act(async () => button(bar(), "Refresh").click());
        expect(dialog()?.textContent).toContain("will be lost");
        expect(reload).not.toHaveBeenCalled();
        await act(async () => button(dialog(), "Refresh").click());
        expect(reload).toHaveBeenCalledOnce();
    });
    it("cancelling the confirmation keeps the page", async () => {
        await mount("banner", { dirty: true });
        await click();
        await act(async () => button(bar(), "Refresh").click());
        await act(async () => button(dialog(), "Cancel").click());
        expect(reload).not.toHaveBeenCalled();
        expect(bar()).not.toBeNull();
    });
    it("waits for the end of a game", async () => {
        const { render } = await mount("banner", { playing: true });
        await click();
        expect(fetchMock).toHaveBeenCalledOnce();
        expect(bar()).toBeNull();
        await render({ playing: false });
        expect(bar()).not.toBeNull();
    });
});

describe("module versions", () => {
    it("names the new version, with its notes in a new tab", async () => {
        await mount("banner");
        deployed({ game: "1.3", quiz: "1" });
        await click();
        expect(bar()!.textContent).toContain("New game version: 1.3.");
        const link = bar()!.querySelector("a")!;
        expect(link.getAttribute("href")).toBe("/game/notes");
        expect(link.target).toBe("_blank");
        expect(link.textContent).toContain("(new tab)");
    });
    it("falls back to the generic message without a sentence for that module", async () => {
        await mount("banner");
        deployed({ game: "1.2", quiz: "2" });
        await click();
        expect(bar()!.textContent).toContain("A new version is available.");
        expect(bar()?.querySelector("a")).toBeNull();
    });
});

describe("blocking", () => {
    it("asks in a dialog that only its button leaves", async () => {
        await mount("blocking");
        await click();
        expect(bar()).toBeNull();
        expect(dialog()?.textContent).toContain("A new version is available.");
        expect(dialog()?.querySelectorAll("button")).toHaveLength(1);
        await act(async () => dialog()!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
        expect(dialog()).not.toBeNull();
        await act(async () => button(dialog(), "Refresh").click());
        expect(reload).toHaveBeenCalledOnce();
    });
    it("is only a bar with a dirty input", async () => {
        await mount("blocking", { dirty: true });
        await click();
        expect(dialog()).toBeNull();
        expect(bar()).not.toBeNull();
    });
    it("does not block twice for the same deploy", async () => {
        window.sessionStorage.setItem("update-target", "b");
        await mount("blocking");
        await click();
        expect(dialog()).toBeNull();
        expect(bar()).not.toBeNull();
    });
});

describe("checkForUpdate (before a key action)", () => {
    const ask = async () => {
        let go: boolean | undefined;
        await act(async () => {
            go = await checkForUpdate();
        });
        return go;
    };
    it("blocking: stops the action when the dialog shows", async () => {
        await mount("blocking");
        expect(await ask()).toBe(false);
        expect(dialog()).not.toBeNull();
    });
    it("goes on in banner mode, when up to date, and offline", async () => {
        await mount("banner");
        expect(await ask()).toBe(true);
        expect(bar()).not.toBeNull();
        await mount("blocking");
        deployed({}, "a");
        expect(await ask()).toBe(true);
        fetchMock.mockRejectedValue(new TypeError("offline"));
        expect(await ask()).toBe(true);
    });
    it("off: goes on without a request", async () => {
        await mount("off");
        expect(await ask()).toBe(true);
        expect(fetchMock).not.toHaveBeenCalled();
    });
    it("never waits more than 1.5 s for a slow answer", async () => {
        vi.useFakeTimers({ now: today });
        await mount("blocking");
        fetchMock.mockImplementation(() => new Promise(() => {}));
        const done = vi.fn();
        void checkForUpdate().then(done);
        await vi.advanceTimersByTimeAsync(1499);
        expect(done).not.toHaveBeenCalled();
        await vi.advanceTimersByTimeAsync(1);
        expect(done).toHaveBeenCalledWith(true);
    });
});
