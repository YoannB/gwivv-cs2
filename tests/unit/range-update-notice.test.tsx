// Sage Range and the update notice. First the game's own props (`beforeStart`, `onPlayingChange`), then
// the site's wiring (RangeClient + UpdateBanner + the real store): the check runs before a session,
// nothing shows during it (countdown and pause included), the notice shows once it ends.
import { RangeClient } from "@/app/[locale]/range/RangeClient";
import { UpdateBanner } from "@/components/layout/UpdateBanner";
import { MODULES } from "@/constants/site";
import { GAME_VERSION, SageRange, type SageRangeLabels, type SageRangeProps } from "@/games/sage-range";
import { StoreContext } from "@/hooks/use-store";
import { createStore } from "@/lib/store";
import messages from "@/messages/en.json";
import { NextIntlClientProvider } from "next-intl";
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// This tab runs deploy "a" (inlined at build in the app).
vi.hoisted(() => {
    process.env.NEXT_PUBLIC_DEPLOY_ID = "a";
});
vi.mock("@/i18n/routing", () => ({
    Link: ({ children, className }: { children: ReactNode; className?: string }) => (
        <a className={className}>{children}</a>
    ),
}));

const labels = { ...messages.range.game, newTab: messages.common.newTab } as SageRangeLabels;
let root: Root;

beforeEach(() => {
    // The canvases draw nothing in jsdom: the session stays in its countdown, which is all these need.
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    window.localStorage.clear();
    window.history.replaceState(null, "", "/range");
    root = createRoot(document.body.appendChild(document.createElement("div")));
});
afterEach(() => {
    act(() => root.unmount());
    document.body.replaceChildren();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
});

const phase = () => document.querySelector(".sr")!.getAttribute("data-phase");
const click = (selector: string) => act(async () => document.querySelector<HTMLElement>(selector)!.click());
const press = (key: string) =>
    act(async () => window.dispatchEvent(new KeyboardEvent("keydown", { key, cancelable: true })));
const START = ".sr-start__go";
const COMPETITIVE = '.sr-mode__option[data-mode="competitive"]';

describe("the game's props", () => {
    const mount = (props: Pick<SageRangeProps, "beforeStart" | "onPlayingChange">) =>
        act(async () =>
            root.render(
                <SageRange
                    labels={labels}
                    locale="en"
                    renderReturnLink={({ children }) => <span>{children}</span>}
                    {...props}
                />,
            ),
        );

    /** A `beforeStart` answered by hand. */
    function gate() {
        let answer!: (go: boolean) => void;
        const beforeStart = vi.fn(() => new Promise<boolean>((resolve) => (answer = resolve)));
        return { beforeStart, answer: (go: boolean) => act(async () => answer(go)) };
    }

    it("starts at once without beforeStart", async () => {
        await mount({});
        act(() => document.querySelector<HTMLElement>(START)!.click());
        expect(phase()).toBe("play");
    });

    it("waits for the answer, asks once for a double click, then starts", async () => {
        const { beforeStart, answer } = gate();
        await mount({ beforeStart });
        await click(START);
        await click(START);
        expect(beforeStart).toHaveBeenCalledOnce();
        expect(phase()).toBe("menu");
        await answer(true);
        expect(phase()).toBe("play");
    });

    it("does not start on false, and asks again on the next click", async () => {
        const { beforeStart, answer } = gate();
        await mount({ beforeStart });
        await click(START);
        await answer(false);
        expect(phase()).toBe("menu");
        await click(START);
        await answer(true);
        expect(beforeStart).toHaveBeenCalledTimes(2);
        expect(phase()).toBe("play");
    });

    it("starts when the host's check fails", async () => {
        await mount({ beforeStart: () => Promise.reject(new Error("host")) });
        await click(START);
        expect(phase()).toBe("play");
    });

    it("keeps the mode of the click, whatever is picked while it waits", async () => {
        const { beforeStart, answer } = gate();
        await mount({ beforeStart });
        await click(COMPETITIVE);
        await click(START);
        await click('.sr-mode__option[data-mode="training"]');
        await answer(true);
        await press("Escape");
        expect(phase()).toBe("abandoned");
    });

    it("is cancelled when the player leaves the screen first", async () => {
        const { beforeStart, answer } = gate();
        await mount({ beforeStart });
        await click(START);
        await act(async () => window.dispatchEvent(new PopStateEvent("popstate")));
        await answer(true);
        expect(phase()).toBe("menu");
    });

    it("tells when a session starts and ends, a pause included in it, and on every restart", async () => {
        const beforeStart = vi.fn(async () => true);
        const onPlayingChange = vi.fn();
        await mount({ beforeStart, onPlayingChange });
        expect(onPlayingChange).not.toHaveBeenCalled();
        await click(START);
        await press("Escape");
        expect(document.querySelector(".sr-pause")).not.toBeNull();
        expect(onPlayingChange.mock.calls).toEqual([[true]]);
        await click(".sr-pause .sr-btn--ghost");
        expect(phase()).toBe("menu");
        expect(onPlayingChange.mock.calls).toEqual([[true], [false]]);

        await click(COMPETITIVE);
        await click(START);
        await press("Escape");
        expect(phase()).toBe("abandoned");
        await click(".sr-abandoned .sr-btn--primary");
        expect(phase()).toBe("play");
        expect(beforeStart).toHaveBeenCalledTimes(3);
        expect(onPlayingChange.mock.calls.slice(2)).toEqual([[true], [false], [true]]);
    });

    it("ends the session when the game is unmounted", async () => {
        const onPlayingChange = vi.fn();
        await mount({ onPlayingChange });
        await click(START);
        await act(async () => root.render(null));
        expect(onPlayingChange).toHaveBeenLastCalledWith(false);
    });
});

describe("on this site", () => {
    it("checks before a session, shows nothing during it, then names the new game version", async () => {
        const requests: string[] = [];
        vi.stubGlobal(
            "fetch",
            vi.fn(async (url: string) => {
                requests.push(url);
                return url === "/version.json"
                    ? { ok: true, json: async () => ({ deployId: "b", modules: { "sage-range": "99.0.0" } }) }
                    : { ok: false };
            }),
        );
        const store = createStore({});
        await act(async () =>
            root.render(
                <NextIntlClientProvider locale="en" messages={messages} timeZone="UTC">
                    <StoreContext.Provider value={store}>
                        <UpdateBanner mode="banner" />
                        <RangeClient labels={labels} feedbackLabels={messages.range.feedback} locale="en" />
                    </StoreContext.Provider>
                </NextIntlClientProvider>,
            ),
        );
        const bar = () => document.querySelector(".update-bar");
        expect(requests).not.toContain("/version.json");
        expect(bar()).toBeNull();

        await click(START);
        expect(requests).toContain("/version.json");
        expect(phase()).toBe("play");
        expect(store.getState().availableUpdate?.deployId).toBe("b");
        expect(bar()).toBeNull();
        await press("Escape");
        expect(document.querySelector(".sr-pause")).not.toBeNull();
        expect(bar()).toBeNull();

        await click(".sr-pause .sr-btn--ghost");
        expect(phase()).toBe("menu");
        expect(bar()?.textContent).toContain("New Sage Range version: 99.0.0.");
        expect(bar()?.querySelector("a")).toBeNull();

        // Hidden again during the next session.
        await click(START);
        expect(phase()).toBe("play");
        expect(bar()).toBeNull();
    });

    it("declares the game's own version, with its sentence in every locale", async () => {
        expect(MODULES).toContainEqual({ id: "sage-range", version: GAME_VERSION, notesHref: null });
        expect(GAME_VERSION).toMatch(/^\d+\.\d+\.\d+$/);
        for (const locale of ["de", "en", "es", "fr", "it", "pt"]) {
            const { default: catalogue } = await import(`../../messages/${locale}.json`);
            for (const { id } of MODULES) expect(catalogue.update.modules[id]).toContain("{version}");
        }
    });
});
