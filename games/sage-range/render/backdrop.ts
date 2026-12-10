// The static part of the range (blurred picture, sky, floor, lanes, back wall, rail bars), painted
// once into an offscreen bitmap at the canvas resolution and drawn as one image every frame. Blurring
// the picture on every frame cost ~25 ms at 3840x2160; the bitmap is rebuilt only when the canvas
// size, the picture (once it has loaded) or the target size changes.
import { ARENA_HEIGHT, ARENA_WIDTH, RAILS } from "../core/config";

export const HORIZON = 330;
export const VANISH_X = ARENA_WIDTH / 2;
/** Blur of the picture, in bitmap pixels (as `ctx.filter` applies it). */
const BLUR_PX = 6;
/** Where `ctx.filter` is unsupported, the picture goes through a copy this many times smaller. */
const FALLBACK_SHRINK = 8;

/** Top of the bar a rail's targets stand behind. */
export function railLineY(rail: { y: number; scale: number }, targetSize: number): number {
    return rail.y + Math.round((targetSize * rail.scale) / 100) + 6;
}

/** Makes an empty canvas (injected by the tests). */
export type MakeCanvas = () => HTMLCanvasElement;

export interface BackdropCache {
    key: string;
    layer: HTMLCanvasElement | null;
    make: MakeCanvas;
}

const defaultMake: MakeCanvas = () => document.createElement("canvas");

export function createBackdropCache(make: MakeCanvas = defaultMake): BackdropCache {
    return { key: "", layer: null, make };
}

/**
 * The static range as a bitmap covering the arena, or null when no 2D canvas can be made (the caller
 * then paints the range directly, without the picture).
 */
export function backdropLayer(
    cache: BackdropCache,
    view: { dpr: number; scale: number },
    picture: HTMLImageElement | null,
    targetSize: number,
): HTMLCanvasElement | null {
    const px = view.dpr * view.scale;
    const width = Math.max(1, Math.round(ARENA_WIDTH * px));
    const height = Math.max(1, Math.round(ARENA_HEIGHT * px));
    const ready = picture !== null && picture.complete && picture.naturalWidth > 0;
    const key = `${width}x${height}|${ready ? picture.src : ""}|${targetSize}`;
    if (cache.key === key) return cache.layer;
    cache.key = key;

    const canvas = cache.layer ?? cache.make();
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
        cache.layer = null;
        return null;
    }
    ctx.setTransform(width / ARENA_WIDTH, 0, 0, height / ARENA_HEIGHT, 0, 0);
    ctx.clearRect(0, 0, ARENA_WIDTH, ARENA_HEIGHT);
    if (ready) paintPicture(ctx, picture, cache.make, px);
    paintRange(ctx, targetSize);
    cache.layer = canvas;
    return canvas;
}

/** The optional picture, dimmed and blurred: it sets the mood, it must never show shapes a player could take for targets. */
function paintPicture(ctx: CanvasRenderingContext2D, picture: HTMLImageElement, make: MakeCanvas, px: number): void {
    const k = Math.max(ARENA_WIDTH / picture.naturalWidth, ARENA_HEIGHT / picture.naturalHeight);
    const w = picture.naturalWidth * k;
    const h = picture.naturalHeight * k;
    const x = (ARENA_WIDTH - w) / 2;
    const y = (ARENA_HEIGHT - h) / 2;
    ctx.globalAlpha = 0.36;
    if (typeof ctx.filter === "string") {
        ctx.filter = `blur(${BLUR_PX}px)`;
        ctx.drawImage(picture, x, y, w, h);
        ctx.filter = "none";
    } else {
        // Safari before canvas filters: shrink, then smooth back up (a cheap blur).
        const small = make();
        small.width = Math.max(1, Math.round((w * px) / FALLBACK_SHRINK));
        small.height = Math.max(1, Math.round((h * px) / FALLBACK_SHRINK));
        const sctx = small.getContext("2d");
        if (sctx) {
            sctx.drawImage(picture, 0, 0, small.width, small.height);
            ctx.imageSmoothingEnabled = true;
            ctx.drawImage(small, x, y, w, h);
        }
    }
    ctx.globalAlpha = 1;
}

/** The drawn range: sky, floor with perspective lanes, back wall, rail bars (labels stay per frame). */
export function paintRange(ctx: CanvasRenderingContext2D, targetSize: number): void {
    const sky = ctx.createLinearGradient(0, 0, 0, HORIZON);
    sky.addColorStop(0, "rgba(16,16,16,0.85)");
    sky.addColorStop(1, "rgba(25,25,25,0.55)");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, ARENA_WIDTH, HORIZON);

    const floor = ctx.createLinearGradient(0, HORIZON, 0, ARENA_HEIGHT);
    floor.addColorStop(0, "rgba(30,22,15,0.82)");
    floor.addColorStop(1, "rgba(12,10,8,0.95)");
    ctx.fillStyle = floor;
    ctx.fillRect(0, HORIZON, ARENA_WIDTH, ARENA_HEIGHT - HORIZON);
    ctx.strokeStyle = "rgba(249,115,22,0.12)";
    ctx.lineWidth = 1.5;
    for (let i = -8; i <= 8; i += 1) {
        ctx.beginPath();
        ctx.moveTo(VANISH_X + i * 26, HORIZON);
        ctx.lineTo(VANISH_X + i * 240, ARENA_HEIGHT);
        ctx.stroke();
    }

    ctx.fillStyle = "rgba(255,255,255,0.05)";
    ctx.fillRect(0, HORIZON - 2, ARENA_WIDTH, 2);
    RAILS.forEach((rail, i) => {
        const y = railLineY(rail, targetSize);
        ctx.fillStyle = "rgba(10,10,10,0.9)";
        ctx.fillRect(0, y, ARENA_WIDTH, 10 + i * 4);
        ctx.fillStyle = `rgba(249,115,22,${0.25 + i * 0.12})`;
        ctx.fillRect(0, y, ARENA_WIDTH, 2);
    });
}
