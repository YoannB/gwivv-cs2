"use client";

import Image from "next/image";
import { useState } from "react";

// Click-to-play facade: the thumbnail and a play button first, the player only once the visitor
// asks for it (nothing loaded before the click). Two players: a local `video` file (the site's own
// copy of a clip) played by the browser, or a provider's `embed` iframe (YouTube). Labels arrive as
// props, so the component needs no client messages. The click replaces the focused button with the
// player, so the player takes the focus (a ref callback, not an effect): a keyboard user stays on
// the video instead of falling back to the top of the page.
const focusOnMount = (el: HTMLElement | null) => el?.focus();

type Source = { video: string; embed?: never } | { embed: string; video?: never };

export function ClipPlayer({
    title,
    thumbnail,
    playLabel,
    ...source
}: {
    title: string;
    thumbnail: string;
    playLabel: string;
} & Source) {
    const [playing, setPlaying] = useState(false);
    return (
        <div className="clip-player">
            {playing ? (
                source.video !== undefined ? (
                    <video
                        ref={focusOnMount}
                        className="clip-player__frame"
                        src={source.video}
                        poster={thumbnail}
                        title={title}
                        aria-label={title}
                        tabIndex={0}
                        controls
                        autoPlay
                        playsInline
                        preload="auto"
                    />
                ) : (
                    <iframe
                        ref={focusOnMount}
                        className="clip-player__frame"
                        src={source.embed}
                        title={title}
                        allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
                        allowFullScreen
                    />
                )
            ) : (
                <button
                    type="button"
                    className="clip-player__poster"
                    aria-label={playLabel}
                    onClick={() => setPlaying(true)}
                >
                    <Image
                        className="clip-player__thumb"
                        src={thumbnail}
                        alt=""
                        width={1920}
                        height={1080}
                        sizes="(max-width: 760px) 100vw, 33vw"
                    />
                    <span className="clip-player__play" aria-hidden="true">
                        <svg viewBox="0 0 24 24" width="28" height="28">
                            <path d="M8 5v14l11-7z" fill="currentColor" />
                        </svg>
                    </span>
                </button>
            )}
        </div>
    );
}
