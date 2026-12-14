"use client";
// The live session: a full-screen canvas driven by requestAnimationFrame with a fixed-step
// simulation (TICK_MS), a discreet HUD and whatever overlay the parent passes (pause menu).
import { useEffect, useRef, useState, type ReactNode } from "react";
import { TICK_MS, TICKS_PER_SECOND } from "../core/config";
import { stepGame, type GameState } from "../core/engine";
import { formatClock, formatPercent } from "../core/format";
import { canvasDpr, computeView, drawFrame, toArena, type View } from "../render/draw";
import { createBackdropCache } from "../render/backdrop";
import { applyEvents, createFx, onShot, updateFx } from "../render/fx";
import { createSound, soundsFor } from "../render/sound";
import { unitsPerCount, type Settings } from "../core/settings";
import type { SageRangeLabels } from "./types";

interface Hud {
    score: number;
    clock: string;
    accuracy: number | null;
    streak: number;
    penalty: boolean;
}

function readHud(game: GameState): Hud {
    const s = game.stats;
    return {
        score: game.score,
        clock: formatClock(game.config.durationTicks - game.tick, TICKS_PER_SECOND),
        accuracy: s.shots > 0 ? s.hits / s.shots : null,
        streak: game.streak,
        penalty: game.tick - game.penaltyTick <= 40,
    };
}

const sameHud = (a: Hud, b: Hud) =>
    a.score === b.score &&
    a.clock === b.clock &&
    a.accuracy === b.accuracy &&
    a.streak === b.streak &&
    a.penalty === b.penalty;

/** Max simulation steps per frame, so a long frame never turns into a burst of ticks. */
const MAX_STEPS = 6;
/** How long the "no raw input" note stays after a capture. */
const RAW_NOTE_MS = 6000;
/** Pause between the last tick and the results, so the last effects can play. */
const END_DELAY_MS = 700;

export function PlayField({
    game,
    competitive,
    paused,
    countdownMs,
    labels,
    locale,
    backdropSrc,
    settings,
    pointerLock,
    captureOnResume,
    onLockLost,
    onEnd,
    children,
}: {
    game: GameState;
    /** Competitive session: no pause, the HUD reminds that Esc abandons. */
    competitive: boolean;
    paused: boolean;
    countdownMs: number;
    labels: SageRangeLabels;
    locale: string;
    backdropSrc?: string;
    settings: Settings;
    /** Capture the mouse (the CS2 sensitivity applies); false keeps the plain cursor position (tests). */
    pointerLock: boolean;
    /**
     * Resumed by a click (Resume): capture the mouse at once. Resumed by Esc: no capture request (a
     * browser keeps Esc to release the mouse and grants no capture on it); the next click captures.
     */
    captureOnResume: boolean;
    /** The capture was released (Esc, focus lost): the parent pauses (training) or abandons (competitive). */
    onLockLost: () => void;
    onEnd: (game: GameState) => void;
    children?: ReactNode;
}) {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const pausedRef = useRef(paused);
    const onEndRef = useRef(onEnd);
    const onLockLostRef = useRef(onLockLost);
    const settingsRef = useRef(settings);
    const relockRef = useRef<() => void>(() => {});
    const [hud, setHud] = useState<Hud>(() => readHud(game));
    /** The mouse must be captured again by a click: the canvas says so. */
    const [needsClick, setNeedsClick] = useState(false);
    /** Captured without raw input: the sensitivity is approximate, a short note says so. */
    const [rawNote, setRawNote] = useState(false);

    useEffect(() => {
        pausedRef.current = paused;
        // Paused: free the mouse for the menu. Resumed by a click (a user gesture): capture it again.
        if (paused) document.exitPointerLock?.();
        else if (captureOnResume) relockRef.current();
    }, [paused, captureOnResume]);
    useEffect(() => {
        onEndRef.current = onEnd;
        onLockLostRef.current = onLockLost;
        settingsRef.current = settings;
    }, [onEnd, onLockLost, settings]);

    useEffect(() => {
        const canvas = canvasRef.current as HTMLCanvasElement;
        const ctx = canvas.getContext("2d");
        if (!ctx) return;
        const fx = createFx();
        const backdropCache = createBackdropCache();
        const sound = createSound();
        const muted = () => !settingsRef.current.sound;
        const queue: { x: number; y: number }[] = [];
        // Each target's x before the last tick: the frame is drawn between it and the current x.
        const prevX = new Map<number, number>();
        let view: View = computeView(1, 1, 1);
        let pointer: { x: number; y: number } | null = null;
        let countdownLeft = countdownMs;
        let acc = 0;
        let last = performance.now();
        let endedAt: number | null = null;
        let lastHud = readHud(game);
        let raf = 0;
        // Pointer lock: the crosshair moves by the mouse's counts turned into arena units by the CS2
        // sensitivity (`unitsPerCount`), whatever the screen size.
        let lockUsable = pointerLock && typeof canvas.requestPointerLock === "function";
        // Once the capture worked, a refusal is transient (Chrome refuses a re-capture for about a
        // second after Esc): the next click retries. Only a browser that never captured falls back to
        // the plain cursor, where the sensitivity cannot apply.
        let everLocked = false;
        const locked = () => document.pointerLockElement === canvas;
        // Raw input (`unadjustedMovement`) confirmed by the browser: movementX/Y are the mouse's own
        // counts. Otherwise they went through the system's pointer speed and acceleration.
        let raw = false;
        let noteTimer: ReturnType<typeof setTimeout> | undefined;
        const font = getComputedStyle(canvas).getPropertyValue("--sr-font-display").trim() || "sans-serif";

        let backdrop: HTMLImageElement | null = null;
        if (backdropSrc) {
            backdrop = new Image();
            backdrop.src = backdropSrc;
        }

        const resize = () => {
            const rect = canvas.getBoundingClientRect();
            const dpr = canvasDpr(rect.width, rect.height, window.devicePixelRatio);
            canvas.width = Math.round(rect.width * dpr);
            canvas.height = Math.round(rect.height * dpr);
            view = computeView(rect.width, rect.height, dpr);
        };
        resize();
        const observer = new ResizeObserver(resize);
        observer.observe(canvas);

        const lock = () => {
            if (!lockUsable || locked()) return;
            const fail = () => {
                if (!everLocked) lockUsable = false;
                setNeedsClick(lockUsable);
            };
            try {
                // Raw input (no OS acceleration) where supported, plain capture otherwise.
                const request = canvas.requestPointerLock({ unadjustedMovement: true }) as Promise<void> | undefined;
                request?.then(
                    () => {
                        raw = true;
                        setRawNote(false);
                    },
                    () => {
                        raw = false;
                        const plain = canvas.requestPointerLock() as Promise<void> | undefined;
                        plain?.catch(fail);
                    },
                );
            } catch {
                fail();
            }
        };
        relockRef.current = lock;

        const local = (e: PointerEvent) => {
            const rect = canvas.getBoundingClientRect();
            return { x: e.clientX - rect.left, y: e.clientY - rect.top };
        };
        const onMove = (e: PointerEvent) => {
            if (!locked()) {
                pointer = local(e);
                return;
            }
            const from = pointer ?? { x: view.width / 2, y: view.height / 2 };
            // CSS pixels per count: arena units per count times the arena's scale on this screen.
            const step = unitsPerCount(settingsRef.current.cs2Sensitivity) * view.scale;
            pointer = {
                x: Math.min(view.width, Math.max(0, from.x + e.movementX * step)),
                y: Math.min(view.height, Math.max(0, from.y + e.movementY * step)),
            };
        };
        const onLeave = () => {
            if (!locked()) pointer = null;
        };
        const onDown = (e: PointerEvent) => {
            if (e.button !== 0) return;
            e.preventDefault();
            if (pausedRef.current || endedAt !== null) return;
            // A click is a user gesture: the only moment the audio context may start.
            if (!muted()) sound.unlock();
            if (!locked() && lockUsable) {
                // First click after the capture was lost only takes the mouse back.
                lock();
                return;
            }
            if (!locked()) pointer = local(e);
            if (countdownLeft > 0 || !pointer) return;
            const point = toArena(view, pointer.x, pointer.y);
            if (!point) return;
            queue.push(point);
            onShot(fx);
            if (!muted()) sound.play("shot");
        };
        const onLockChange = () => {
            if (locked()) {
                everLocked = true;
                setNeedsClick(false);
                if (!raw) {
                    setRawNote(true);
                    clearTimeout(noteTimer);
                    noteTimer = setTimeout(() => setRawNote(false), RAW_NOTE_MS);
                }
                pointer ??= { x: view.width / 2, y: view.height / 2 };
            } else {
                setNeedsClick(lockUsable && endedAt === null);
                if (!pausedRef.current && endedAt === null) onLockLostRef.current();
            }
        };
        const onLockError = () => {
            if (!everLocked) lockUsable = false;
            setNeedsClick(lockUsable);
        };
        canvas.addEventListener("pointermove", onMove);
        canvas.addEventListener("pointerleave", onLeave);
        canvas.addEventListener("pointerdown", onDown);
        document.addEventListener("pointerlockchange", onLockChange);
        document.addEventListener("pointerlockerror", onLockError);
        lock();

        const frame = (now: number) => {
            const dt = Math.min(100, now - last);
            last = now;
            if (!pausedRef.current) {
                if (countdownLeft > 0) {
                    countdownLeft -= dt;
                } else if (endedAt === null) {
                    acc += dt;
                    let steps = 0;
                    while (acc >= TICK_MS && steps < MAX_STEPS && !game.over) {
                        const shot = queue.shift();
                        prevX.clear();
                        for (const t of game.targets) prevX.set(t.id, t.x);
                        const events = stepGame(game, shot ? [shot] : []);
                        applyEvents(fx, events);
                        if (!muted()) for (const kind of soundsFor(events)) sound.play(kind);
                        acc -= TICK_MS;
                        steps += 1;
                    }
                    if (steps === MAX_STEPS) acc = 0;
                    // The capture is kept until the results (released on unmount): freed now, the mouse would
                    // fly off at the system's own speed while the last effects play.
                    if (game.over) endedAt = now;
                }
                updateFx(fx, dt);
            } else {
                queue.length = 0;
            }
            drawFrame(ctx, {
                state: game,
                fx,
                view,
                pointer,
                backdrop,
                backdropCache,
                font,
                countdown: countdownLeft > 0 ? Math.ceil(countdownLeft / (countdownMs / 3)) : null,
                crosshair: settingsRef.current.crosshair,
                nowMs: now,
                alpha: Math.min(1, acc / TICK_MS),
                prevX,
            });
            const next = readHud(game);
            if (!sameHud(next, lastHud)) {
                lastHud = next;
                setHud(next);
            }
            if (endedAt !== null && now - endedAt >= END_DELAY_MS) {
                onEndRef.current(game);
                return;
            }
            raf = requestAnimationFrame(frame);
        };
        raf = requestAnimationFrame(frame);

        return () => {
            cancelAnimationFrame(raf);
            observer.disconnect();
            canvas.removeEventListener("pointermove", onMove);
            canvas.removeEventListener("pointerleave", onLeave);
            canvas.removeEventListener("pointerdown", onDown);
            document.removeEventListener("pointerlockchange", onLockChange);
            document.removeEventListener("pointerlockerror", onLockError);
            relockRef.current = () => {};
            clearTimeout(noteTimer);
            sound.close();
            if (locked()) document.exitPointerLock?.();
        };
    }, [game, countdownMs, backdropSrc, pointerLock]);

    return (
        <div className="sr-stage">
            <canvas ref={canvasRef} className="sr-canvas" role="img" aria-label={labels.canvasLabel} />
            <div className="sr-hud" aria-hidden={paused}>
                <HudItem label={labels.hudScore} value={hud.score.toLocaleString(locale)} testId="sr-hud-score" />
                <HudItem label={labels.hudTime} value={hud.clock} />
                <HudItem
                    label={labels.hudAccuracy}
                    value={hud.accuracy === null ? "-" : formatPercent(hud.accuracy, locale)}
                />
                <HudItem label={labels.hudStreak} value={`×${hud.streak}`} />
                <span className={hud.penalty ? "sr-hud__penalty is-on" : "sr-hud__penalty"}>{labels.hudPenalty}</span>
                {competitive ? <span className="sr-hud__mode">{labels.hudCompetitive}</span> : null}
            </div>
            {needsClick && !paused ? <p className="sr-capture">{labels.captureHint}</p> : null}
            {rawNote && !paused ? <p className="sr-capture sr-capture--note">{labels.rawInputNote}</p> : null}
            {children}
        </div>
    );
}

function HudItem({ label, value, testId }: { label: string; value: string; testId?: string }) {
    return (
        <span className="sr-hud__item">
            <span className="sr-hud__label">{label}</span>
            <span className="sr-hud__value" data-testid={testId}>
                {value}
            </span>
        </span>
    );
}
