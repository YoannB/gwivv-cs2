// What the game keeps in the player's browser (through a storage adapter given by the host): the
// best session per difficulty — its score AND its share code, so it can be replayed, shown or sent
// to the leaderboard later —, the levels cleared (which open the next ones), the last level selected,
// and the last identity typed for the leaderboard (this site: a Steam profile link), so the next
// submission is one click. A best belongs to one board (rules version + season, BOARD_ID): once the
// rules change or the boards are reset, it is forgotten with them. A cleared level is not: the grade
// that clears it does not depend on the score values, so the progress survives a new board.
// The mode last chosen is kept too: only a competitive session (no pause) becomes a sendable best.
import { BOARD_ID, DIFFICULTIES, type Difficulty } from "./config";
import { DEFAULT_SETTINGS, parseSettings, type Settings } from "./settings";
import { gradeAtLeast, type Grade } from "./summary";

/** Lowest grade that clears a level (opens the next one). */
export const UNLOCK_GRADE: Grade = "C";

/** Longest identity kept (a profile URL is far shorter). */
export const IDENTITY_MAX = 300;
/** Longest share code kept (a full minute of shots is a few kilobytes). */
const CODE_MAX = 8_000;
const CODE = /^[A-Za-z0-9_-]+$/;

/**
 * Training: pause and settings mid-session, never ranked. Competitive: no pause, ranked. The first
 * one is the default: a first visit discovers the game in training.
 */
export const MODES = ["training", "competitive"] as const;
export type Mode = (typeof MODES)[number];

/** Only a competitive session may become a best, be sent to the leaderboard, be ranked or clear a level. */
export function isRanked(mode: Mode): boolean {
    return mode === "competitive";
}

export interface BestRun {
    readonly score: number;
    /** Share code of the session (core/share.ts): replays it, and the leaderboard verifies it. */
    readonly code: string;
    /** Already sent to the leaderboard. */
    readonly submitted: boolean;
    /** BOARD_ID it was played for; a best from another board is dropped on read. */
    readonly board: string;
}

export interface SavedData {
    readonly best: Readonly<Partial<Record<Difficulty, BestRun>>>;
    /** Levels finished at UNLOCK_GRADE or better (by a competitive session that could be stored), in level order. */
    readonly cleared: readonly Difficulty[];
    /** Last level selected on the start screen. */
    readonly selected: Difficulty;
    /** Last mode selected on the start screen. */
    readonly mode: Mode;
    readonly identity: string;
    readonly settings: Settings;
}

export const EMPTY_SAVED: SavedData = {
    best: {},
    cleared: [],
    selected: DIFFICULTIES[0],
    mode: MODES[0],
    identity: "",
    settings: DEFAULT_SETTINGS,
};

function parseBest(raw: unknown): BestRun | null {
    if (typeof raw !== "object" || raw === null) return null;
    const r = raw as Record<string, unknown>;
    if (typeof r.score !== "number" || !Number.isInteger(r.score) || r.score <= 0) return null;
    if (typeof r.code !== "string" || r.code.length > CODE_MAX || !CODE.test(r.code)) return null;
    if (r.board !== BOARD_ID) return null;
    return { score: r.score, code: r.code, submitted: r.submitted === true, board: BOARD_ID };
}

/**
 * Cleared levels. Data saved before they were tracked has no `cleared` list: a level opened then
 * once it had a best above 0, so any such best (from any board, as the rules may have changed since)
 * counts as cleared, and no player loses a level already open.
 */
function parseCleared(r: Record<string, unknown>): Difficulty[] {
    if (Array.isArray(r.cleared)) {
        const list: unknown[] = r.cleared;
        return DIFFICULTIES.filter((d) => list.includes(d));
    }
    if (typeof r.best !== "object" || r.best === null) return [];
    const b = r.best as Record<string, unknown>;
    return DIFFICULTIES.filter((d) => {
        const run = b[d];
        if (typeof run !== "object" || run === null) return false;
        const score = (run as Record<string, unknown>).score;
        return typeof score === "number" && Number.isInteger(score) && score > 0;
    });
}

/** Reads stored data defensively: anything unexpected falls back to empty values. */
export function parseSaved(raw: unknown): SavedData {
    if (typeof raw !== "object" || raw === null) return EMPTY_SAVED;
    const r = raw as Record<string, unknown>;
    const best: Partial<Record<Difficulty, BestRun>> = {};
    if (typeof r.best === "object" && r.best !== null) {
        const b = r.best as Record<string, unknown>;
        for (const d of DIFFICULTIES) {
            const run = parseBest(b[d]);
            if (run) best[d] = run;
        }
    }
    const identity = typeof r.identity === "string" && r.identity.length <= IDENTITY_MAX ? r.identity.trim() : "";
    const selected = DIFFICULTIES.find((d) => d === r.selected) ?? DIFFICULTIES[0];
    const mode = MODES.find((m) => m === r.mode) ?? MODES[0];
    return { best, cleared: parseCleared(r), selected, mode, identity, settings: parseSettings(r.settings) };
}

/** Personal best score of a level, 0 without one. */
export function bestScore(saved: SavedData, difficulty: Difficulty): number {
    return saved.best[difficulty]?.score ?? 0;
}

/** Records a session; it becomes the level's best (not yet submitted) when it beats it. */
export function recordScore(
    saved: SavedData,
    difficulty: Difficulty,
    score: number,
    code: string,
): { saved: SavedData; newBest: boolean } {
    if (score <= bestScore(saved, difficulty)) return { saved, newBest: false };
    const run: BestRun = { score, code, submitted: false, board: BOARD_ID };
    return { saved: { ...saved, best: { ...saved.best, [difficulty]: run } }, newBest: true };
}

/** Marks the level's best as sent, when `code` is still that best. */
export function markSubmitted(saved: SavedData, difficulty: Difficulty, code: string): SavedData {
    const run = saved.best[difficulty];
    if (!run || run.code !== code || run.submitted) return saved;
    return { ...saved, best: { ...saved.best, [difficulty]: { ...run, submitted: true } } };
}

/** Records a session's grade: UNLOCK_GRADE or better clears its level (and opens the next one). */
export function recordClear(saved: SavedData, difficulty: Difficulty, grade: Grade): SavedData {
    if (!gradeAtLeast(grade, UNLOCK_GRADE) || saved.cleared.includes(difficulty)) return saved;
    return { ...saved, cleared: DIFFICULTIES.filter((d) => d === difficulty || saved.cleared.includes(d)) };
}

/** Levels open one after the other: Recruit always, the next one once the level below is cleared. */
export function isUnlocked(saved: SavedData, difficulty: Difficulty): boolean {
    const index = DIFFICULTIES.indexOf(difficulty);
    return index === 0 || saved.cleared.includes(DIFFICULTIES[index - 1]);
}

/** Level shown selected on the start screen: the last one chosen, or the first level once that one is locked. */
export function selectedLevel(saved: SavedData): Difficulty {
    return isUnlocked(saved, saved.selected) ? saved.selected : DIFFICULTIES[0];
}

/** Remembers the level chosen. */
export function selectLevel(saved: SavedData, difficulty: Difficulty): SavedData {
    return saved.selected === difficulty ? saved : { ...saved, selected: difficulty };
}

/** Remembers the mode chosen. */
export function selectMode(saved: SavedData, mode: Mode): SavedData {
    return saved.mode === mode ? saved : { ...saved, mode };
}

/** A finished session, as the end of a run records it. */
export interface FinishedSession {
    readonly difficulty: Difficulty;
    readonly score: number;
    readonly grade: Grade;
    /** Share code of the session. */
    readonly code: string;
    readonly mode: Mode;
    /**
     * The session could be sent at all: not a shortened test session (its code would not replay
     * faithfully) and not one the server would refuse (`isHuman`).
     */
    readonly eligible: boolean;
}

/**
 * Records a finished session. Only an eligible competitive session counts: it can become the
 * level's best (the run that may be sent to the leaderboard) and clears its level at UNLOCK_GRADE
 * or better. A training session records nothing: with a pause, its grade proves less.
 */
export function recordSession(saved: SavedData, session: FinishedSession): { saved: SavedData; newBest: boolean } {
    if (!session.eligible || !isRanked(session.mode)) return { saved, newBest: false };
    const recorded = recordScore(saved, session.difficulty, session.score, session.code);
    return { saved: recordClear(recorded.saved, session.difficulty, session.grade), newBest: recorded.newBest };
}

/** What the results suggest next (`levelGuide`). */
export interface LevelGuide {
    /** This session counted (competitive, eligible) and reached UNLOCK_GRADE. */
    readonly cleared: boolean;
    /** The level above, once open. */
    readonly next: Difficulty | null;
    /** The level below, offered after a session under UNLOCK_GRADE on a level above the first. */
    readonly lower: Difficulty | null;
    /**
     * "locked": the level above is still closed (say how to open it). "top": the last level at
     * UNLOCK_GRADE or better (beat the best). "stepDown": the last level under it (the level below
     * helps to progress). null: nothing to add.
     */
    readonly hint: "locked" | "top" | "stepDown" | null;
}

/**
 * Guidance after a session, so a player who progresses is not sent back to a plain menu. `saved` is
 * read after the session was recorded; `counted`: the session was competitive and eligible.
 */
export function levelGuide(saved: SavedData, difficulty: Difficulty, grade: Grade, counted: boolean): LevelGuide {
    const index = DIFFICULTIES.indexOf(difficulty);
    const above: Difficulty | undefined = DIFFICULTIES[index + 1];
    const passed = gradeAtLeast(grade, UNLOCK_GRADE);
    const next = above && isUnlocked(saved, above) ? above : null;
    const lower = !passed && index > 0 ? DIFFICULTIES[index - 1] : null;
    // The last level is above the first, so a run under the grade there always has a level below.
    const hint = above ? (next ? null : "locked") : passed ? "top" : "stepDown";
    return { cleared: counted && passed, next, lower, hint };
}
