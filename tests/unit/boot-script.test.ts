import { COOKIE_CONSENT, COOKIE_THEME } from "@/lib/cookies";
import { buildBootScript, JS_CLASS, SPLASH_TIMEOUT_CLASS } from "@/lib/boot-script";
import { LS_THEME_MODE } from "@/lib/storage";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Runs the real boot script string in jsdom: what the browser executes before hydration.
const LOCALES = ["en", "fr"];
const SPLASH_ON = { enabled: true, maxMs: 3000 };

function run(system: "light" | "dark", splash = SPLASH_ON) {
    vi.stubGlobal(
        "matchMedia",
        (q: string) => ({ matches: q === "(prefers-color-scheme: dark)" && system === "dark" }) as MediaQueryList,
    );
    new Function(buildBootScript(LOCALES, splash))();
    return document.documentElement;
}

function clearCookie(name: string) {
    document.cookie = `${name}=;path=/;max-age=0`;
}

beforeEach(() => {
    localStorage.clear();
    clearCookie(COOKIE_THEME);
    clearCookie(COOKIE_CONSENT);
    delete document.documentElement.dataset.theme;
    document.documentElement.classList.remove("has-consent", JS_CLASS, SPLASH_TIMEOUT_CLASS);
    document.documentElement.removeAttribute("lang");
});
afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
});

describe("boot script — theme", () => {
    it("follows the system when nothing is stored (dark)", () => {
        expect(run("dark").dataset.theme).toBe("dark");
    });

    it("follows the system when nothing is stored (light)", () => {
        expect(run("light").dataset.theme).toBe("light");
    });

    it("reads the JSON value writeLS stores (quotes included)", () => {
        localStorage.setItem(LS_THEME_MODE, JSON.stringify("dark"));
        expect(run("light").dataset.theme).toBe("dark");
        localStorage.setItem(LS_THEME_MODE, JSON.stringify("light"));
        expect(run("dark").dataset.theme).toBe("light");
    });

    it('a stored "system" follows the system and ignores the cookie (same order as hydrateClient)', () => {
        localStorage.setItem(LS_THEME_MODE, JSON.stringify("system"));
        document.cookie = `${COOKIE_THEME}=light;path=/`;
        expect(run("dark").dataset.theme).toBe("dark");
    });

    it("falls back to the theme cookie when localStorage is empty", () => {
        document.cookie = `${COOKIE_THEME}=dark;path=/`;
        expect(run("light").dataset.theme).toBe("dark");
    });

    it("falls back to the cookie when localStorage holds invalid JSON", () => {
        localStorage.setItem(LS_THEME_MODE, "{not json");
        document.cookie = `${COOKIE_THEME}=light;path=/`;
        expect(run("dark").dataset.theme).toBe("light");
    });

    it("an unknown stored value follows the system", () => {
        localStorage.setItem(LS_THEME_MODE, JSON.stringify("sepia"));
        expect(run("dark").dataset.theme).toBe("dark");
    });

    it("never throws (no matchMedia): leaves the server default in place", () => {
        vi.stubGlobal("matchMedia", undefined);
        document.documentElement.dataset.theme = "dark";
        expect(() => new Function(buildBootScript(LOCALES, SPLASH_ON))()).not.toThrow();
        expect(document.documentElement.dataset.theme).toBe("dark");
    });
});

describe("boot script — consent and lang", () => {
    it("adds has-consent only when the consent cookie exists", () => {
        expect(run("dark").classList.contains("has-consent")).toBe(false);
        document.cookie = `${COOKIE_CONSENT}=%7B%7D;path=/`;
        expect(run("dark").classList.contains("has-consent")).toBe(true);
    });

    it("sets lang from a served locale segment only", () => {
        window.history.replaceState(null, "", "/fr/articles");
        expect(run("dark").getAttribute("lang")).toBe("fr");
        document.documentElement.removeAttribute("lang");
        window.history.replaceState(null, "", "/articles");
        expect(run("dark").getAttribute("lang")).toBeNull();
    });
});

describe("boot script — js class and splash safety net", () => {
    it("marks <html> with `js` (JavaScript runs), even when the theme code throws", () => {
        expect(run("dark").classList.contains(JS_CLASS)).toBe(true);
        document.documentElement.classList.remove(JS_CLASS);
        vi.stubGlobal("matchMedia", undefined);
        new Function(buildBootScript(LOCALES, SPLASH_ON))();
        expect(document.documentElement.classList.contains(JS_CLASS)).toBe(true);
    });

    it("adds splash-timeout after maxMs, not before", () => {
        vi.useFakeTimers();
        const d = run("dark", { enabled: true, maxMs: 1200 });
        vi.advanceTimersByTime(1199);
        expect(d.classList.contains(SPLASH_TIMEOUT_CLASS)).toBe(false);
        vi.advanceTimersByTime(1);
        expect(d.classList.contains(SPLASH_TIMEOUT_CLASS)).toBe(true);
    });

    it("arms no timer when the splash is disabled (`js` is still set)", () => {
        vi.useFakeTimers();
        const d = run("dark", { enabled: false, maxMs: 1200 });
        expect(vi.getTimerCount()).toBe(0);
        vi.advanceTimersByTime(10_000);
        expect(d.classList.contains(SPLASH_TIMEOUT_CLASS)).toBe(false);
        expect(d.classList.contains(JS_CLASS)).toBe(true);
    });
});

describe("boot script — host-injected <head> markup", () => {
    afterEach(() => {
        document.head.replaceChildren();
    });

    it("removes the head's direct comment and whitespace-only text children, never an element", () => {
        document.head.innerHTML =
            '<meta charset="utf-8">\n<!-- This site is hosted on Netlify. -->\n  <meta name="viewport" content="x"><title>T</title>';
        const title = document.head.querySelector("title")!;
        title.append(document.createComment("nested"), " ");
        run("dark");
        expect(Array.from(document.head.childNodes).map((n) => n.nodeName)).toEqual(["META", "META", "TITLE"]);
        // Only direct children: nested nodes and non-blank text are left alone.
        expect(title.childNodes).toHaveLength(3);
    });

    it("keeps the rest of the script running when the head cannot be cleaned", () => {
        const spy = vi.spyOn(document, "head", "get").mockReturnValue(null as unknown as HTMLHeadElement);
        const html = run("dark");
        spy.mockRestore();
        expect(html.classList.contains(JS_CLASS)).toBe(true);
        expect(html.dataset.theme).toBe("dark");
    });
});
