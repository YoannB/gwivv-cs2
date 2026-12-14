// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
    DIFFICULTIES,
    DIFFICULTY_CONFIGS,
    EMERGE_TICKS,
    FIRE_COOLDOWN_TICKS,
    POINTS,
    RETREAT_TICKS,
    SPEED_FLOOR_TICKS,
} from "./config";
import {
    brakeDistance,
    createGame,
    hitZone,
    looksValid,
    multiplier,
    speedBonus,
    stepGame,
    type GameState,
    type Target,
} from "./engine";

function target(over: Partial<Target> = {}): Target {
    return {
        id: 99,
        kind: "valid",
        mimic: false,
        rail: 2,
        homeX: 800,
        x: 800,
        y: 600,
        xq: 80000,
        vq: 0,
        maxSpeed: 0,
        dir: 1,
        size: 50,
        bodyA: 31,
        bodyB: 50,
        corner: 11,
        headR: 21,
        headDy: 69,
        neckA: 12,
        travel: 0,
        vest: true,
        helmet: false,
        hp: 2,
        phase: "open",
        phaseStart: 0,
        guardTicks: 30,
        holdTicks: 0,
        openTicks: 60,
        openedAt: 0,
        aimedAt: null,
        hitAt: null,
        outcome: null,
        ...over,
    };
}

/** A game with no spawning, holding the given targets. */
function arena(...targets: Target[]): GameState {
    const state = createGame({ difficulty: "regular", seed: 1 });
    state.nextSpawnTick = Number.POSITIVE_INFINITY;
    state.targets = targets;
    return state;
}

const HEAD = { x: 800, y: 531 };
const BODY = { x: 800, y: 610 };
const VOID = { x: 100, y: 100 };

describe("createGame", () => {
    it("uses the difficulty's session length by default", () => {
        expect(createGame({ difficulty: "elite", seed: 3 }).config).toBe(DIFFICULTY_CONFIGS.elite);
    });

    it("accepts a shorter session (tests)", () => {
        const state = createGame({ difficulty: "elite", seed: 3, durationTicks: 120 });
        expect(state.config.durationTicks).toBe(120);
        expect(state.config.openTicks).toBe(DIFFICULTY_CONFIGS.elite.openTicks);
    });
});

describe("looksValid", () => {
    it("is true for a valid target", () => {
        expect(looksValid(target())).toBe(true);
    });

    it("is true for a mimic decoy until it opens", () => {
        expect(looksValid(target({ kind: "decoy", mimic: true, phase: "emerge" }))).toBe(true);
        expect(looksValid(target({ kind: "decoy", mimic: true, phase: "guard" }))).toBe(true);
        expect(looksValid(target({ kind: "decoy", mimic: true, phase: "open" }))).toBe(false);
    });

    it("is false for a plain decoy", () => {
        expect(looksValid(target({ kind: "decoy", phase: "guard" }))).toBe(false);
    });
});

describe("multiplier", () => {
    it("grows with the streak, up to its cap", () => {
        expect(multiplier(0)).toBe(100);
        expect(multiplier(3)).toBe(130);
        expect(multiplier(50)).toBe(100 + POINTS.streakCap * POINTS.streakStep);
    });
});

describe("speedBonus", () => {
    it("pays the full bonus at the floor and no more under it (no reward for inhuman reactions)", () => {
        expect(speedBonus(SPEED_FLOOR_TICKS, 72)).toBe(POINTS.speed);
        expect(speedBonus(1, 72)).toBe(POINTS.speed);
        expect(speedBonus(0, 72)).toBe(POINTS.speed);
    });

    it("falls on a quadratic curve to 0 at the end of the window, and stays at 0 past it", () => {
        // Halfway through the room after the floor: a quarter of the bonus.
        expect(speedBonus(SPEED_FLOOR_TICKS + 30, SPEED_FLOOR_TICKS + 60)).toBe(POINTS.speed / 4);
        expect(speedBonus(71, 72)).toBe(Math.floor(POINTS.speed / (63 * 63)));
        expect(speedBonus(72, 72)).toBe(0);
        expect(speedBonus(80, 72)).toBe(0);
    });

    it("drops fastest while the kill is fast: a ~190 ms kill clearly beats a ~300 ms one", () => {
        const fast = speedBonus(11, 72);
        const good = speedBonus(18, 72);
        const late = speedBonus(54, 72);
        expect(fast - good).toBeGreaterThan(40);
        expect(speedBonus(54, 72) - speedBonus(61, 72)).toBeLessThan(fast - good);
        expect(late).toBeLessThan(good);
    });
});

describe("hitZone", () => {
    it("tells head, body and miss apart", () => {
        const t = target();
        expect(hitZone(t, HEAD.x, HEAD.y)).toBe("head");
        expect(hitZone(t, BODY.x, BODY.y)).toBe("body");
        expect(hitZone(t, 800 + 40, 600)).toBeNull();
        expect(hitZone(t, 800, 600 + 51)).toBeNull();
    });

    it("counts the neck between the head and the torso as the body", () => {
        const t = target();
        expect(hitZone(t, 800 + 12, 549)).toBe("body");
        expect(hitZone(t, 800 + 13, 549)).toBeNull();
        // Beside the neck column, above the head centre: outside every zone.
        expect(hitZone(t, 800 + 12, 510)).toBeNull();
        expect(hitZone(t, 800 + 12, 560)).toBe("body");
    });

    it("follows the rounded corners of the torso", () => {
        const t = target();
        expect(hitZone(t, 800 + 30, 600 + 49)).toBeNull();
        expect(hitZone(t, 800 - 25, 600 - 45)).toBe("body");
        expect(hitZone(t, 800 + 30, 600)).toBe("body");
    });
});

describe("brakeDistance", () => {
    it("adds up the speeds left while braking, tick by tick", () => {
        expect(brakeDistance(6, 6)).toBe(0);
        expect(brakeDistance(12, 6)).toBe(6);
        expect(brakeDistance(130, 8)).toBe(
            [122, 114, 106, 98, 90, 82, 74, 66, 58, 50, 42, 34, 26, 18, 10, 2].reduce((a, b) => a + b),
        );
        expect(brakeDistance(1, 8)).toBe(0);
    });

    it("needs no room when still or unable to brake", () => {
        expect(brakeDistance(0, 8)).toBe(0);
        expect(brakeDistance(-5, 8)).toBe(0);
        expect(brakeDistance(50, 0)).toBe(0);
    });
});

describe("stepGame", () => {
    it("ends the session after its last tick, then does nothing", () => {
        const state = createGame({ difficulty: "recruit", seed: 1, durationTicks: 2 });
        expect(stepGame(state, [])).toEqual([]);
        expect(stepGame(state, [])).toEqual([{ type: "end" }]);
        expect(state.over).toBe(true);
        expect(stepGame(state, [VOID])).toEqual([]);
        expect(state.tick).toBe(2);
    });

    it("penalises a wasted shot, never below zero, and logs it", () => {
        const state = arena();
        const events = stepGame(state, [VOID]);
        expect(events).toEqual([{ type: "wasted", ...VOID, points: POINTS.wasted }]);
        expect(state.score).toBe(0);
        expect(state.stats.wasted).toBe(1);
        expect(state.log).toEqual([{ t: 0, ...VOID }]);
    });

    it("ignores shots inside the trigger cooldown", () => {
        const state = arena();
        stepGame(state, [VOID, VOID]);
        expect(state.stats.shots).toBe(1);
        for (let i = 1; i < FIRE_COOLDOWN_TICKS; i += 1) stepGame(state, [VOID]);
        expect(state.stats.shots).toBe(1);
        stepGame(state, [VOID]);
        expect(state.stats.shots).toBe(2);
    });

    it("punishes an early shot on a rising target, whatever it is", () => {
        const t = target({ kind: "decoy", phase: "emerge", openedAt: null });
        const state = arena(t);
        state.score = 500;
        state.streak = 4;
        expect(stepGame(state, [BODY])).toEqual([{ type: "early", ...BODY, points: POINTS.early }]);
        expect(state.score).toBe(500 + POINTS.early);
        expect(state.streak).toBe(0);
        expect(state.penaltyTick).toBe(0);
        expect(state.stats.early).toBe(1);
        expect(t.outcome).toBe("early");
        expect(t.phase).toBe("retreat");
    });

    it("punishes an early shot on a holding valid target or a mimic", () => {
        for (const over of [{}, { kind: "decoy" as const, mimic: true }]) {
            const state = arena(target({ phase: "guard", openedAt: null, ...over }));
            expect(stepGame(state, [BODY])[0].type).toBe("early");
        }
    });

    it("punishes a shot on a visible decoy, holding or open", () => {
        for (const phase of ["guard", "open"] as const) {
            const t = target({ kind: "decoy", phase });
            const state = arena(t);
            state.score = 1000;
            expect(stepGame(state, [BODY])).toEqual([{ type: "decoy", ...BODY, points: POINTS.decoy }]);
            expect(state.stats.decoyHits).toBe(1);
            expect(t.outcome).toBe("decoy");
        }
    });

    it("needs two body hits, timing the first damage once", () => {
        const t = target();
        const state = arena(t);
        state.tick = 10;
        expect(stepGame(state, [BODY])).toEqual([{ type: "hit", ...BODY, headshot: false }]);
        expect(t.hp).toBe(1);
        expect(t.hitAt).toBe(10);
        for (let i = 1; i < FIRE_COOLDOWN_TICKS; i += 1) stepGame(state, []);
        const events = stepGame(state, [BODY]);
        expect(events[0]).toMatchObject({ type: "kill", headshot: false });
        expect(t.hitAt).toBe(10);
        expect(state.stats).toMatchObject({ hits: 2, headHits: 0, kills: 1, ttdTicks: 10, ttdCount: 1 });
    });

    it("drops an unarmoured target with one body hit", () => {
        const state = arena(target({ vest: false }));
        expect(stepGame(state, [BODY])[0]).toMatchObject({ type: "kill", headshot: false });
    });

    it("needs two head hits through a helmet", () => {
        const t = target({ helmet: true });
        const state = arena(t);
        expect(stepGame(state, [HEAD])).toEqual([{ type: "hit", ...HEAD, headshot: true }]);
        for (let i = 1; i < FIRE_COOLDOWN_TICKS; i += 1) stepGame(state, []);
        expect(stepGame(state, [HEAD])[0]).toMatchObject({ type: "kill", headshot: true });
        expect(state.stats.headHits).toBe(2);
    });

    it("kills with one head hit, rewarding speed and streak", () => {
        const t = target();
        const state = arena(t);
        state.streak = 2;
        state.tick = 15;
        // 15 ticks into a 60-tick window: 45 ticks left of the 51 after the floor.
        const speed = Math.floor((POINTS.speed * 45 * 45) / (51 * 51));
        const points = Math.floor(((POINTS.kill + POINTS.headshot + speed) * multiplier(2)) / 100);
        expect(stepGame(state, [HEAD])).toEqual([{ type: "kill", ...HEAD, points, headshot: true }]);
        expect(state.streak).toBe(3);
        expect(state.bestStreak).toBe(3);
        expect(state.stats.headHits).toBe(1);
        expect(t.outcome).toBe("kill");
    });

    it("keeps the best streak when a lower one ends with a kill", () => {
        const state = arena(target());
        state.bestStreak = 9;
        stepGame(state, [HEAD]);
        expect(state.bestStreak).toBe(9);
    });

    it("starts the reaction time on the first aimed shot near an open valid target", () => {
        const open = target();
        const near = target({ id: 2, x: 300, homeX: 300 });
        const decoy = target({ id: 3, kind: "decoy", x: 900, homeX: 900 });
        const holding = target({ id: 4, phase: "guard", x: 1000, homeX: 1000, openedAt: null });
        const state = arena(open, near, decoy, holding);
        state.tick = 12;
        stepGame(state, [{ x: 860, y: 600 }]);
        expect(open.aimedAt).toBe(12);
        expect(near.aimedAt).toBeNull();
        expect(state.stats).toMatchObject({ reactionTicks: 12, reactionCount: 1 });
        for (let i = 0; i < FIRE_COOLDOWN_TICKS; i += 1) stepGame(state, []);
        stepGame(state, [{ x: 860, y: 600 }]);
        expect(open.aimedAt).toBe(12);
        expect(state.stats.reactionCount).toBe(1);
    });

    it("hits the front target when two overlap, and skips sinking ones", () => {
        const back = target({ id: 1, rail: 0 });
        const front = target({ id: 2, rail: 2 });
        const back2 = target({ id: 3, rail: 1 });
        const sinking = target({ id: 4, rail: 2, phase: "retreat", phaseStart: 0 });
        const state = arena(sinking, back, front, back2);
        stepGame(state, [HEAD]);
        expect(front.outcome).toBe("kill");
        expect(back.outcome).toBeNull();
        expect(back2.outcome).toBeNull();
    });
});

describe("target phases", () => {
    it("rises, holds, opens, then sinks and leaves", () => {
        const t = target({ phase: "emerge", phaseStart: 0, guardTicks: 5, openTicks: 4, openedAt: null });
        const state = arena(t);
        const run = (n: number) => {
            for (let i = 0; i < n; i += 1) stepGame(state, []);
        };
        run(EMERGE_TICKS);
        expect(t.phase).toBe("emerge");
        run(1);
        expect(t.phase).toBe("guard");
        run(4);
        expect(t.phase).toBe("guard");
        run(1);
        expect(t.phase).toBe("open");
        expect(t.openedAt).toBe(EMERGE_TICKS + 5);
        run(3);
        expect(t.phase).toBe("open");
        run(1);
        expect(t.outcome).toBe("escaped");
        expect(state.stats.escaped).toBe(1);
        run(RETREAT_TICKS - 1);
        expect(state.targets).toHaveLength(1);
        run(1);
        expect(state.targets).toHaveLength(0);
    });

    it("waits a hidden hold once the ring is full", () => {
        const t = target({ phase: "guard", phaseStart: 0, guardTicks: 2, holdTicks: 3, openedAt: null });
        const state = arena(t);
        for (let i = 0; i < 5; i += 1) stepGame(state, []);
        expect(t.phase).toBe("guard");
        stepGame(state, []);
        expect(t.phase).toBe("open");
        expect(state.lastOpenTick).toBe(5);
    });

    it("staggers openings and caps the open windows", () => {
        const ready = () => target({ phase: "guard", phaseStart: 0, guardTicks: 0, openedAt: null });
        const a = ready();
        const b = ready();
        const state = arena(a, b);
        stepGame(state, []);
        expect([a.phase, b.phase]).toEqual(["open", "guard"]);
        // Regular allows one window at a time: b waits for a to close, then for the gap.
        for (let i = 0; i < 59; i += 1) stepGame(state, []);
        expect(b.phase).toBe("guard");
        const elite = createGame({ difficulty: "elite", seed: 1 });
        elite.nextSpawnTick = Number.POSITIVE_INFINITY;
        const c = ready();
        const d = ready();
        elite.targets = [c, d];
        stepGame(elite, []);
        expect(d.phase).toBe("guard");
        for (let i = 1; i < DIFFICULTY_CONFIGS.elite.openGapTicks; i += 1) stepGame(elite, []);
        expect(d.phase).toBe("guard");
        stepGame(elite, []);
        expect(d.phase).toBe("open");
    });

    it("rewards leaving a decoy alone", () => {
        const t = target({ kind: "decoy", openTicks: 1 });
        const state = arena(t);
        state.streak = 1;
        state.bestStreak = 1;
        stepGame(state, []);
        const events = stepGame(state, []);
        const points = Math.floor((POINTS.rejected * multiplier(1)) / 100);
        expect(events).toEqual([{ type: "rejected", x: 800, y: 600, points }]);
        expect(state.streak).toBe(2);
        expect(state.bestStreak).toBe(2);
        expect(state.stats.rejected).toBe(1);
    });

    it("keeps a higher best streak when rejecting a decoy", () => {
        const state = arena(target({ kind: "decoy", openTicks: 0 }));
        state.streak = 1;
        state.bestStreak = 7;
        stepGame(state, []);
        expect(state.bestStreak).toBe(7);
    });

    it("pays nothing for a decoy left alone outside a streak, and starts none", () => {
        const state = arena(target({ kind: "decoy", openTicks: 0 }));
        expect(stepGame(state, [])).toEqual([{ type: "rejected", x: 800, y: 600, points: 0 }]);
        expect(state.streak).toBe(0);
        expect(state.score).toBe(0);
        expect(state.stats.rejected).toBe(1);
    });

    it("scores 0 for a session without a single shot, on every level", () => {
        for (const difficulty of DIFFICULTIES) {
            for (let seed = 1; seed <= 10; seed += 1) {
                const state = createGame({ difficulty, seed });
                while (!state.over) stepGame(state, []);
                expect(state.score).toBe(0);
                expect(state.stats.rejected).toBeGreaterThan(0);
            }
        }
    });

    it("ends a streak when a valid target escapes", () => {
        const state = arena(target({ openTicks: 0 }));
        state.streak = 5;
        expect(stepGame(state, [])).toEqual([{ type: "escaped", x: 800, y: 600 }]);
        expect(state.streak).toBe(0);
    });

    it("accelerates to its top speed, then holds it", () => {
        const t = target({ maxSpeed: 10, travel: 50, openTicks: 1000 });
        const state = arena(t);
        const accel = DIFFICULTY_CONFIGS.regular.accel;
        stepGame(state, []);
        expect(t.vq).toBe(accel);
        stepGame(state, []);
        expect(t.vq).toBe(10);
        stepGame(state, []);
        expect([t.vq, t.xq]).toEqual([10, 80000 + accel + 20]);
    });

    it("brakes at the end of its lane, comes back, and turns again at the other end", () => {
        const t = target({ maxSpeed: 400, travel: 1, openTicks: 1000 });
        const state = arena(t);
        const seen: number[] = [];
        let turnedBack = false;
        for (let i = 0; i < 200; i += 1) {
            stepGame(state, []);
            seen.push(t.x);
            if (t.dir === -1) turnedBack = true;
            if (turnedBack && t.dir === 1) break;
        }
        expect(turnedBack).toBe(true);
        expect(t.dir).toBe(1);
        expect(Math.max(...seen)).toBeLessThanOrEqual(801);
        expect(Math.min(...seen)).toBe(799);
    });
});

describe("lane ends", () => {
    it("slows down before each end, never leaves the lane and never stalls there", () => {
        const accel = DIFFICULTY_CONFIGS.elite.accel;
        const state = createGame({ difficulty: "elite", seed: 1 });
        state.nextSpawnTick = Number.POSITIVE_INFINITY;
        const t = target({ maxSpeed: 130, travel: 100, openTicks: 100_000, phase: "guard", guardTicks: 100_000 });
        state.targets = [t];
        const xs: number[] = [];
        let still = 0;
        let longestStill = 0;
        let lastStep = 0;
        const turns: number[] = [];
        for (let i = 0; i < 1200; i += 1) {
            const before = t.xq;
            stepGame(state, []);
            xs.push(t.xq);
            still = t.xq === before ? still + 1 : 0;
            longestStill = Math.max(longestStill, still);
            const step = t.xq - before;
            if (step !== 0 && lastStep !== 0 && Math.sign(step) !== Math.sign(lastStep)) {
                turns.push(Math.max(Math.abs(step), Math.abs(lastStep)));
            }
            if (step !== 0) lastStep = step;
        }
        expect(Math.max(...xs)).toBeLessThanOrEqual(90_000);
        expect(Math.min(...xs)).toBeGreaterThanOrEqual(70_000);
        // It turns close to each end (less than one tick of top speed short), and comes straight back.
        expect(Math.max(...xs)).toBeGreaterThan(90_000 - 130);
        expect(Math.min(...xs)).toBeLessThan(70_000 + 130);
        expect(longestStill).toBeLessThanOrEqual(1);
        // It turns at a crawl: braked down to less than one tick of acceleration.
        expect(turns.length).toBeGreaterThan(4);
        expect(Math.max(...turns)).toBeLessThanOrEqual(accel);
    });

    it("brings back a target placed outside its lane", () => {
        const t = target({ maxSpeed: 50, travel: 10, xq: 95_000, x: 950, dir: 1, openTicks: 1000 });
        const state = arena(t);
        stepGame(state, []);
        expect(t.xq).toBe(81_000);
        expect(t.dir).toBe(-1);
    });
});

describe("spawning", () => {
    it("waits for its tick, then places a target on a rail", () => {
        const state = createGame({ difficulty: "elite", seed: 42 });
        for (let i = 0; i < 30; i += 1) stepGame(state, []);
        expect(state.targets).toHaveLength(0);
        stepGame(state, []);
        expect(state.targets).toHaveLength(1);
        const [t] = state.targets;
        expect(t.phase).toBe("emerge");
        expect(t.travel).toBe(DIFFICULTY_CONFIGS.elite.travel);
        expect(state.nextSpawnTick).toBeGreaterThan(30);
    });

    it("keeps still targets without travel", () => {
        const state = createGame({ difficulty: "recruit", seed: 42 });
        for (let i = 0; i < 31; i += 1) stepGame(state, []);
        expect(state.targets[0]).toMatchObject({ travel: 0, maxSpeed: 0 });
    });

    it("never exceeds the live cap and retries when there is no room", () => {
        const wall = target({ phase: "guard", guardTicks: 10_000, homeX: 800, travel: 5000 });
        const state = createGame({ difficulty: "recruit", seed: 9 });
        state.targets = [wall];
        for (let i = 0; i < 40; i += 1) stepGame(state, []);
        expect(state.targets).toEqual([wall]);
        expect(state.nextSpawnTick).toBe(30);

        const full = createGame({ difficulty: "recruit", seed: 9 });
        full.targets = [target({ phase: "guard", guardTicks: 10_000 }), target({ phase: "guard", guardTicks: 10_000 })];
        for (let i = 0; i < 40; i += 1) stepGame(full, []);
        expect(full.targets).toHaveLength(2);
    });

    it("is deterministic for a seed, and mixes valid targets, decoys and mimics", () => {
        const run = (seed: number) => {
            const state = createGame({ difficulty: "elite", seed });
            const seen: Target[] = [];
            while (!state.over) {
                stepGame(state, []);
                for (const t of state.targets) if (!seen.includes(t)) seen.push(t);
            }
            return { state, seen };
        };
        const a = run(7);
        const b = run(7);
        expect(a.state.stats).toEqual(b.state.stats);
        expect(a.seen.map((t) => [t.kind, t.x, t.rail])).toEqual(b.seen.map((t) => [t.kind, t.x, t.rail]));
        expect(a.seen.some((t) => t.kind === "valid")).toBe(true);
        expect(a.seen.some((t) => t.kind === "decoy" && !t.mimic)).toBe(true);
        expect(a.seen.some((t) => t.mimic)).toBe(true);
        expect(a.seen.some((t) => t.dir > 0) && a.seen.some((t) => t.dir < 0)).toBe(true);
        expect(a.state.stats.escaped + a.state.stats.rejected).toBeGreaterThan(20);
    });
});
