import { AppSplash } from "@/components/ui/AppSplash";
import { SPLASH } from "@/constants/site";
import { SPLASH_MIN_MS, validateSplash } from "@/lib/splash";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

// The pre-hydration splash (app/layout.tsx → AppSplash) and its option SPLASH
// (constants/site.ts; docs/seo-layout.md → Pre-hydration splash).

describe("SPLASH — the site's splash settings", () => {
    it("is enabled, logo, bar (booleans) and maxMs (a valid delay)", () => {
        expect(Object.keys(SPLASH).sort()).toEqual(["bar", "enabled", "logo", "maxMs"]);
        expect(typeof SPLASH.enabled).toBe("boolean");
        expect(typeof SPLASH.logo).toBe("boolean");
        expect(typeof SPLASH.bar).toBe("boolean");
        expect(validateSplash(SPLASH)).toBe(SPLASH);
    });
});

describe("validateSplash", () => {
    const base = { enabled: true, logo: false, bar: true, maxMs: 3000 };

    it("accepts an integer >= SPLASH_MIN_MS", () => {
        expect(validateSplash({ ...base, maxMs: SPLASH_MIN_MS })).toEqual({ ...base, maxMs: SPLASH_MIN_MS });
    });

    it("rejects a too short, fractional or non-numeric delay", () => {
        for (const maxMs of [SPLASH_MIN_MS - 1, 0, -1, 1500.5, Number.NaN, Infinity]) {
            expect(() => validateSplash({ ...base, maxMs })).toThrow(/SPLASH.maxMs/);
        }
    });
});

describe("AppSplash — #app-splash content", () => {
    const render = (logo: boolean, bar: boolean) => {
        const host = document.createElement("div");
        host.innerHTML = renderToStaticMarkup(<AppSplash logo={logo} bar={bar} />);
        const splash = host.querySelector("#app-splash");
        if (!splash) throw new Error("no #app-splash");
        return splash;
    };

    it("is a decorative node: aria-hidden, no accessible announcement", () => {
        expect(render(true, true).getAttribute("aria-hidden")).toBe("true");
    });

    it("bar only: no logo", () => {
        const splash = render(false, true);
        expect(splash.querySelector("svg")).toBeNull();
        expect(splash.querySelectorAll(".loader__bar")).toHaveLength(1);
    });

    it("logo + bar: the real Logo with .splash-logo, ABOVE the bar", () => {
        const splash = render(true, true);
        const [logo, bar] = Array.from(splash.children);
        expect(logo.tagName.toLowerCase()).toBe("svg");
        expect(logo.classList.contains("logo")).toBe(true);
        expect(logo.classList.contains("splash-logo")).toBe(true);
        expect(logo.getAttribute("width")).toBe("120");
        expect(bar.classList.contains("loader__bar")).toBe(true);
    });

    it("logo only, or nothing", () => {
        expect(render(true, false).querySelector(".loader__bar")).toBeNull();
        expect(render(true, false).querySelector(".splash-logo")).not.toBeNull();
        expect(render(false, false).children).toHaveLength(0);
    });
});
