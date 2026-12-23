// lib/store.ts: the external micro-store (theme, consent, AI credits, toasts). jsdom gives it a
// real localStorage and document.cookie; `window` is stubbed away for the server branches.
import { COOKIE_CONSENT, COOKIE_THEME } from "@/lib/cookies";
import { LS_THEME_MODE, LS_USAGE } from "@/lib/storage";
import { createStore } from "@/lib/store";
import { todayISO } from "@/lib/usage";
import { afterEach, describe, expect, it, vi } from "vitest";

function clearCookie(name: string) {
    document.cookie = `${name}=;path=/;max-age=0`;
}

afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    window.localStorage.clear();
    clearCookie(COOKIE_THEME);
    clearCookie(COOKIE_CONSENT);
});

describe("createStore — hydration from the browser", () => {
    it("starts from the defaults when nothing is stored", () => {
        const s = createStore({});
        expect(s.getState()).toMatchObject({
            themeMode: "system",
            consent: null,
            consentPromptOpen: false,
            usage: { date: todayISO(), count: 0 },
            aiPending: false,
            aiPendingSince: null,
            toasts: [],
            videoDismissed: false,
        });
    });
    it("reads today's usage from localStorage", () => {
        window.localStorage.setItem(LS_USAGE, JSON.stringify({ date: todayISO(), count: 2 }));
        expect(createStore({}).getState().usage.count).toBe(2);
    });
    it("reads the theme from localStorage first", () => {
        window.localStorage.setItem(LS_THEME_MODE, JSON.stringify("dark"));
        document.cookie = `${COOKIE_THEME}=light;path=/`;
        expect(createStore({}).getState().themeMode).toBe("dark");
    });
    it("falls back to the theme cookie", () => {
        document.cookie = `${COOKIE_THEME}=light;path=/`;
        expect(createStore({}).getState().themeMode).toBe("light");
    });
    it("reads the explicit system theme", () => {
        document.cookie = `${COOKIE_THEME}=system;path=/`;
        expect(createStore({ themeMode: "dark" }).getState().themeMode).toBe("system");
    });
    it("ignores an unknown theme value", () => {
        document.cookie = `${COOKIE_THEME}=sepia;path=/`;
        expect(createStore({}).getState().themeMode).toBe("system");
    });
    it("reads the consent cookie and normalizes it", () => {
        document.cookie = `${COOKIE_CONSENT}=${encodeURIComponent('{"analytics":1,"ads":true}')};path=/`;
        expect(createStore({}).getState().consent).toEqual({
            necessary: true,
            analytics: true,
            ads: true,
            comments: false,
        });
    });
    it("ignores a broken consent cookie", () => {
        document.cookie = `${COOKIE_CONSENT}=${encodeURIComponent("{oops")};path=/`;
        expect(createStore({}).getState().consent).toBeNull();
    });
    it("keeps the initial values on the server (no window)", () => {
        vi.stubGlobal("window", undefined);
        const s = createStore({ themeMode: "dark" });
        expect(s.getState()).toMatchObject({ themeMode: "dark", consent: null, usage: { count: 0 } });
    });
    it("getServerState returns the server defaults, whatever the browser holds", () => {
        window.localStorage.setItem(LS_USAGE, JSON.stringify({ date: todayISO(), count: 2 }));
        const s = createStore({ themeMode: "dark" });
        expect(s.getServerState()).toMatchObject({ themeMode: "system", usage: { count: 0 } });
        expect(s.getServerState()).toBe(createStore({}).getServerState());
    });
});

describe("createStore — subscriptions", () => {
    it("notifies subscribers and stops after unsubscribe", () => {
        const s = createStore({});
        const listener = vi.fn();
        const unsubscribe = s.subscribe(listener);
        s.setThemeMode("dark");
        expect(listener).toHaveBeenCalledTimes(1);
        unsubscribe();
        s.setThemeMode("light");
        expect(listener).toHaveBeenCalledTimes(1);
    });
    it("replaces only the patched fields (selectors keep their references)", () => {
        const s = createStore({});
        const before = s.getState();
        s.pushToast({ severity: "info", message: "m" });
        expect(s.getState()).not.toBe(before);
        expect(s.getState().usage).toBe(before.usage);
        expect(s.getState().toasts).not.toBe(before.toasts);
    });
});

describe("createStore — AI credits", () => {
    it("increments today's count and persists it", () => {
        const s = createStore({});
        s.incrementUsage();
        s.incrementUsage();
        expect(s.getState().usage).toEqual({ date: todayISO(), count: 2 });
        expect(JSON.parse(window.localStorage.getItem(LS_USAGE) ?? "null")).toEqual({ date: todayISO(), count: 2 });
    });
    it("restarts the count when the stored day is over", () => {
        const s = createStore({ usage: { date: "2000-01-01", count: 9 } });
        s.incrementUsage();
        expect(s.getState().usage).toEqual({ date: todayISO(), count: 1 });
    });
    it("aligns the count on the server's remaining credits", () => {
        const s = createStore({});
        s.syncUsage(1, 5);
        expect(s.getState().usage).toEqual({ date: todayISO(), count: 4 });
    });
    it("resets the count", () => {
        const s = createStore({});
        s.incrementUsage();
        s.resetUsage();
        expect(s.getState().usage).toEqual({ date: todayISO(), count: 0 });
    });
    it("still updates the state when localStorage refuses the write", () => {
        const s = createStore({});
        vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
            throw new Error("QuotaExceededError");
        });
        s.incrementUsage();
        expect(s.getState().usage.count).toBe(1);
    });
    it("skips persistence without a window", () => {
        const s = createStore({});
        vi.stubGlobal("window", undefined);
        s.incrementUsage();
        vi.unstubAllGlobals();
        expect(s.getState().usage.count).toBe(1);
        expect(window.localStorage.getItem(LS_USAGE)).toBeNull();
    });
    it("records when the pending AI call started, and clears it", () => {
        vi.spyOn(Date, "now").mockReturnValue(1234);
        const s = createStore({});
        s.setAiPending(true);
        expect(s.getState()).toMatchObject({ aiPending: true, aiPendingSince: 1234 });
        s.setAiPending(false);
        expect(s.getState()).toMatchObject({ aiPending: false, aiPendingSince: null });
    });
});

describe("createStore — consent, toasts, video", () => {
    it("sets the consent and closes the reopened banner", () => {
        const s = createStore({});
        s.reopenConsent();
        expect(s.getState().consentPromptOpen).toBe(true);
        const consent = { necessary: true as const, analytics: false, ads: false, comments: true };
        s.setConsent(consent);
        expect(s.getState()).toMatchObject({ consent, consentPromptOpen: false });
    });
    it("pushes toasts with an id and dismisses one", () => {
        const s = createStore({});
        const a = s.pushToast({ severity: "success", message: "a" });
        const b = s.pushToast({ severity: "error", message: "b", duration: 10 });
        expect(a).not.toBe(b);
        expect(s.getState().toasts.map((t) => t.message)).toEqual(["a", "b"]);
        s.dismissToast(a);
        expect(s.getState().toasts).toEqual([{ id: b, severity: "error", message: "b", duration: 10 }]);
    });
    it("dismisses the pinned video", () => {
        const s = createStore({});
        s.dismissVideo();
        expect(s.getState().videoDismissed).toBe(true);
    });
});

describe("createStore — update notice", () => {
    it("keeps the update found, and starts without any", () => {
        const s = createStore({});
        expect(s.getState().availableUpdate).toBeNull();
        const update = { deployId: "b", module: null, retried: false };
        s.setAvailableUpdate(update);
        expect(s.getState().availableUpdate).toBe(update);
        expect(s.getServerState().availableUpdate).toBeNull();
    });
    it("counts holds and dirty inputs; releasing twice counts once", () => {
        const s = createStore({});
        const release = s.holdUpdateNotice();
        s.holdUpdateNotice();
        const clean = s.addDirtyInput();
        expect(s.getState()).toMatchObject({ updateHolds: 2, dirtyInputs: 1 });
        release();
        release();
        clean();
        expect(s.getState()).toMatchObject({ updateHolds: 1, dirtyInputs: 0 });
    });
});
