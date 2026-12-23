// What the host site hands to the game: translated labels, storage and leaderboard adapters, and
// a renderer for its own "return" link. The game imports nothing from the host.
import type { ReactNode } from "react";
import type { Difficulty } from "../core/config";
import type { Boards } from "../core/leaderboard";
import type { Mode } from "../core/saved";
import type { CrosshairStyle } from "../core/settings";
import type { SubmissionPayload } from "../core/submission";

/** Every visible string of the game, already translated. `{placeholders}` are filled by the game. */
export interface SageRangeLabels {
    title: string;
    motto: string;
    intro: string;
    rulesTitle: string;
    ruleValid: string;
    ruleDecoy: string;
    ruleWait: string;
    ruleHead: string;
    /** Collapsible block under the rules: how the score is counted. */
    scoreHelpTitle: string;
    /** Its sentences; `{kill}`, `{head}`, `{speed}`... are filled from the rules (`SCORE_FACTS`). */
    scoreHelp: readonly string[];
    /** Heading of the per-level lines of the score help. */
    scoreHelpLevelsTitle: string;
    /**
     * One line per level: `{level}` (its name), `{bodyHits}`, `{headHits}`, `{window}` (ms),
     * `{decoyPercent}`, `{mimicPercent}`, `{maxOpen}`, filled from `LEVEL_SCORE_FACTS`.
     */
    scoreHelpLevel: Record<Difficulty, string>;
    modeTitle: string;
    mode: Record<Mode, string>;
    modeHint: Record<Mode, string>;
    difficultyTitle: string;
    difficulty: Record<Difficulty, string>;
    difficultyHint: Record<Difficulty, string>;
    /** `{level}`: the level below, to clear first; `{grade}`: the lowest grade that clears it. */
    difficultyLocked: string;
    settingsTitle: string;
    sensitivity: string;
    sensitivityHint: string;
    /** Shown for a few seconds when the mouse is captured without raw input (sensitivity approximate). */
    rawInputNote: string;
    crosshair: string;
    crosshairStyle: string;
    crosshairStyles: Record<CrosshairStyle, string>;
    crosshairColor: string;
    crosshairSize: string;
    /** The sound switch (checked = game sounds on). */
    sound: string;
    settingsReset: string;
    /** Start button, named after the selected mode. */
    start: Record<Mode, string>;
    controlsTitle: string;
    controlAim: string;
    controlShoot: string;
    controlPause: string;
    /** Esc in a competitive session: it abandons the run (no pause). */
    controlAbandon: string;
    /** Key caps shown next to the controls, e.g. "Left click" and "Esc". */
    controlShootKey: string;
    controlPauseKey: string;
    bestTitle: string;
    bestNone: string;
    boardTitle: string;
    boardEmpty: string;
    boardLoading: string;
    boardUnavailable: string;
    hudScore: string;
    hudTime: string;
    hudAccuracy: string;
    hudStreak: string;
    hudPenalty: string;
    /** HUD reminder during a competitive session: Esc or leaving the window abandons. */
    hudCompetitive: string;
    pausedTitle: string;
    /** A competitive session stopped by Esc or a focus loss: nothing is recorded. */
    abandonedTitle: string;
    abandonedText: string;
    resume: string;
    /** Shown on the canvas when a click must capture the mouse again. */
    captureHint: string;
    quit: string;
    canvasLabel: string;
    resultsTitle: string;
    newBest: string;
    /** Results of a training session: never a best, never sent. */
    trainingUnranked: string;
    grade: string;
    statTimeToDamage: string;
    statHeadshot: string;
    statAccuracy: string;
    statKills: string;
    /** Share of correct decisions, as a percentage. */
    statDecisionRate: string;
    statIdentified: string;
    statErrors: string;
    statDecoys: string;
    statEarly: string;
    statEscaped: string;
    statWasted: string;
    statBestStreak: string;
    bonus: string;
    ms: string;
    replay: string;
    returnToProfile: string;
    /** The host's feedback link (start screen and own results), when it provides one. */
    feedback: string;
    /** Hidden hint appended to the name of a link that opens a new tab, e.g. "(new tab)". */
    newTab: string;
    /** Results: open the level above (selected on the start screen); `{level}`. */
    nextLevel: string;
    /** Results: back to the level below after a session under the unlock grade; `{level}`. */
    stepDown: string;
    /** Results of the last level at the unlock grade or better: beat the best. */
    topLevelGoal: string;
    /** Results of the last level under the unlock grade; `{level}`: the level below. */
    topLevelStepDown: string;
    /** Share button on the player's own results. */
    share: string;
    /** Share button on someone else's session (shared link). */
    shareSession: string;
    shareCopied: string;
    shareText: string;
    /** Text shared from someone else's session; `{score}`, `{difficulty}`. */
    shareSessionText: string;
    submitTitle: string;
    profileLabel: string;
    profilePlaceholder: string;
    profileHint: string;
    profileInvalid: string;
    nameBlocked: string;
    steamUnavailable: string;
    submit: string;
    submitting: string;
    submitted: string;
    submitError: string;
    submitNotRanked: string;
    bestSubmitted: string;
    bestNotSubmitted: string;
    bestShow: string;
    bestSend: string;
    submitDuplicate: string;
    /** The server refused the session (failed checks): sending it again cannot help. */
    submitRejected: string;
    /** Own results of a session faster than human: not stored as a best, not offered to the board. */
    sessionRefused: string;
    sharedTitle: string;
    sharedBy: string;
    sharedVerified: string;
    beatIt: string;
    backToRange: string;
    sharedInvalid: string;
    mobileTitle: string;
    mobileText: string;
    mobileCopy: string;
}

/** Browser persistence, provided by the host (it owns its storage keys). */
export interface SageRangeStorage {
    load(): unknown;
    save(value: unknown): void;
}

export type SubmitResult =
    | { ok: true; rank: number | null; score: number; name: string; boards: Boards }
    | { ok: false; error: "identity" | "steam" | "name" | "rejected" | "duplicate" | "rate" | "unavailable" };

/** The top scores of the board, provided by the host (transport and server are the host's business). */
export interface SageRangeLeaderboard {
    load(): Promise<Boards | null>;
    submit(payload: SubmissionPayload): Promise<SubmitResult>;
}

export interface SageRangeProps {
    labels: SageRangeLabels;
    /** BCP 47 locale for numbers. */
    locale: string;
    storage?: SageRangeStorage;
    leaderboard?: SageRangeLeaderboard;
    /** Optional picture drawn, dimmed, behind the range. */
    backdropSrc?: string;
    /** Renders the host's link back to its profile page. */
    renderReturnLink: (props: { className: string; children: ReactNode }) => ReactNode;
    /**
     * Optional: renders the host's feedback link (a link or a button opening its own form) on the
     * start screen and on the player's own results, with what the player is playing.
     */
    renderFeedbackLink?: (props: {
        className: string;
        children: ReactNode;
        context: SageRangeFeedbackContext;
    }) => ReactNode;
    /**
     * Optional: awaited before every session (first start, restart, challenge); the session starts
     * only on `true`. It should answer fast: past a few seconds the browser no longer lets the start
     * click capture the mouse. A rejection starts the session.
     */
    beforeStart?: () => Promise<boolean>;
    /**
     * Optional: `true` when a session starts (its countdown included), `false` when it ends (results,
     * abandon, back to the menu, unmount). A pause is still playing.
     */
    onPlayingChange?: (playing: boolean) => void;
}

/** What the game tells the host's feedback link: where it is shown and what the player plays with. */
export interface SageRangeFeedbackContext {
    screen: "start" | "results";
    /** The selected level (start screen) or the level just played (results). */
    difficulty: Difficulty;
    /** The CS2 sensitivity of the player's settings. */
    sensitivity: number;
}

/** Test hook: end-to-end tests shorten the session and fix the seed. Never set in production. */
export interface SageRangeTestHook {
    seed?: number;
    durationTicks?: number;
    countdownMs?: number;
    /** false: no mouse capture (headless browsers), the plain cursor position is used. */
    pointerLock?: boolean;
}
