// Player settings, kept in the browser with the personal bests: the CS2 mouse sensitivity (applied while
// the game captures the mouse), the crosshair (style, colour, size) and the sound switch. Pure: parsing,
// clamping and the sensitivity maths (real-time input only, never part of the simulation or a replay).
import { ARENA_WIDTH } from "./config";

export const SENSITIVITY_MIN = 0.01;
export const SENSITIVITY_MAX = 10;
export const SIZE_MIN = 1;
export const SIZE_MAX = 10;

export type CrosshairStyle = "crossDot" | "cross" | "dot" | "t" | "circle";
export const CROSSHAIR_STYLES: readonly CrosshairStyle[] = ["crossDot", "cross", "dot", "t", "circle"];

export interface CrosshairSettings {
    readonly style: CrosshairStyle;
    /** #rrggbb */
    readonly color: string;
    /** 1..10 */
    readonly size: number;
}

export interface Settings {
    /**
     * The player's CS2 sensitivity (the in-game value, up to three decimals). Stored under this name:
     * the former `sensitivity` (relative to the desktop cursor) has no CS2 equivalent and is ignored.
     */
    readonly cs2Sensitivity: number;
    readonly crosshair: CrosshairSettings;
    /**
     * Game sounds on. Off by default (opt-in): stored under this name, so the former `muted` flag,
     * saved as false (sound on) by every browser that opened the settings, is ignored.
     */
    readonly sound: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
    cs2Sensitivity: 1,
    crosshair: { style: "crossDot", color: "#f2f0eb", size: 4 },
    sound: false,
};

/** Ready-made colours offered next to the free colour picker. */
export const CROSSHAIR_SWATCHES: readonly string[] = [
    "#f2f0eb",
    "#ffbf55",
    "#f97316",
    "#ff2d2d",
    "#3df07a",
    "#2ee6ff",
    "#ff4fd8",
];

const COLOR = /^#[0-9a-f]{6}$/;

/** A sensitivity as typed or slid: three decimals, clamped; null when it is not a number. */
export function parseSensitivity(value: unknown): number | null {
    let n: number;
    if (typeof value === "number") n = value;
    else if (typeof value === "string" && value.trim() !== "") n = Number(value.trim().replace(",", "."));
    else return null;
    if (!Number.isFinite(n)) return null;
    return Math.min(SENSITIVITY_MAX, Math.max(SENSITIVITY_MIN, Math.round(n * 1000) / 1000));
}

function parseCrosshair(raw: unknown): CrosshairSettings {
    const base = DEFAULT_SETTINGS.crosshair;
    if (typeof raw !== "object" || raw === null) return base;
    const r = raw as Record<string, unknown>;
    const style = CROSSHAIR_STYLES.find((s) => s === r.style) ?? base.style;
    const color = typeof r.color === "string" && COLOR.test(r.color.toLowerCase()) ? r.color.toLowerCase() : base.color;
    const size =
        typeof r.size === "number" && Number.isInteger(r.size) && r.size >= SIZE_MIN && r.size <= SIZE_MAX
            ? r.size
            : base.size;
    return { style, color, size };
}

/** Reads stored settings defensively: every bad field falls back to its default. */
export function parseSettings(raw: unknown): Settings {
    if (typeof raw !== "object" || raw === null) return DEFAULT_SETTINGS;
    const r = raw as Record<string, unknown>;
    return {
        cs2Sensitivity: typeof r.cs2Sensitivity === "number" ? (parseSensitivity(r.cs2Sensitivity) ?? 1) : 1,
        crosshair: parseCrosshair(r.crosshair),
        sound: r.sound === true,
    };
}

/** CS2's yaw (and pitch): degrees of view turned per mouse count at sensitivity 1 (`m_yaw 0.022`). */
export const CS2_DEGREES_PER_COUNT = 0.022;

/**
 * The arena (16:9) stands for a CS2 screen: CS2's fixed field of view, 90 degrees on 4:3, is
 * 2 atan(4/3) = 106.26 degrees across a 16:9 screen. Focal length in arena units: the distance at
 * which half the arena width spans half that angle (800 / tan 53.13 = 600).
 */
export const CS2_FOCAL_UNITS = ARENA_WIDTH / 2 / (4 / 3);

/**
 * Arena units the crosshair travels per mouse count: CS2's turn per count, at the speed a point at
 * the CENTRE of a CS2 screen moves (focal length × angle). Small corrections and tracking feel as in
 * CS2; a flick from the centre to the edge takes more hand than in CS2 (a turning camera there).
 */
export function unitsPerCount(cs2Sensitivity: number): number {
    return cs2Sensitivity * CS2_DEGREES_PER_COUNT * (Math.PI / 180) * CS2_FOCAL_UNITS;
}

/** Crosshair geometry in CSS pixels for a size of 1..10. */
export function crosshairGeometry(size: number): { length: number; gap: number; thickness: number; dot: number } {
    return {
        length: 3 + size * 1.6,
        gap: 2 + size * 0.6,
        thickness: 1 + size * 0.2,
        dot: 1.5 + size * 0.35,
    };
}
