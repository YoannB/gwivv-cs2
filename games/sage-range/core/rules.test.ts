// @vitest-environment node
// rng, config guards, summary and formatting helpers.
import { describe, expect, it } from "vitest";
import {
    BOARD_ID,
    DIFFICULTY_CONFIGS,
    LEVEL_SCORE_FACTS,
    POINTS,
    SCORE_FACTS,
    SPEED_FLOOR_TICKS,
    TARGET_HP,
    TICK_MS,
    isDifficulty,
} from "./config";
import { createGame } from "./engine";
import { fill, formatClock, formatNumber, formatPercent, utcDay } from "./format";
import { chance, createRng, nextFloat, nextInt } from "./rng";
import {
    EMPTY_SAVED,
    MODES,
    UNLOCK_GRADE,
    bestScore,
    isRanked,
    isUnlocked,
    levelGuide,
    markSubmitted,
    parseSaved,
    recordClear,
    recordScore,
    recordSession,
    selectLevel,
    selectMode,
    selectedLevel,
    type SavedData,
} from "./saved";
import { GRADES, gradeAtLeast, gradeFor, summarize } from "./summary";

describe("SCORE_FACTS (the numbers of the start screen's score help)", () => {
    it("come from the rules, penalties as positive amounts", () => {
        expect(SCORE_FACTS.speedFloorMs).toBe(Math.round(SPEED_FLOOR_TICKS * TICK_MS));
        expect(SCORE_FACTS.streakMax).toBe(POINTS.streakCap * POINTS.streakStep);
        expect(SCORE_FACTS.decoy).toBe(-POINTS.decoy);
        expect(SCORE_FACTS.early).toBe(-POINTS.early);
        expect(SCORE_FACTS.wasted).toBe(-POINTS.wasted);
        for (const value of Object.values(SCORE_FACTS)) expect(value).toBeGreaterThan(0);
    });
});

describe("LEVEL_SCORE_FACTS (the per-level lines of the score help)", () => {
    it("reads armour, window, decoys and openings from each level", () => {
        expect(LEVEL_SCORE_FACTS.recruit).toEqual({
            bodyHits: 1,
            headHits: 1,
            windowMs: Math.round(DIFFICULTY_CONFIGS.recruit.openTicks * TICK_MS),
            decoyPercent: DIFFICULTY_CONFIGS.recruit.decoyPercent,
            mimicPercent: DIFFICULTY_CONFIGS.recruit.mimicPercent,
            maxOpen: DIFFICULTY_CONFIGS.recruit.maxOpen,
        });
        // A vest makes body hits take every hit point one by one; no helmet keeps the head at one hit.
        expect(LEVEL_SCORE_FACTS.regular).toMatchObject({ bodyHits: TARGET_HP, headHits: 1 });
        expect(LEVEL_SCORE_FACTS.elite).toMatchObject({ bodyHits: TARGET_HP, headHits: TARGET_HP });
        expect(LEVEL_SCORE_FACTS.regular.windowMs).toBe(950);
    });
});

describe("rng", () => {
    it("replays the same sequence for a seed and stays in range", () => {
        const a = createRng(123);
        const b = createRng(123);
        const xs = Array.from({ length: 200 }, () => nextFloat(a));
        expect(Array.from({ length: 200 }, () => nextFloat(b))).toEqual(xs);
        expect(xs.every((x) => x >= 0 && x < 1)).toBe(true);
        const ints = Array.from({ length: 500 }, () => nextInt(a, 3, 5));
        expect(new Set(ints)).toEqual(new Set([3, 4, 5]));
    });

    it("normalises the seed to 32 bits and draws chances", () => {
        expect(createRng(-1).state).toBe(0xffffffff);
        const rng = createRng(5);
        expect(chance(rng, 1)).toBe(true);
        expect(chance(rng, 0)).toBe(false);
    });
});

describe("isDifficulty", () => {
    it("accepts the three levels only", () => {
        expect(isDifficulty("elite")).toBe(true);
        expect(isDifficulty("god")).toBe(false);
        expect(isDifficulty(1)).toBe(false);
    });
});

describe("summarize", () => {
    it("reports an empty session without dividing by zero", () => {
        const s = summarize(createGame({ difficulty: "recruit", seed: 1 }));
        expect(s).toMatchObject({
            difficulty: "recruit",
            score: 0,
            bonus: 0,
            accuracy: 0,
            headshotRate: 0,
            reactionMs: null,
            timeToDamageMs: null,
            decisionRate: 0,
            grade: "D",
        });
    });

    it("adds the precision bonus and averages the timings", () => {
        const state = createGame({ difficulty: "elite", seed: 1 });
        state.score = 1000;
        state.bestStreak = 4;
        Object.assign(state.stats, {
            shots: 10,
            hits: 8,
            headHits: 4,
            kills: 5,
            rejected: 3,
            decoyHits: 1,
            early: 1,
            escaped: 0,
            wasted: 2,
            reactionTicks: 30,
            reactionCount: 2,
            ttdTicks: 36,
            ttdCount: 2,
        });
        const s = summarize(state);
        const bonus = Math.floor(POINTS.precisionBonus * 0.8) + Math.floor(POINTS.precisionBonus * 0.5);
        expect(s).toMatchObject({
            score: 1000 + bonus,
            baseScore: 1000,
            bonus,
            accuracy: 0.8,
            headshotRate: 0.5,
            reactionMs: Math.round(15 * TICK_MS),
            timeToDamageMs: Math.round(18 * TICK_MS),
            identified: 8,
            errors: 2,
            decisionRate: 0.8,
            bestStreak: 4,
        });
    });
});

describe("gradeFor", () => {
    it("climbs from D to S", () => {
        expect(gradeFor(1, 1, 1, 200)).toBe("S");
        expect(gradeFor(1, 0.8, 0.5, 400)).toBe("A");
        expect(gradeFor(0.9, 0.6, 0.4, 450)).toBe("B");
        expect(gradeFor(0.8, 0.6, 0.2, 900)).toBe("C");
        expect(gradeFor(0.5, 0.2, 0, null)).toBe("D");
    });
});

describe("gradeAtLeast", () => {
    it("orders the grades best first", () => {
        expect(GRADES).toEqual(["S", "A", "B", "C", "D"]);
        expect(gradeAtLeast("S", "C")).toBe(true);
        expect(gradeAtLeast("C", "C")).toBe(true);
        expect(gradeAtLeast("D", "C")).toBe(false);
        expect(gradeAtLeast("B", "A")).toBe(false);
    });
});

describe("format", () => {
    it("fills known placeholders and leaves unknown ones", () => {
        expect(fill("{score} pts {who}", { score: 12 })).toBe("12 pts {who}");
    });

    it("formats numbers, percents, clock and day", () => {
        expect(formatPercent(0.5, "en")).toBe("50%");
        expect(formatNumber(1234, "en")).toBe("1,234");
        expect(formatNumber(1.5, "en", 2)).toBe("1.50");
        expect(formatClock(3600, 60)).toBe("1:00");
        expect(formatClock(61, 60)).toBe("0:02");
        expect(formatClock(-5, 60)).toBe("0:00");
        expect(utcDay(new Date("2026-11-23T23:30:00Z"))).toBe("2026-11-23");
    });
});

describe("saved data", () => {
    const run = (score: number, code = "AbC", submitted = false) => ({ score, code, submitted, board: BOARD_ID });
    const empty = (more: Partial<SavedData> = {}): SavedData => ({ ...EMPTY_SAVED, ...more });

    it("reads stored data defensively", () => {
        expect(parseSaved(null)).toBe(EMPTY_SAVED);
        expect(parseSaved({ best: null, identity: 4 })).toEqual(EMPTY_SAVED);
        expect(parseSaved({ best: {}, identity: "x".repeat(301) })).toEqual(EMPTY_SAVED);
        expect(
            parseSaved({
                best: {
                    recruit: { score: 120, code: "AbC", submitted: true, board: BOARD_ID },
                    regular: { score: -4, code: "AbC", board: BOARD_ID },
                    elite: { score: 9, code: "no spaces" },
                    god: run(9),
                },
                cleared: [],
                identity: " steamcommunity.com/id/ace ",
            }),
        ).toEqual(empty({ best: { recruit: run(120, "AbC", true) }, identity: "steamcommunity.com/id/ace" }));
        expect(parseSaved({ best: { recruit: 120, regular: { score: 2.5, code: "A" } } }).best).toEqual({});
        expect(parseSaved({ best: { recruit: { score: 5, code: "A".repeat(8001) } } }).best).toEqual({});
        expect(parseSaved({ best: { recruit: { score: 5, code: 7 } } }).best).toEqual({});
        // A best from older rules or a reset board (or saved before boards were tracked) is forgotten.
        expect(parseSaved({ best: { recruit: { score: 5, code: "A" } } }).best).toEqual({});
        expect(parseSaved({ best: { recruit: { score: 5, code: "A", board: "v3-s1" } } }).best).toEqual({});
        expect(
            parseSaved({ best: { recruit: { score: 5, code: "A", submitted: "yes", board: BOARD_ID } } }).best,
        ).toEqual({
            recruit: run(5, "A"),
        });
    });

    it("reads the cleared levels and the selected level", () => {
        expect(parseSaved({ cleared: ["elite", "god", 3, "recruit", "elite"], selected: "regular" })).toEqual(
            empty({ cleared: ["recruit", "elite"], selected: "regular" }),
        );
        expect(parseSaved({ cleared: "recruit", selected: "god" })).toEqual(EMPTY_SAVED);
    });

    it("reads the selected mode, training by default", () => {
        expect(MODES[0]).toBe("training");
        expect(EMPTY_SAVED.mode).toBe("training");
        expect(parseSaved({ mode: "competitive" })).toEqual(empty({ mode: "competitive" }));
        expect(parseSaved({ mode: "ranked" })).toEqual(EMPTY_SAVED);
        const competitive = selectMode(EMPTY_SAVED, "competitive");
        expect(competitive.mode).toBe("competitive");
        expect(selectMode(competitive, "competitive")).toBe(competitive);
        expect(isRanked("competitive")).toBe(true);
        expect(isRanked("training")).toBe(false);
    });

    it("records a competitive session as a best and a clear, a training one not at all", () => {
        const session = { difficulty: "recruit", score: 500, grade: "B", code: "Run1", eligible: true } as const;
        expect(recordSession(EMPTY_SAVED, { ...session, mode: "competitive" })).toEqual({
            saved: empty({ best: { recruit: run(500, "Run1") }, cleared: ["recruit"] }),
            newBest: true,
        });
        // Training is never ranked and never opens the next level, whatever its grade.
        expect(recordSession(EMPTY_SAVED, { ...session, mode: "training", grade: "S" })).toEqual({
            saved: EMPTY_SAVED,
            newBest: false,
        });
        // A competitive session below the unlock grade can still be a best, without clearing.
        expect(recordSession(EMPTY_SAVED, { ...session, mode: "competitive", grade: "D" })).toEqual({
            saved: empty({ best: { recruit: run(500, "Run1") } }),
            newBest: true,
        });
        // A test session or one the server would refuse records nothing, in either mode.
        for (const mode of MODES) {
            expect(recordSession(EMPTY_SAVED, { ...session, mode, eligible: false })).toEqual({
                saved: EMPTY_SAVED,
                newBest: false,
            });
        }
    });

    it("keeps the levels opened under the former rule (any score) for data saved before clears", () => {
        // No `cleared` list: every best above 0, from any board, counts as cleared.
        expect(
            parseSaved({
                best: {
                    recruit: { score: 40, code: "A", board: "v3-s1" },
                    regular: { score: 0, code: "A", board: BOARD_ID },
                    elite: { score: 2.5 },
                },
            }).cleared,
        ).toEqual(["recruit"]);
        expect(parseSaved({ best: { recruit: null, regular: "x", elite: { score: "9" } } }).cleared).toEqual([]);
        expect(parseSaved({ identity: "" }).cleared).toEqual([]);
        // Once the list exists, the bests no longer open anything.
        expect(parseSaved({ best: { recruit: run(40) }, cleared: [] }).cleared).toEqual([]);
    });

    it("keeps the best run per difficulty, not yet submitted", () => {
        const first = recordScore(EMPTY_SAVED, "elite", 300, "Run1");
        expect(first).toEqual({ saved: empty({ best: { elite: run(300, "Run1") } }), newBest: true });
        expect(recordScore(first.saved, "elite", 300, "Run2")).toEqual({ saved: first.saved, newBest: false });
        expect(recordScore(first.saved, "elite", 0, "Run3").newBest).toBe(false);
        expect(bestScore(first.saved, "elite")).toBe(300);
        expect(bestScore(first.saved, "recruit")).toBe(0);
    });

    it("marks the best run as submitted only when it still is the best", () => {
        const saved = empty({ best: { elite: run(300, "Run1") } });
        expect(markSubmitted(saved, "elite", "Run1").best.elite).toEqual(run(300, "Run1", true));
        expect(markSubmitted(saved, "elite", "Old")).toBe(saved);
        expect(markSubmitted(saved, "recruit", "Run1")).toBe(saved);
        const sent = markSubmitted(saved, "elite", "Run1");
        expect(markSubmitted(sent, "elite", "Run1")).toBe(sent);
    });

    it("clears a level at the unlock grade or better, once", () => {
        expect(UNLOCK_GRADE).toBe("C");
        expect(recordClear(EMPTY_SAVED, "recruit", "D")).toBe(EMPTY_SAVED);
        const recruit = recordClear(EMPTY_SAVED, "recruit", "C");
        expect(recruit.cleared).toEqual(["recruit"]);
        expect(recordClear(recruit, "recruit", "S")).toBe(recruit);
        expect(recordClear(recordClear(EMPTY_SAVED, "elite", "A"), "recruit", "B").cleared).toEqual([
            "recruit",
            "elite",
        ]);
    });

    it("opens the levels one after the other, from the cleared ones", () => {
        expect(isUnlocked(EMPTY_SAVED, "recruit")).toBe(true);
        expect(isUnlocked(EMPTY_SAVED, "regular")).toBe(false);
        // A best alone (any score) no longer opens the next level.
        expect(isUnlocked(empty({ best: { recruit: run(40) } }), "regular")).toBe(false);
        const recruit = empty({ cleared: ["recruit"] });
        expect(isUnlocked(recruit, "regular")).toBe(true);
        expect(isUnlocked(recruit, "elite")).toBe(false);
        expect(isUnlocked(empty({ cleared: ["regular"] }), "elite")).toBe(true);
    });

    it("guides the next step after a session", () => {
        const none = { cleared: false, next: null, lower: null };
        // Recruit at C in competitive (recorded, so Regular is open): go to Regular.
        const recruit = empty({ cleared: ["recruit"] });
        expect(levelGuide(recruit, "recruit", "C", true)).toEqual({
            ...none,
            cleared: true,
            next: "regular",
            hint: null,
        });
        // The same grade in training (not counted, Regular still closed): how to open it.
        expect(levelGuide(EMPTY_SAVED, "recruit", "A", false)).toEqual({ ...none, hint: "locked" });
        // Recruit under the grade: nothing below, the hint says how to open Regular.
        expect(levelGuide(EMPTY_SAVED, "recruit", "D", true)).toEqual({ ...none, hint: "locked" });
        // Regular under the grade, Elite opened earlier: back to Recruit offered, Elite still reachable.
        const both = empty({ cleared: ["recruit", "regular"] });
        expect(levelGuide(both, "regular", "D", true)).toEqual({
            ...none,
            next: "elite",
            lower: "recruit",
            hint: null,
        });
        expect(levelGuide(recruit, "regular", "D", true)).toEqual({ ...none, lower: "recruit", hint: "locked" });
        // Elite: beat the best at C or better, otherwise the level below.
        expect(levelGuide(both, "elite", "B", true)).toEqual({ ...none, cleared: true, hint: "top" });
        expect(levelGuide(both, "elite", "B", false)).toEqual({ ...none, hint: "top" });
        expect(levelGuide(both, "elite", "D", true)).toEqual({ ...none, lower: "regular", hint: "stepDown" });
    });

    it("remembers the selected level, back to the first one when it is locked", () => {
        expect(selectedLevel(EMPTY_SAVED)).toBe("recruit");
        const chosen = selectLevel(empty({ cleared: ["recruit"] }), "regular");
        expect(chosen.selected).toBe("regular");
        expect(selectLevel(chosen, "regular")).toBe(chosen);
        expect(selectedLevel(chosen)).toBe("regular");
        expect(selectedLevel(empty({ selected: "elite", cleared: ["recruit"] }))).toBe("recruit");
    });
});
