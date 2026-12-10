// Canvas rendering of the range: everything is drawn in code (no image asset is required; an
// optional backdrop picture can sit under the drawing). Reads the engine state, never changes it.
import { ARENA_HEIGHT, ARENA_WIDTH, EMERGE_TICKS, RAILS, RETREAT_TICKS } from "../core/config";
import { looksValid, type GameState, type Target } from "../core/engine";
import { crosshairGeometry, type CrosshairSettings } from "../core/settings";
import { backdropLayer, paintRange, railLineY, VANISH_X, type BackdropCache } from "./backdrop";
import { drawFx, type Fx } from "./fx";
import { PALETTE } from "./palette";

/** Maps the virtual arena onto the canvas (letterboxed). */
export interface View {
    /** Canvas size in CSS pixels. */
    width: number;
    height: number;
    dpr: number;
    scale: number;
    offsetX: number;
    offsetY: number;
}

export function computeView(width: number, height: number, dpr: number): View {
    const scale = Math.min(width / ARENA_WIDTH, height / ARENA_HEIGHT);
    return {
        width,
        height,
        dpr,
        scale,
        offsetX: (width - ARENA_WIDTH * scale) / 2,
        offsetY: (height - ARENA_HEIGHT * scale) / 2,
    };
}

/** Pixels the game canvas may hold, about a 1920 x 1080 screen: bounds the work per frame on any display. */
export const MAX_CANVAS_PIXELS = 1920 * 1080;

/**
 * Device pixels per CSS pixel for a canvas of `width` x `height` CSS pixels: the screen's ratio, at most 2,
 * lowered further so the bitmap never exceeds MAX_CANVAS_PIXELS (a 4K or high-density screen draws a
 * slightly softer image instead of four times the pixels).
 */
export function canvasDpr(width: number, height: number, deviceDpr: number): number {
    const dpr = Math.min(deviceDpr || 1, 2);
    const area = width * height;
    return area * dpr * dpr > MAX_CANVAS_PIXELS ? Math.sqrt(MAX_CANVAS_PIXELS / area) : dpr;
}

/** CSS-pixel point on the canvas → arena point, or null in the letterbox. */
export function toArena(view: View, x: number, y: number): { x: number; y: number } | null {
    const ax = Math.round((x - view.offsetX) / view.scale);
    const ay = Math.round((y - view.offsetY) / view.scale);
    if (ax < 0 || ay < 0 || ax > ARENA_WIDTH || ay > ARENA_HEIGHT) return null;
    return { x: ax, y: ay };
}

const DISTANCES = ["50 m", "25 m", "10 m"];

export interface FrameInput {
    state: GameState;
    fx: Fx;
    view: View;
    /** Pointer in CSS pixels, null when outside the canvas. */
    pointer: { x: number; y: number } | null;
    backdrop: HTMLImageElement | null;
    /** The static range, painted once and reused (`render/backdrop.ts`). */
    backdropCache: BackdropCache;
    font: string;
    /** Countdown digit to show (3, 2, 1), or null. */
    countdown: number | null;
    crosshair: CrosshairSettings;
    nowMs: number;
    /**
     * Render interpolation: how far real time is between the last two ticks (0..1, the
     * simulation's leftover time / TICK_MS), and each target's x before the last tick, by id.
     */
    alpha: number;
    prevX: ReadonlyMap<number, number>;
}

/**
 * Where to draw a target that moved from `prev` to `x` during the last tick, `alpha` of the way
 * into the next one: the engine moves in 1/60 s steps, a 144 Hz screen draws in between. Without a
 * previous position (spawned on the last tick) it is drawn where it is. Render only: the hit test
 * stays on the tick grid.
 */
export function interpolatedX(x: number, prev: number | undefined, alpha: number): number {
    return prev === undefined ? x : prev + (x - prev) * alpha;
}

export function drawFrame(ctx: CanvasRenderingContext2D, input: FrameInput): void {
    const { view, fx, state } = input;
    ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
    ctx.fillStyle = "#070707";
    ctx.fillRect(0, 0, view.width, view.height);

    ctx.setTransform(
        view.dpr * view.scale,
        0,
        0,
        view.dpr * view.scale,
        view.dpr * view.offsetX,
        view.dpr * view.offsetY,
    );
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, ARENA_WIDTH, ARENA_HEIGHT);
    ctx.clip();

    drawRange(ctx, input);
    // Drawn time, in ticks: between the state before the last tick and the current one.
    const time = state.tick - 1 + input.alpha;
    const ordered = [...state.targets].sort((a, b) => a.rail - b.rail);
    for (const target of ordered) {
        const x = interpolatedX(target.x, input.prevX.get(target.id), input.alpha);
        drawTarget(ctx, x === target.x ? target : { ...target, x }, time, input.nowMs);
    }
    drawFx(ctx, fx, input.font);
    drawPenalty(ctx, state);
    if (input.countdown !== null) drawCountdown(ctx, input.countdown, input.font);
    ctx.restore();

    ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
    if (input.pointer) drawCrosshair(ctx, input.pointer.x, input.pointer.y, fx.recoil, input.crosshair);
}

function drawRange(ctx: CanvasRenderingContext2D, input: FrameInput): void {
    const { state, font, nowMs } = input;
    const layer = backdropLayer(input.backdropCache, input.view, input.backdrop, state.config.size);
    if (layer) ctx.drawImage(layer, 0, 0, ARENA_WIDTH, ARENA_HEIGHT);
    else paintRange(ctx, state.config.size);

    // Ceiling light bars, converging to the back wall (they flicker: drawn per frame).
    for (let i = 0; i < 5; i += 1) {
        const y = 30 + i * 52;
        const half = 520 - i * 80;
        const glow = 0.35 - i * 0.05 + Math.sin(nowMs / 900 + i) * 0.03;
        ctx.fillStyle = `rgba(255,191,85,${glow})`;
        ctx.fillRect(VANISH_X - half, y, half * 2, 4 - i * 0.5);
    }

    // Distance labels (per frame: the display font may load after the layer was painted).
    RAILS.forEach((rail, i) => {
        ctx.fillStyle = "rgba(242,240,235,0.35)";
        ctx.font = `600 ${14 + i * 3}px ${font}`;
        ctx.textAlign = "left";
        ctx.textBaseline = "bottom";
        ctx.fillText(DISTANCES[i], 18, railLineY(rail, state.config.size) - 4);
    });

    // Session progress, a thin bar along the top.
    const left = 1 - state.tick / state.config.durationTicks;
    ctx.fillStyle = "rgba(255,255,255,0.06)";
    ctx.fillRect(0, 0, ARENA_WIDTH, 4);
    ctx.fillStyle = left < 10 / 60 ? PALETTE.danger : PALETTE.orange;
    ctx.fillRect(0, 0, ARENA_WIDTH * left, 4);
}

/** How far the target is raised: 0 hidden behind its rail, 1 fully up. */
function raise(target: Target, time: number): number {
    const elapsed = Math.max(0, time - target.phaseStart);
    if (target.phase === "emerge") return Math.min(1, elapsed / EMERGE_TICKS);
    if (target.phase === "retreat") return Math.max(0, 1 - elapsed / RETREAT_TICKS);
    return 1;
}

/** Generic range silhouette (bust): torso, neck, head. The same shapes as the engine's hit zones (`hitZone`). */
function silhouette(ctx: CanvasRenderingContext2D, t: Target): void {
    ctx.beginPath();
    ctx.roundRect(t.x - t.bodyA, t.y - t.bodyB, t.bodyA * 2, t.bodyB * 2, t.corner);
    ctx.rect(t.x - t.neckA, t.y - t.headDy, t.neckA * 2, t.headDy - t.bodyB + 2);
    ctx.moveTo(t.x + t.headR, t.y - t.headDy);
    ctx.arc(t.x, t.y - t.headDy, t.headR, 0, Math.PI * 2);
}

/**
 * Armour, drawn only when worn: a vest plate on the torso, a helmet shell over the head. Both stay
 * inside the silhouette: a helmet never makes the head (its hit zone) look bigger than it is.
 */
function gear(ctx: CanvasRenderingContext2D, t: Target, color: string): void {
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = Math.max(1.5, t.size * 0.05);
    if (t.vest) {
        ctx.beginPath();
        ctx.roundRect(t.x - t.bodyA * 0.6, t.y - t.bodyB * 0.75, t.bodyA * 1.2, t.bodyB * 1.25, t.corner * 0.5);
        ctx.moveTo(t.x - t.bodyA * 0.6, t.y - t.bodyB * 0.2);
        ctx.lineTo(t.x + t.bodyA * 0.6, t.y - t.bodyB * 0.2);
        ctx.stroke();
    }
    if (t.helmet) {
        // The dome of the head down to just below its centre, closed by a straight brim (a chord).
        ctx.beginPath();
        ctx.arc(t.x, t.y - t.headDy, t.headR, Math.PI * 0.94, Math.PI * 2.06);
        ctx.closePath();
        ctx.fill();
    }
}

function drawTarget(ctx: CanvasRenderingContext2D, t: Target, time: number, nowMs: number): void {
    const up = raise(t, time);
    if (up <= 0) return;
    const railY = t.y + t.bodyB + 6;
    const drop = (1 - up) * (t.bodyB + t.headDy + t.headR + 8);

    ctx.save();
    ctx.beginPath();
    ctx.rect(t.x - t.size * 3, 0, t.size * 6, railY);
    ctx.clip();
    ctx.translate(0, drop);

    // Post.
    ctx.fillStyle = "#2b2b2b";
    ctx.fillRect(t.x - 3, t.y + t.bodyB - 4, 6, 14);

    const revealed = t.phase !== "emerge" && !(t.phase === "retreat" && t.outcome === "early" && t.openedAt === null);
    const valid = revealed && looksValid(t);
    const open = t.phase === "open";

    if (!revealed) {
        silhouette(ctx, t);
        ctx.fillStyle = "#1d1d1d";
        ctx.fill();
        ctx.strokeStyle = "#4a4a4a";
        ctx.lineWidth = 2;
        ctx.stroke();
    } else if (valid) {
        const grad = ctx.createLinearGradient(t.x, t.y - t.headDy - t.headR, t.x, t.y + t.bodyB);
        grad.addColorStop(0, PALETTE.orangeBright);
        grad.addColorStop(1, PALETTE.orange);
        ctx.globalAlpha = open ? 1 : 0.5;
        silhouette(ctx, t);
        ctx.fillStyle = grad;
        ctx.fill();
        if (open) {
            // A bright outline marks it open (no blurred glow: shadows are costly on small GPUs).
            ctx.strokeStyle = PALETTE.orangeBright;
            ctx.lineWidth = 3;
            ctx.stroke();
        }
        // Head core and body rings: the scoring zones.
        ctx.beginPath();
        ctx.arc(t.x, t.y - t.headDy, t.headR * 0.55, 0, Math.PI * 2);
        ctx.fillStyle = PALETTE.amber;
        ctx.fill();
        gear(ctx, t, "rgba(16,16,16,0.5)");
        ctx.globalAlpha = 1;
        if (t.hp === 1) drawCrack(ctx, t);
    } else {
        silhouette(ctx, t);
        ctx.fillStyle = "#262626";
        ctx.fill();
        ctx.save();
        ctx.clip();
        ctx.strokeStyle = "rgba(136,136,136,0.45)";
        ctx.lineWidth = 3;
        for (let k = -t.size * 3; k < t.size * 3; k += 10) {
            ctx.beginPath();
            ctx.moveTo(t.x + k, t.y - t.headDy - t.headR);
            ctx.lineTo(t.x + k + t.size * 2, t.y + t.bodyB);
            ctx.stroke();
        }
        ctx.restore();
        silhouette(ctx, t);
        ctx.strokeStyle = PALETTE.grey;
        ctx.lineWidth = 2;
        ctx.stroke();
        gear(ctx, t, "rgba(136,136,136,0.55)");
        // No-shoot mark on the chest.
        const r = t.bodyA * 0.55;
        ctx.strokeStyle = PALETTE.offWhite;
        ctx.lineWidth = Math.max(2, t.size * 0.08);
        ctx.beginPath();
        ctx.arc(t.x, t.y, r, 0, Math.PI * 2);
        ctx.moveTo(t.x - r * 0.7, t.y - r * 0.7);
        ctx.lineTo(t.x + r * 0.7, t.y + r * 0.7);
        ctx.stroke();
    }
    ctx.restore();

    // Timing ring: fills while the target holds (wait), then drains while it is open (shoot).
    if (t.phase === "guard" && revealed) {
        // Full ring = ready, but the opening itself comes after a hidden hold: wait for it.
        const k = Math.min(1, (time - t.phaseStart) / Math.max(1, t.guardTicks));
        const a = k < 1 ? 0.55 : 0.45 + Math.sin(nowMs / 140) * 0.2;
        ring(ctx, t, k, valid ? `rgba(255,191,85,${a})` : "rgba(136,136,136,0.4)", true);
    } else if (open) {
        const k = 1 - (time - t.phaseStart) / t.openTicks;
        const pulse = 0.75 + Math.sin(nowMs / 60) * 0.25;
        ring(ctx, t, k, valid ? `rgba(255,191,85,${pulse})` : "rgba(136,136,136,0.55)", false);
    }
}

function ring(ctx: CanvasRenderingContext2D, t: Target, k: number, color: string, dashed: boolean): void {
    const r = t.bodyB + t.headDy * 0.35;
    const cy = t.y - t.headDy * 0.35;
    ctx.strokeStyle = color;
    ctx.lineWidth = dashed ? 2 : 3;
    ctx.setLineDash(dashed ? [6, 6] : []);
    ctx.beginPath();
    ctx.arc(t.x, cy, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * k);
    ctx.stroke();
    ctx.setLineDash([]);
}

function drawCrack(ctx: CanvasRenderingContext2D, t: Target): void {
    ctx.strokeStyle = "rgba(16,16,16,0.8)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(t.x - t.bodyA * 0.4, t.y - t.bodyB * 0.3);
    ctx.lineTo(t.x, t.y);
    ctx.lineTo(t.x - t.bodyA * 0.1, t.y + t.bodyB * 0.4);
    ctx.moveTo(t.x, t.y);
    ctx.lineTo(t.x + t.bodyA * 0.45, t.y + t.bodyB * 0.1);
    ctx.stroke();
}

function drawPenalty(ctx: CanvasRenderingContext2D, state: GameState): void {
    const since = state.tick - state.penaltyTick;
    if (since > 40) return;
    const a = 0.35 * (1 - since / 40);
    const g = ctx.createRadialGradient(
        ARENA_WIDTH / 2,
        ARENA_HEIGHT / 2,
        ARENA_HEIGHT * 0.35,
        ARENA_WIDTH / 2,
        ARENA_HEIGHT / 2,
        ARENA_WIDTH * 0.65,
    );
    g.addColorStop(0, "rgba(255,90,60,0)");
    g.addColorStop(1, `rgba(255,90,60,${a})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, ARENA_WIDTH, ARENA_HEIGHT);
}

function drawCountdown(ctx: CanvasRenderingContext2D, digit: number, font: string): void {
    ctx.fillStyle = "rgba(7,7,7,0.45)";
    ctx.fillRect(0, 0, ARENA_WIDTH, ARENA_HEIGHT);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = PALETTE.orange;
    ctx.font = `700 220px ${font}`;
    ctx.fillText(String(digit), ARENA_WIDTH / 2, ARENA_HEIGHT / 2);
}

/**
 * The player's crosshair (style, colour, size from the settings), with a dark outline so it reads on
 * any background; its gap opens slightly on each shot. Exported for the settings preview.
 */
export function drawCrosshair(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    recoil: number,
    settings: CrosshairSettings,
): void {
    const g = crosshairGeometry(settings.size);
    const gap = g.gap + recoil * 5;
    const arms = settings.style === "t" ? ["left", "right", "down"] : ["left", "right", "up", "down"];
    const withLines = settings.style === "cross" || settings.style === "crossDot" || settings.style === "t";
    const withDot = settings.style === "crossDot" || settings.style === "dot";

    const stroke = (color: string, extra: number) => {
        ctx.strokeStyle = color;
        ctx.lineWidth = g.thickness + extra;
        ctx.lineCap = "butt";
        ctx.beginPath();
        if (withLines) {
            for (const arm of arms) {
                const [dx, dy] = arm === "left" ? [-1, 0] : arm === "right" ? [1, 0] : arm === "up" ? [0, -1] : [0, 1];
                ctx.moveTo(x + dx * gap, y + dy * gap);
                ctx.lineTo(x + dx * (gap + g.length), y + dy * (gap + g.length));
            }
        }
        if (settings.style === "circle") {
            ctx.moveTo(x + gap + g.length * 0.6, y);
            ctx.arc(x, y, gap + g.length * 0.6, 0, Math.PI * 2);
        }
        ctx.stroke();
    };
    stroke("rgba(7,7,7,0.85)", 2);
    stroke(settings.color, 0);

    if (withDot || settings.style === "circle") {
        const r = settings.style === "circle" ? Math.max(1, g.dot * 0.5) : g.dot;
        ctx.fillStyle = "rgba(7,7,7,0.85)";
        ctx.beginPath();
        ctx.arc(x, y, r + 1, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = settings.color;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
    }
}
