"use client";

import {
    embedSrc,
    playerCommand,
    shouldMountPlayer,
    VIDEO_PLAY_THRESHOLD,
    VIDEO_WARM_MARGIN,
    YT_ORIGIN,
} from "@/lib/video-embed";
import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { preconnect } from "react-dom";

/** Play (visible) or pause the player through the iframe API; ignored until the player is ready. */
function postCommand(iframe: HTMLIFrameElement | null, visible: boolean) {
    iframe?.contentWindow?.postMessage(playerCommand(visible), YT_ORIGIN);
}

// Loading (docs/seo-layout.md → Detach-on-scroll video player, lib/video-embed.ts):
// - pageLoaded: the window `load` event fired and the browser had an idle moment. Only then is the
//   YouTube origin preconnected and may the player load ahead: it never takes bandwidth from the
//   page's own first paint (LCP).
// - near: the player is within about one screen of the viewport (VIDEO_WARM_MARGIN): it loads
//   ahead, paused (autoplay=0), so it is ready when reached instead of starting only then.
// - visible: at least 40% on screen; drives play/pause through the iframe API (postMessage),
//   without unmounting the iframe. On screen before the page loaded: mounted at once, playing.
//
// mounted: null until the first mount, then sticky (the iframe is never unmounted again, so no
// reset to 0). It records the autoplay decided at that moment: the src never changes afterwards.
//
// The poster is shown only as long as the iframe has never been mounted.
//
// Note: the figcaption is rendered by the parent (SeoResources), in the flow,
// so that the video block placeholder matches the video to the pixel
// (constant block height => no jump of the content below the block when
// switching flow <-> fixed). The `caption` prop is only used for the iframe's
// accessible name (title).
export function VideoEmbed({
    videoId,
    short = false,
    caption,
}: {
    videoId: string;
    short?: boolean;
    caption?: string;
}) {
    const wrapRef = useRef<HTMLElement>(null);
    const iframeRef = useRef<HTMLIFrameElement>(null);
    const [pageLoaded, setPageLoaded] = useState(false);
    const [near, setNear] = useState(false);
    const [visible, setVisible] = useState(false);
    const [mounted, setMounted] = useState<{ autoplay: boolean } | null>(null);

    // State adjustment during render (sticky first mount), not a setState in an effect.
    if (mounted === null && shouldMountPlayer({ pageLoaded, near, visible })) {
        setMounted({ autoplay: visible });
    }

    const maxresPoster = `https://i.ytimg.com/vi/${videoId}/maxresdefault.jpg`;
    const fallbackPoster = `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

    // Poster state derived from props: allows switching to the fallback without going back
    // through a native <img>, and without setState in an effect.
    const [posterState, setPosterState] = useState<{
        videoId: string;
        src: string;
    }>({
        videoId,
        src: maxresPoster,
    });

    // If videoId changes, reset the poster for the new video.
    // This is a state adjustment during render, allowed by React to
    // derive state from props, not a setState in an effect.
    if (posterState.videoId !== videoId) {
        setPosterState({
            videoId,
            src: maxresPoster,
        });
    }

    const posterSrc = posterState.videoId === videoId ? posterState.src : maxresPoster;

    // Page loaded + an idle moment (never during the first paint): preconnect, then allow loading ahead.
    useEffect(() => {
        let idle = 0;
        let timer = 0;
        const done = () => {
            preconnect(YT_ORIGIN);
            setPageLoaded(true);
        };
        const ready = () => {
            if (typeof window.requestIdleCallback === "function") {
                idle = window.requestIdleCallback(done, { timeout: 2000 });
            } else {
                timer = window.setTimeout(done, 200);
            }
        };
        if (document.readyState === "complete") ready();
        else window.addEventListener("load", ready, { once: true });
        return () => {
            window.removeEventListener("load", ready);
            if (idle) window.cancelIdleCallback(idle);
            window.clearTimeout(timer);
        };
    }, []);

    useEffect(() => {
        const el = wrapRef.current;
        if (!el) return;
        const play = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), {
            threshold: VIDEO_PLAY_THRESHOLD,
        });
        const warm = new IntersectionObserver(([entry]) => setNear(entry.isIntersecting), {
            rootMargin: VIDEO_WARM_MARGIN,
        });
        play.observe(el);
        warm.observe(el);
        return () => {
            play.disconnect();
            warm.disconnect();
        };
    }, []);

    useEffect(() => {
        if (mounted === null) return;
        postCommand(iframeRef.current, visible);
    }, [visible, mounted]);

    return (
        <figure ref={wrapRef} className={`video-embed ${short ? "is-short" : "is-normal"}`}>
            <div className="video-embed__frame">
                {mounted ? (
                    <iframe
                        ref={iframeRef}
                        src={embedSrc(videoId, mounted.autoplay)}
                        // A command sent before the player loaded is lost: repeat the current one.
                        onLoad={(e) => postCommand(e.currentTarget, visible)}
                        title={caption ?? videoId}
                        allow="autoplay; encrypted-media; picture-in-picture"
                        allowFullScreen
                    />
                ) : (
                    <Image
                        className="video-embed__poster-img"
                        src={posterSrc}
                        alt=""
                        width={480}
                        height={short ? 853 : 270}
                        sizes="(max-width: 768px) 100vw, 480px"
                        decoding="async"
                        onError={() => {
                            if (posterSrc !== fallbackPoster) {
                                setPosterState({
                                    videoId,
                                    src: fallbackPoster,
                                });
                            }
                        }}
                    />
                )}
            </div>
        </figure>
    );
}
