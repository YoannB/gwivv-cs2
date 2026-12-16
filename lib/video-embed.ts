// When the home video player (components/content/VideoEmbed.tsx) loads, and with which URL. Pure:
// unit-tested at 100% (docs/seo-layout.md → Detach-on-scroll video player → Loading).

/** Privacy-enhanced YouTube origin: the iframe's origin and the postMessage target. */
export const YT_ORIGIN = "https://www.youtube-nocookie.com";

/**
 * How far ahead the player starts loading (IntersectionObserver rootMargin): about one screen below
 * the viewport, so it is ready when the visitor reaches it instead of starting only then.
 */
export const VIDEO_WARM_MARGIN = "0px 0px 100% 0px";

/** Share of the player that must be on screen for it to play (below: paused). */
export const VIDEO_PLAY_THRESHOLD = 0.4;

export interface VideoLoadState {
    /** The page finished loading (window `load` + an idle moment): the player never competes with LCP. */
    pageLoaded: boolean;
    /** Within VIDEO_WARM_MARGIN of the viewport. */
    near: boolean;
    /** At least VIDEO_PLAY_THRESHOLD on screen. */
    visible: boolean;
}

/** Mount the player now? On screen: at once. Only near: once the page has loaded. */
export function shouldMountPlayer({ pageLoaded, near, visible }: VideoLoadState): boolean {
    return visible || (near && pageLoaded);
}

/**
 * The embed URL. `autoplay` is decided once, at mount (changing the src would reload the player):
 * mounted on screen = plays at once; mounted ahead, off screen = loads paused, and the visibility
 * then drives play/pause through the iframe API (enablejsapi=1).
 */
export function embedSrc(videoId: string, autoplay: boolean): string {
    return `${YT_ORIGIN}/embed/${videoId}?enablejsapi=1&autoplay=${autoplay ? 1 : 0}&mute=1&loop=1&playlist=${videoId}&playsinline=1&rel=0&controls=1`;
}

/** The iframe API message that plays (visible) or pauses (off screen) the player. */
export function playerCommand(visible: boolean): string {
    return JSON.stringify({ event: "command", func: visible ? "playVideo" : "pauseVideo", args: "" });
}
