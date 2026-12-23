"use client";
import { Dialog, Icon, Loader } from "@/components/ui";
import { isPlainClick } from "@/lib/plain-click";
import { useRef, useState, type MouseEvent, type ReactNode } from "react";
import { flushSync } from "react-dom";

export interface CoverZoomProps {
    /** Front-matter `imageFull`: the image opened in the modal, and the link's real target. */
    href: string;
    /** Alt text of the full image (the entry's title). */
    alt: string;
    /** Already translated by the server (`entryCover` messages). */
    labels: { open: string; dialog: string; zoomIn: string; zoomOut: string };
    /** The cover itself, rendered by the server. */
    children: ReactNode;
}

// Cover of an entry that has an `imageFull` (docs/articles.md → Cover image). Server-rendered as a
// real link to the image: without JS, or with a modified click, the browser opens the file. A plain
// click opens it in a modal instead; the full image is only requested then.
export function CoverZoom({ href, alt, labels, children }: CoverZoomProps) {
    const [open, setOpen] = useState(false);
    const linkRef = useRef<HTMLAnchorElement>(null);

    function openViewer(e: MouseEvent<HTMLAnchorElement>) {
        if (!isPlainClick(e)) return;
        e.preventDefault();
        setOpen(true);
    }

    return (
        <>
            <a ref={linkRef} href={href} className="article__cover-link" aria-label={labels.open} onClick={openViewer}>
                {children}
                <span className="article__cover-hint" aria-hidden="true">
                    <Icon name="expand" size={18} />
                </span>
            </a>
            <Dialog
                open={open}
                onClose={() => setOpen(false)}
                size="media"
                ariaLabel={labels.dialog}
                returnFocusRef={linkRef}
            >
                <ImageViewer src={href} alt={alt} labels={labels} />
            </Dialog>
        </>
    );
}

// Mounted with the open modal only, so every opening starts fitted to the screen.
function ImageViewer({ src, alt, labels }: { src: string; alt: string; labels: CoverZoomProps["labels"] }) {
    const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
    // Width in px of the enlarged image; null = fitted to the screen.
    const [width, setWidth] = useState<number | null>(null);
    const scrollRef = useRef<HTMLDivElement>(null);
    const imgRef = useRef<HTMLImageElement>(null);
    const zoomed = width !== null;

    // Enlarged = the image's own size, and at least twice the fitted one (an image smaller than the
    // screen, a high-density phone). `at`: the clicked point, kept in the middle of the view.
    function toggleZoom(at?: { clientX: number; clientY: number }) {
        const img = imgRef.current;
        const scroll = scrollRef.current;
        if (!img || !scroll || status !== "ready") return;
        if (zoomed) return setWidth(null);
        const box = img.getBoundingClientRect();
        flushSync(() => setWidth(Math.max(img.naturalWidth, Math.round(box.width * 2))));
        if (!at) return;
        scroll.scrollLeft = ((at.clientX - box.left) / box.width) * scroll.scrollWidth - scroll.clientWidth / 2;
        scroll.scrollTop = ((at.clientY - box.top) / box.height) * scroll.scrollHeight - scroll.clientHeight / 2;
    }

    return (
        <div className="image-viewer">
            {/* The dialog's close button sits at the end of this bar: nothing covers the image. */}
            <div className="image-viewer__bar">
                {status === "ready" ? (
                    <button type="button" className="image-viewer__zoom" onClick={() => toggleZoom()}>
                        {zoomed ? labels.zoomOut : labels.zoomIn}
                    </button>
                ) : null}
            </div>
            {/* Focusable while it scrolls: the arrow keys move the enlarged image. */}
            <div
                ref={scrollRef}
                className={zoomed ? "image-viewer__scroll is-zoomed" : "image-viewer__scroll"}
                {...(zoomed ? { tabIndex: 0, role: "group", "aria-label": labels.dialog } : {})}
            >
                {status === "loading" ? <Loader showText={false} /> : null}
                {/* The click is a pointer shortcut of the zoom button above. */}
                {/* eslint-disable-next-line @next/next/no-img-element -- static public asset of unknown size */}
                <img
                    ref={imgRef}
                    src={src}
                    alt={alt}
                    className={zoomed ? "image-viewer__img is-zoomed" : "image-viewer__img"}
                    style={zoomed ? { width } : undefined}
                    onLoad={() => setStatus("ready")}
                    onError={() => setStatus("error")}
                    onClick={toggleZoom}
                />
            </div>
        </div>
    );
}
