// CoverZoom (docs/articles.md → Cover image): a real link server-side; with JS a plain click opens the
// full image in the neutral Dialog, a modified click is left to the browser. Real React root in
// jsdom, real Dialog (MUI), so the focus return and the close paths are the shipped ones. Layout
// (fit to screen, scrolling) is checked by tests/e2e/article-cover.spec.ts.
import { CoverZoom } from "@/components/content/CoverZoom";
import messages from "@/messages/en.json";
import { NextIntlClientProvider } from "next-intl";
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// next-intl navigation is not resolvable under Vitest (reached through the components/ui barrel).
vi.mock("@/i18n/routing", () => ({
    Link: ({ children }: { children: ReactNode }) => children,
    usePathname: () => "/",
    useRouter: () => ({ replace: () => undefined }),
    getPathname: () => "/",
    routing: { locales: ["en"], defaultLocale: "en" },
}));

const FULL = "/articles/demo/full.png";
const ui = (
    <NextIntlClientProvider locale="en" messages={messages}>
        <CoverZoom href={FULL} alt="My entry" labels={messages.entryCover}>
            {/* eslint-disable-next-line @next/next/no-img-element -- test fixture */}
            <img src="/articles/demo/cover.png" alt="" className="article__cover" />
        </CoverZoom>
    </NextIntlClientProvider>
);

let root: Root | null = null;
let container: HTMLDivElement;

const link = () => container.querySelector<HTMLAnchorElement>("a.article__cover-link")!;
const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]');
const full = () => document.querySelector<HTMLImageElement>(".image-viewer__img");
const zoom = () => document.querySelector<HTMLButtonElement>(".image-viewer__zoom");
const scroller = () => document.querySelector<HTMLElement>(".image-viewer__scroll")!;

async function click(el: Element, init: MouseEventInit = {}) {
    let prevented = false;
    // After React (bubbling to window): record, then stop jsdom's unimplemented navigation.
    const guard = (e: Event) => {
        prevented = e.defaultPrevented;
        e.preventDefault();
    };
    window.addEventListener("click", guard);
    await act(async () => {
        el.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
        el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0, ...init }));
    });
    window.removeEventListener("click", guard);
    return prevented;
}

const closed = () => vi.waitFor(() => expect(dialog()).toBeNull());

async function openLoaded(naturalWidth: number, fitWidth: number) {
    await click(link());
    const img = full()!;
    Object.defineProperty(img, "naturalWidth", { value: naturalWidth });
    img.getBoundingClientRect = () => new DOMRect(0, 0, fitWidth, 400);
    await act(async () => void img.dispatchEvent(new Event("load")));
    return img;
}

beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => root!.render(ui));
});

afterEach(() => {
    act(() => root?.unmount());
    root = null;
    container.remove();
});

describe("CoverZoom — server markup (no JS)", () => {
    it("is a named link to the full image around the cover, without the full image itself", () => {
        const doc = new DOMParser().parseFromString(renderToStaticMarkup(ui), "text/html");
        const a = doc.querySelector("a")!;
        expect(a.getAttribute("href")).toBe(FULL);
        expect(a.getAttribute("aria-label")).toBe("Enlarge the image");
        expect(a.querySelector("img.article__cover")).not.toBeNull();
        expect(doc.querySelectorAll("img")).toHaveLength(1);
    });
});

describe("CoverZoom — opening", () => {
    it("a plain click opens the named modal and only then renders the full image", async () => {
        expect(full()).toBeNull();
        expect(await click(link())).toBe(true);
        expect(dialog()?.getAttribute("aria-label")).toBe("Enlarged image");
        expect(dialog()?.hasAttribute("aria-labelledby")).toBe(false);
        expect(full()?.getAttribute("src")).toBe(FULL);
        expect(full()?.alt).toBe("My entry");
    });

    it.each([
        ["ctrl", { ctrlKey: true }],
        ["meta", { metaKey: true }],
        ["shift", { shiftKey: true }],
        ["middle button", { button: 1 }],
    ])("a %s click is left to the browser", async (_name, init) => {
        expect(await click(link(), init)).toBe(false);
        expect(dialog()).toBeNull();
    });
});

describe("CoverZoom — closing", () => {
    it.each<[string, () => Promise<unknown>]>([
        ["the close button", () => click(document.querySelector('button[aria-label="Close"]')!)],
        ["a click outside", () => click(document.querySelector(".MuiDialog-container")!)],
        [
            "Escape",
            () =>
                act(
                    async () =>
                        void dialog()!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })),
                ),
        ],
    ])("%s closes it and gives the focus back to the cover without scrolling", async (_name, close) => {
        await click(link());
        const focus = vi.spyOn(link(), "focus");
        await close();
        await closed();
        expect(document.activeElement).toBe(link());
        expect(focus.mock.calls).toEqual([[{ preventScroll: true }]]);
    });
});

describe("CoverZoom — zoom", () => {
    it("offers no zoom while loading or after an error", async () => {
        await click(link());
        expect(document.querySelector(".loader")).not.toBeNull();
        expect(zoom()).toBeNull();
        await click(full()!);
        expect(full()!.style.width).toBe("");
        await act(async () => void full()!.dispatchEvent(new Event("error")));
        expect(document.querySelector(".loader")).toBeNull();
        expect(zoom()).toBeNull();
    });

    it("the button toggles between fitted and the image's own size, in a focusable scroll area", async () => {
        const img = await openLoaded(1080, 300);
        expect(zoom()!.textContent).toBe("Zoom in");
        expect(scroller().hasAttribute("tabindex")).toBe(false);
        await click(zoom()!);
        expect(img.style.width).toBe("1080px");
        expect(zoom()!.textContent).toBe("Fit to screen");
        expect(scroller().tabIndex).toBe(0);
        await click(zoom()!);
        expect(img.style.width).toBe("");
        expect(scroller().hasAttribute("tabindex")).toBe(false);
    });

    it("an image smaller than twice its fitted size is doubled", async () => {
        const img = await openLoaded(320, 300);
        await click(zoom()!);
        expect(img.style.width).toBe("600px");
    });

    it("a click on the image zooms on the clicked point", async () => {
        const img = await openLoaded(1080, 300);
        const size = { scrollWidth: 1080, scrollHeight: 1440, clientWidth: 300, clientHeight: 400 };
        for (const [key, value] of Object.entries(size)) Object.defineProperty(scroller(), key, { value });
        await click(img, { clientX: 150, clientY: 200 });
        expect(scroller().scrollLeft).toBe(390);
        expect(scroller().scrollTop).toBe(520);
    });
});
