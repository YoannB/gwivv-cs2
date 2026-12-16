// When the home video player loads and with which URL (lib/video-embed.ts, docs/seo-layout.md →
// Detach-on-scroll video player → Loading).
import { embedSrc, playerCommand, shouldMountPlayer, VIDEO_WARM_MARGIN, YT_ORIGIN } from "@/lib/video-embed";
import { describe, expect, it } from "vitest";

describe("shouldMountPlayer", () => {
    it("on screen: mounts at once, even before the page finished loading (as before)", () => {
        expect(shouldMountPlayer({ pageLoaded: false, near: true, visible: true })).toBe(true);
    });

    it("only near: mounts ahead once the page has loaded, never before (LCP first)", () => {
        expect(shouldMountPlayer({ pageLoaded: false, near: true, visible: false })).toBe(false);
        expect(shouldMountPlayer({ pageLoaded: true, near: true, visible: false })).toBe(true);
    });

    it("far away: waits, loaded page or not", () => {
        expect(shouldMountPlayer({ pageLoaded: true, near: false, visible: false })).toBe(false);
        expect(shouldMountPlayer({ pageLoaded: false, near: false, visible: false })).toBe(false);
    });

    it("warms about one screen below the viewport", () => {
        expect(VIDEO_WARM_MARGIN).toBe("0px 0px 100% 0px");
    });
});

describe("embedSrc", () => {
    it("autoplays when mounted on screen, loads paused when mounted ahead", () => {
        const on = new URL(embedSrc("abc", true));
        const off = new URL(embedSrc("abc", false));
        expect(on.origin).toBe(YT_ORIGIN);
        expect(on.pathname).toBe("/embed/abc");
        expect(on.searchParams.get("autoplay")).toBe("1");
        expect(off.searchParams.get("autoplay")).toBe("0");
        for (const url of [on, off]) {
            expect(url.searchParams.get("enablejsapi")).toBe("1");
            expect(url.searchParams.get("mute")).toBe("1");
            expect(url.searchParams.get("playlist")).toBe("abc");
        }
    });
});

describe("playerCommand", () => {
    it("plays when visible, pauses otherwise (iframe API message)", () => {
        expect(JSON.parse(playerCommand(true))).toEqual({ event: "command", func: "playVideo", args: "" });
        expect(JSON.parse(playerCommand(false))).toEqual({ event: "command", func: "pauseVideo", args: "" });
    });
});
