"use client";
// SAGE RANGE root: start screen → session (full screen, no site chrome) → results. Self-contained:
// it imports only React and the game's own modules; the host passes labels and adapters.
//
// Results live in the URL (`#r=<code>`, core/share.ts): a finished session pushes a history entry,
// so Back returns to it, a reload keeps it, and the address IS the share link. Opening someone
// else's link replays the session in the browser and shows it read-only.
import {
    useCallback,
    useEffect,
    useLayoutEffect,
    useMemo,
    useRef,
    useState,
    useSyncExternalStore,
    type ReactNode,
} from "react";
import { DIFFICULTIES, type Difficulty } from "../core/config";
import { createGame, type GameState } from "../core/engine";
import type { Boards } from "../core/leaderboard";
import {
    EMPTY_SAVED,
    MODES,
    isRanked,
    isUnlocked,
    markSubmitted,
    parseSaved,
    recordSession,
    selectLevel,
    selectMode,
    selectedLevel,
    type Mode,
    type SavedData,
} from "../core/saved";
import { decodeRun, encodeRun, runCodeFromHash, runFromGame, withRankableBests } from "../core/share";
import { DEFAULT_SETTINGS, type Settings } from "../core/settings";
import { isHuman, replay } from "../core/submission";
import { summarize, type Summary } from "../core/summary";
import { PlayField } from "./PlayField";
import { SettingsPanel } from "./SettingsPanel";
import { InvalidRun, MobileNotice, ResultsScreen, StartScreen } from "./screens";
import type { SageRangeFeedbackContext, SageRangeProps, SageRangeStorage, SageRangeTestHook } from "./types";

type Screen =
    | { kind: "idle" }
    | { kind: "play"; game: GameState; mode: Mode; countdownMs: number; pointerLock: boolean }
    /** A competitive session stopped by Esc or a focus loss: nothing recorded, offer a restart. */
    | { kind: "abandoned"; difficulty: Difficulty };

/** A session played in this page load: the live game is needed to submit it. */
interface OwnRun {
    game: GameState;
    summary: Summary;
    newBest: boolean;
    testRun: boolean;
    /** A training session: never stored as a best, never offered to the board. */
    training: boolean;
    /** Passes the server check (isHuman): only such a session is stored as a best or offered to the board. */
    human: boolean;
}

const COUNTDOWN_MS = 2400;
/** Wait after a lost capture before telling an Esc (focus kept) from a focus change. */
const ESC_SETTLE_MS = 150;
const LOCATION_EVENT = "sage-range:location";

function testHook(): SageRangeTestHook | undefined {
    return (window as { __SAGE_RANGE_TEST__?: SageRangeTestHook }).__SAGE_RANGE_TEST__;
}

function randomSeed(): number {
    return crypto.getRandomValues(new Uint32Array(1))[0];
}

/**
 * Saved data as an external store: read once on the client, `null` on the server (static page). A
 * stored best the leaderboard would refuse is dropped on read (withRankableBests).
 */
function createSavedStore(storage: SageRangeStorage | undefined) {
    let cache: SavedData | undefined;
    const listeners = new Set<() => void>();
    return {
        subscribe(listener: () => void) {
            listeners.add(listener);
            return () => listeners.delete(listener);
        },
        get(): SavedData {
            cache ??= storage ? withRankableBests(parseSaved(storage.load())) : EMPTY_SAVED;
            return cache;
        },
        set(next: SavedData) {
            cache = next;
            storage?.save(next);
            for (const l of listeners) l();
        },
    };
}

const serverSaved = () => null;

// The location hash as an external store ("" on the server, so the page stays static).
function subscribeLocation(listener: () => void) {
    window.addEventListener("hashchange", listener);
    window.addEventListener("popstate", listener);
    window.addEventListener(LOCATION_EVENT, listener);
    return () => {
        window.removeEventListener("hashchange", listener);
        window.removeEventListener("popstate", listener);
        window.removeEventListener(LOCATION_EVENT, listener);
    };
}
const readHash = () => window.location.hash;
const serverHash = () => "";

/** New history entry (or replacement) with the given hash; keeps the router's own state. */
function goTo(hash: string, replace = false) {
    const url = `${window.location.pathname}${window.location.search}${hash}`;
    if (replace) window.history.replaceState(window.history.state, "", url);
    else window.history.pushState(window.history.state, "", url);
    window.dispatchEvent(new Event(LOCATION_EVENT));
}

export function SageRange({
    labels,
    locale,
    storage,
    leaderboard,
    backdropSrc,
    renderReturnLink,
    renderFeedbackLink,
    beforeStart,
    onPlayingChange,
}: SageRangeProps) {
    const [store] = useState(() => createSavedStore(storage));
    const saved = useSyncExternalStore(store.subscribe, store.get, serverSaved);
    const hash = useSyncExternalStore(subscribeLocation, readHash, serverHash);
    const [ownRuns] = useState(() => new Map<string, OwnRun>());
    // The level is part of the saved data: the last one chosen comes back on the next visit.
    const difficulty = saved ? selectedLevel(saved) : DIFFICULTIES[0];
    const setDifficulty = useCallback(
        (level: Difficulty) => {
            const current = store.get();
            const next = selectLevel(current, level);
            if (next !== current) store.set(next);
        },
        [store],
    );
    // The mode is saved too; a session keeps the mode it started in.
    const mode = saved?.mode ?? MODES[0];
    const setMode = useCallback(
        (next: Mode) => {
            const current = store.get();
            const updated = selectMode(current, next);
            if (updated !== current) store.set(updated);
        },
        [store],
    );
    const [screen, setScreen] = useState<Screen>({ kind: "idle" });
    const [paused, setPaused] = useState(false);
    const [run, setRun] = useState(0);
    // undefined = loading, null = unavailable.
    const [boards, setBoards] = useState<Boards | null | undefined>(undefined);

    const code = runCodeFromHash(hash);
    const own = code ? ownRuns.get(code) : undefined;
    const shared = useMemo(() => {
        if (!code || ownRuns.has(code)) return null;
        const decoded = decodeRun(code);
        return decoded
            ? { run: decoded, summary: summarize(replay(decoded.difficulty, decoded.seed, decoded.shots)) }
            : null;
    }, [code, ownRuns]);

    useEffect(() => {
        if (!leaderboard) return;
        let live = true;
        leaderboard
            .load()
            .then((b) => live && setBoards(b))
            .catch(() => live && setBoards(null));
        return () => {
            live = false;
        };
    }, [leaderboard]);

    const launch = useCallback(
        (level: Difficulty, played: Mode) => {
            const hook = testHook();
            setDifficulty(level);
            setPaused(false);
            setRun((r) => r + 1);
            if (runCodeFromHash(window.location.hash)) goTo("");
            setScreen({
                kind: "play",
                game: createGame({
                    difficulty: level,
                    seed: hook?.seed ?? randomSeed(),
                    durationTicks: hook?.durationTicks,
                }),
                mode: played,
                countdownMs: hook?.countdownMs ?? COUNTDOWN_MS,
                pointerLock: hook?.pointerLock !== false,
            });
        },
        [setDifficulty],
    );

    // The host may hold the start back (`beforeStart`). While it answers, another start click is
    // ignored, and leaving the screen (Back, menu, a shown run, unmount) cancels the start.
    const pendingStart = useRef<symbol | null>(null);
    const cancelStart = useCallback(() => {
        pendingStart.current = null;
    }, []);
    useEffect(() => {
        const unsubscribe = subscribeLocation(cancelStart);
        return () => {
            unsubscribe();
            cancelStart();
        };
    }, [cancelStart]);
    const start = useCallback(
        async (level: Difficulty = difficulty) => {
            // The level and the mode are the ones shown when the player clicked.
            const played = store.get().mode;
            if (!beforeStart) return launch(level, played);
            if (pendingStart.current) return;
            const token = Symbol();
            pendingStart.current = token;
            const go = await beforeStart().catch(() => true);
            if (pendingStart.current !== token) return;
            pendingStart.current = null;
            if (go) launch(level, played);
        },
        [difficulty, store, beforeStart, launch],
    );

    const finish = useCallback(
        (game: GameState, played: Mode) => {
            const summary = summarize(game);
            const finished = encodeRun(runFromGame(game));
            const testRun = testHook() !== undefined;
            const human = isHuman(summary);
            // A shortened test session is never a personal best: its code would not replay faithfully.
            // A session the server would refuse (inhuman reactions) is never one either: it could not be sent.
            // Neither clears its level. A training session is never a best and clears nothing (recordSession).
            const before = store.get();
            const recorded = recordSession(before, {
                difficulty: summary.difficulty,
                score: summary.score,
                grade: summary.grade,
                code: finished,
                mode: played,
                eligible: !testRun && human,
            });
            if (recorded.saved !== before) store.set(recorded.saved);
            const training = !isRanked(played);
            ownRuns.set(finished, { game, summary, newBest: recorded.newBest, testRun, human, training });
            setScreen({ kind: "idle" });
            goTo(`#r=${finished}`);
        },
        [store, ownRuns],
    );

    /** After a leaderboard submission, the address (the share link) carries the tag. */
    const renamed = useCallback(
        (name: string) => {
            if (!code || !own) return;
            store.set(markSubmitted(store.get(), own.summary.difficulty, code));
            const next = encodeRun(runFromGame(own.game, name));
            ownRuns.set(next, own);
            goTo(`#r=${next}`, true);
        },
        [code, own, ownRuns, store],
    );

    const toMenu = useCallback(() => {
        cancelStart();
        setScreen({ kind: "idle" });
        if (runCodeFromHash(window.location.hash)) goTo("");
    }, [cancelStart]);

    const playing = screen.kind === "play";
    // Tells the host when a session starts and ends (unmount included). In a ref: a host passing a
    // new function on each render does not end and restart the session.
    const onPlayingChangeRef = useRef(onPlayingChange);
    useLayoutEffect(() => {
        onPlayingChangeRef.current = onPlayingChange;
    }, [onPlayingChange]);
    useLayoutEffect(() => {
        if (!playing) return;
        onPlayingChangeRef.current?.(true);
        return () => onPlayingChangeRef.current?.(false);
    }, [playing]);
    const competitive = screen.kind === "play" && isRanked(screen.mode);

    // Competitive has no pause: Esc or a focus loss abandons the run (a finished one is kept: its
    // results are on their way). Nothing is recorded, so a paused run can never be ranked.
    const abandon = useCallback(() => {
        setScreen((s) => (s.kind === "play" && !s.game.over ? { kind: "abandoned", difficulty: s.game.config.id } : s));
    }, []);
    const rootRef = useRef<HTMLDivElement>(null);

    const [captureOnResume, setCaptureOnResume] = useState(true);
    const resume = (byClick: boolean) => {
        setCaptureOnResume(byClick);
        setPaused(false);
    };
    const lockLostAt = useRef(-Infinity);
    // Competitive: a browser uses the Esc that releases the capture and sends the page no key event
    // (Chrome). So a capture lost while the window keeps focus and stays shown is that Esc: abandon.
    // Lost with the focus (Alt+Tab, a click on another screen), the run goes on: the clock keeps going
    // and the canvas asks for a click to capture again; not a pause, so nothing to exploit. The focus
    // and visibility events are let settle first.
    const lockLost = useCallback(() => {
        lockLostAt.current = performance.now();
        if (!competitive) return setPaused(true);
        window.setTimeout(() => {
            if (document.hasFocus() && !document.hidden) abandon();
        }, ESC_SETTLE_MS);
    }, [competitive, abandon]);

    // Training: Esc pauses and resumes; leaving the tab or the window pauses. Competitive: Esc or a
    // hidden tab (the animation stops there: a de facto pause) abandons; a window that loses focus
    // while still shown does not (the run goes on). Back ends the session in both. A layout effect: a
    // session started after `beforeStart` is no longer rendered inside the click, so a plain effect would
    // run after the first paint and an Esc pressed right then would be lost.
    useLayoutEffect(() => {
        if (!playing) return;
        const onKey = (e: KeyboardEvent) => {
            if (e.key !== "Escape") return;
            e.preventDefault();
            if (competitive) return abandon();
            // The Esc that released the captured mouse already paused (lock lost): do not undo it.
            if (performance.now() - lockLostAt.current < 400) return;
            // Esc resumes without a capture request (the next click on the canvas captures).
            setCaptureOnResume(false);
            setPaused((p) => !p);
        };
        const onHide = () => {
            if (!competitive) setPaused(true);
        };
        const onVisibility = () => {
            if (!document.hidden) return;
            if (competitive) abandon();
            else setPaused(true);
        };
        const onBack = () => setScreen({ kind: "idle" });
        window.addEventListener("keydown", onKey);
        window.addEventListener("blur", onHide);
        window.addEventListener("popstate", onBack);
        document.addEventListener("visibilitychange", onVisibility);
        return () => {
            window.removeEventListener("keydown", onKey);
            window.removeEventListener("blur", onHide);
            window.removeEventListener("popstate", onBack);
            document.removeEventListener("visibilitychange", onVisibility);
        };
    }, [playing, competitive, abandon]);

    const returnLink = renderReturnLink({ className: "sr-btn sr-btn--ghost", children: labels.returnToProfile });
    const common = { labels, locale, saved, boards, leaderboard, onBoards: setBoards, returnLink };
    // The host's feedback link knows where it is and what the player plays with (level, CS2 sensitivity).
    const feedbackLink = (screen: SageRangeFeedbackContext["screen"], level: Difficulty) =>
        renderFeedbackLink?.({
            className: "sr-feedback__link",
            children: labels.feedback,
            context: {
                screen,
                difficulty: level,
                sensitivity: (saved?.settings ?? DEFAULT_SETTINGS).cs2Sensitivity,
            },
        });
    const onIdentity = (identity: string) => store.set({ ...store.get(), identity });

    const onSettings = (update: (current: Settings) => Settings) => {
        const current = store.get();
        store.set({ ...current, settings: update(current.settings) });
    };

    let phase: string;
    let body: ReactNode;
    if (screen.kind === "play") {
        phase = "play";
        body = (
            <PlayField
                key={run}
                game={screen.game}
                competitive={competitive}
                paused={paused}
                countdownMs={screen.countdownMs}
                labels={labels}
                locale={locale}
                backdropSrc={backdropSrc}
                settings={saved?.settings ?? DEFAULT_SETTINGS}
                pointerLock={screen.pointerLock}
                captureOnResume={captureOnResume}
                onLockLost={lockLost}
                onEnd={(game) => finish(game, screen.mode)}
            >
                {paused ? (
                    <div className="sr-pause" role="dialog" aria-modal="true" aria-labelledby="sr-pause-title">
                        <h2 id="sr-pause-title" className="sr-heading sr-heading--xl">
                            {labels.pausedTitle}
                        </h2>
                        <div className="sr-actions">
                            <button
                                type="button"
                                className="sr-btn sr-btn--primary"
                                onClick={() => resume(true)}
                                autoFocus
                            >
                                {labels.resume}
                            </button>
                            <button type="button" className="sr-btn sr-btn--ghost" onClick={toMenu}>
                                {labels.quit}
                            </button>
                        </div>
                        {/* Tune sensitivity and crosshair mid-session; Resume applies them at once. */}
                        <SettingsPanel
                            labels={labels}
                            settings={saved?.settings ?? DEFAULT_SETTINGS}
                            onChange={onSettings}
                        />
                    </div>
                ) : null}
            </PlayField>
        );
    } else if (screen.kind === "abandoned") {
        phase = "abandoned";
        const level = screen.difficulty;
        body = (
            <div className="sr-screen sr-abandoned">
                <h1 className="sr-heading sr-heading--xl">{labels.abandonedTitle}</h1>
                <p className="sr-lead">{labels.abandonedText}</p>
                <div className="sr-actions">
                    <button type="button" className="sr-btn sr-btn--primary" onClick={() => start(level)} autoFocus>
                        {labels.replay}
                    </button>
                    <button type="button" className="sr-btn sr-btn--ghost" onClick={toMenu}>
                        {labels.backToRange}
                    </button>
                </div>
            </div>
        );
    } else if (own) {
        phase = "results";
        body = (
            <ResultsScreen
                {...common}
                summary={own.summary}
                feedbackLink={feedbackLink("results", own.summary.difficulty)}
                onIdentity={onIdentity}
                mode={{
                    kind: "own",
                    game: own.game,
                    newBest: own.newBest,
                    training: own.training,
                    canSubmit: !own.testRun && own.human && !own.training,
                    refused: !own.testRun && !own.human,
                    onReplay: () => start(own.summary.difficulty),
                    onMenu: toMenu,
                    onLevel: (level) => {
                        setDifficulty(level);
                        toMenu();
                    },
                    onSubmitted: renamed,
                }}
            />
        );
    } else if (shared) {
        phase = "shared";
        body = (
            <ResultsScreen
                {...common}
                summary={shared.summary}
                onIdentity={onIdentity}
                mode={{
                    kind: "shared",
                    name: shared.run.name,
                    // A challenge on a level still locked here sends to the range instead.
                    onBeat: () =>
                        isUnlocked(store.get(), shared.run.difficulty) ? start(shared.run.difficulty) : toMenu(),
                    onMenu: toMenu,
                }}
            />
        );
    } else if (code) {
        phase = "invalid";
        body = <InvalidRun labels={labels} onMenu={toMenu} />;
    } else {
        phase = "menu";
        body = (
            <StartScreen
                labels={labels}
                locale={locale}
                difficulty={difficulty}
                onDifficulty={setDifficulty}
                mode={mode}
                onMode={setMode}
                onStart={() => start()}
                saved={saved}
                boards={boards}
                leaderboard={leaderboard}
                onBoards={setBoards}
                onIdentity={onIdentity}
                onShowRun={(run) => goTo(`#r=${run}`)}
                onBestSubmitted={(level, run) => store.set(markSubmitted(store.get(), level, run))}
                onSettings={onSettings}
                feedbackLink={feedbackLink("start", difficulty)}
            />
        );
    }

    // A screen change keeps the page scroll of the previous (often longer) screen: bring the game
    // back into view when its top went above the visible area. The host sets --sr-scroll-offset
    // (its sticky header) through scroll-margin-top; the session stage is fixed, so play is skipped.
    // Instant, whatever the host scroll-behavior: a screen swap is not a navigation to animate.
    const shownPhase = useRef(phase);
    useLayoutEffect(() => {
        if (shownPhase.current === phase) return;
        shownPhase.current = phase;
        const root = rootRef.current;
        if (phase === "play" || !root) return;
        const offset = parseFloat(getComputedStyle(root).scrollMarginTop) || 0;
        if (root.getBoundingClientRect().top < offset) root.scrollIntoView({ block: "start", behavior: "instant" });
    }, [phase]);

    return (
        <div ref={rootRef} className="sr" data-phase={phase}>
            <div className="sr-desktop">{body}</div>
            <div className="sr-touch">
                {shared ? (
                    <ResultsScreen
                        {...common}
                        summary={shared.summary}
                        onIdentity={onIdentity}
                        mode={{ kind: "shared", name: shared.run.name, onBeat: toMenu, onMenu: toMenu }}
                    />
                ) : null}
                <MobileNotice labels={labels} />
            </div>
        </div>
    );
}
