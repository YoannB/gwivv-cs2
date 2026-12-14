// @vitest-environment node
// Balance simulation: seeded bot players on the real engine. Each profile has a reaction time, a
// follow-up shot delay, a head-aim share, an aim spread and an error rate (decoys shot, early shots).
// Bots read the true game state (what the screen shows) with their reaction delay, so the scores
// below are what the scoring rules make of a given skill level. Deterministic: no Math.random, no
// transcendental maths; the bots draw from their own seeded generator.
//
// The default run (a few seeds) guards the balance in `npm run test`. The full table, as reported in
// docs/sage-range.md (Balance), comes from more seeds:
//   RANGE_BALANCE_RUNS=200 npx vitest run games/sage-range/core/balance.test.ts
import { describe, expect, it } from "vitest";
import { DIFFICULTIES, FIRE_COOLDOWN_TICKS, TICK_MS, type Difficulty } from "./config";
import { createGame, stepGame, type Target } from "./engine";
import { createRng, nextFloat, type Rng } from "./rng";
import { isHuman } from "./submission";
import { gradeAtLeast, summarize, type Summary } from "./summary";

interface Profile {
    readonly name: string;
    /** Mean reaction to an opening and its spread, ms. */
    readonly reactMs: number;
    readonly reactSd: number;
    /** Delay before the next shot at a target still standing (miss, armour), ms. */
    readonly followMs: number;
    /** Share of shots aimed at the head. */
    readonly headAim: number;
    /** Aim spread on a front-rail Recruit target, arena units (grows with distance and motion). */
    readonly spread: number;
    /** Share of opened decoys shot anyway, and of hostiles shot before they open. */
    readonly decoy: number;
    readonly early: number;
}

const PROFILES: readonly Profile[] = [
    { name: "pro", reactMs: 190, reactSd: 25, followMs: 130, headAim: 0.65, spread: 6, decoy: 0.02, early: 0.02 },
    { name: "good", reactMs: 300, reactSd: 40, followMs: 200, headAim: 0.45, spread: 10, decoy: 0.05, early: 0.04 },
    // A "good" player with a pro's reactions: isolates what speed alone is worth.
    {
        name: "good+speed",
        reactMs: 190,
        reactSd: 25,
        followMs: 130,
        headAim: 0.45,
        spread: 10,
        decoy: 0.05,
        early: 0.04,
    },
    { name: "average", reactMs: 420, reactSd: 60, followMs: 280, headAim: 0.3, spread: 14, decoy: 0.1, early: 0.07 },
    { name: "casual", reactMs: 550, reactSd: 80, followMs: 350, headAim: 0.2, spread: 18, decoy: 0.15, early: 0.1 },
];

/** Bell-shaped draw, mean 0, deviation 1 (sum of four uniforms: no transcendental maths). */
function bell(rng: Rng): number {
    const sum = nextFloat(rng) + nextFloat(rng) + nextFloat(rng) + nextFloat(rng);
    return (sum - 2) * Math.sqrt(3);
}

const ticks = (ms: number) => Math.max(1, Math.round(ms / TICK_MS));

interface Plan {
    at: number;
    mode: "kill" | "decoy" | "early";
}

/** One full session of `profile` on `level`, seeded by `seed`. */
function play(level: Difficulty, seed: number, profile: Profile): Summary {
    const state = createGame({ difficulty: level, seed });
    const rng = createRng(seed ^ 0x5bd1e995);
    const plans = new Map<number, Plan>();
    const guarded = new Set<number>();
    const opened = new Set<number>();
    let ready = 0;
    const react = () => ticks(Math.max(120, profile.reactMs + profile.reactSd * bell(rng)));
    while (!state.over) {
        const now = state.tick;
        for (const target of state.targets) {
            const looksHostile = target.kind === "valid" || target.mimic;
            if (target.phase === "guard" && looksHostile && !guarded.has(target.id)) {
                guarded.add(target.id);
                if (nextFloat(rng) < profile.early) {
                    const at = target.phaseStart + target.guardTicks + Math.floor(nextFloat(rng) * 12);
                    plans.set(target.id, { at, mode: "early" });
                }
            }
            if (target.phase === "open" && !opened.has(target.id)) {
                opened.add(target.id);
                const at = (target.openedAt as number) + react();
                if (target.kind === "valid") plans.set(target.id, { at, mode: "kill" });
                else if (nextFloat(rng) < profile.decoy) plans.set(target.id, { at, mode: "decoy" });
                else plans.delete(target.id);
            }
        }
        const shots: { x: number; y: number }[] = [];
        let pick: { id: number; plan: Plan; target: Target } | null = null;
        for (const [id, plan] of plans) {
            const target = state.targets.find((t) => t.id === id);
            if (!target || target.phase === "retreat" || (plan.mode === "early" && target.phase !== "guard")) {
                plans.delete(id);
            } else if (now >= ready && plan.at <= now && (!pick || plan.at < pick.plan.at)) {
                pick = { id, plan, target };
            }
        }
        if (pick) {
            const { id, plan, target } = pick;
            const head = nextFloat(rng) < profile.headAim;
            const spread = (profile.spread * target.size) / 64 + (Math.abs(target.vq) / 100) * 1.5;
            const x = target.x + spread * bell(rng);
            const y = (head ? target.y - target.headDy : target.y) + spread * bell(rng);
            shots.push({ x: Math.round(x), y: Math.round(y) });
            ready = now + FIRE_COOLDOWN_TICKS;
            if (plan.mode === "kill") {
                plans.set(id, { at: now + ticks(profile.followMs + profile.reactSd * 0.5 * bell(rng)), mode: "kill" });
            } else {
                plans.delete(id);
            }
        }
        stepGame(state, shots);
    }
    return summarize(state);
}

interface Row {
    readonly level: Difficulty;
    readonly profile: string;
    readonly mean: number;
    readonly killRate: number;
    readonly reactionMs: number;
    /** Share of sessions graded C or better. */
    readonly gradeC: number;
    readonly human: number;
}

function simulate(runs: number): Row[] {
    const rows: Row[] = [];
    for (const level of DIFFICULTIES) {
        for (const profile of PROFILES) {
            let score = 0;
            let kills = 0;
            let hostiles = 0;
            let reaction = 0;
            let gradeC = 0;
            let human = 0;
            for (let run = 0; run < runs; run += 1) {
                const summary = play(level, 1000 + run, profile);
                score += summary.score;
                kills += summary.kills;
                hostiles += summary.kills + summary.escaped;
                reaction += summary.reactionMs ?? 0;
                if (gradeAtLeast(summary.grade, "C")) gradeC += 1;
                if (isHuman(summary)) human += 1;
            }
            rows.push({
                level,
                profile: profile.name,
                mean: score / runs,
                killRate: kills / hostiles,
                reactionMs: reaction / runs,
                gradeC: gradeC / runs,
                human: human / runs,
            });
        }
    }
    return rows;
}

function table(rows: readonly Row[]): string {
    const lines = ["| level | profile | mean score | hostiles killed | reaction | grade >= C | isHuman |"];
    lines.push("|---|---|---|---|---|---|---|");
    for (const r of rows) {
        const pct = (v: number) => `${Math.round(v * 100)}%`;
        lines.push(
            `| ${r.level} | ${r.profile} | ${Math.round(r.mean)} | ${pct(r.killRate)} | ${Math.round(r.reactionMs)} ms | ${pct(r.gradeC)} | ${pct(r.human)} |`,
        );
    }
    return lines.join("\n");
}

const RUNS = Number(process.env.RANGE_BALANCE_RUNS ?? 40);

describe("balance (seeded bots on the real engine)", () => {
    const rows = simulate(RUNS);
    const mean = (level: Difficulty, profile: string) =>
        (rows.find((r) => r.level === level && r.profile === profile) as Row).mean;
    if (process.env.RANGE_BALANCE_RUNS) process.stdout.write(`\n${table(rows)}\n`);

    it("is deterministic: the same seed plays the same session", () => {
        const [profile] = PROFILES;
        expect(play("elite", 7, profile)).toEqual(play("elite", 7, profile));
    });

    it("makes speed matter: clearly, not crushingly", () => {
        for (const level of DIFFICULTIES) {
            const gap = mean(level, "pro") / mean(level, "good");
            expect(gap).toBeGreaterThan(1.2);
            expect(gap).toBeLessThan(1.7);
            // Reactions alone (same aim, same decisions) are worth at least a tenth more.
            expect(mean(level, "good+speed") / mean(level, "good")).toBeGreaterThan(1.1);
        }
    });

    it("ranks every skill level in order", () => {
        for (const level of DIFFICULTIES) {
            expect(mean(level, "pro")).toBeGreaterThan(mean(level, "good+speed"));
            expect(mean(level, "good+speed")).toBeGreaterThan(mean(level, "good"));
            expect(mean(level, "good")).toBeGreaterThan(mean(level, "average"));
            expect(mean(level, "average")).toBeGreaterThan(mean(level, "casual"));
        }
    });

    it("keeps decisions and head precision worth it next to speed", () => {
        const good = PROFILES[1];
        const total = (profile: Profile) => {
            let sum = 0;
            for (let run = 0; run < 20; run += 1) sum += play("regular", 2000 + run, profile).score;
            return sum;
        };
        const base = total(good);
        // Shooting more decoys and early: the penalties and the lost streaks cost a fifth or more.
        expect(total({ ...good, decoy: 0.25, early: 0.12 }) / base).toBeLessThan(0.8);
        // Aiming only at the body: the head bonus and the head precision bonus are lost.
        expect(total({ ...good, headAim: 0 }) / base).toBeLessThan(0.95);
    });

    it("keeps the grades: a good human clears Recruit (grade C), and every bot passes as human", () => {
        const good = rows.find((r) => r.level === "recruit" && r.profile === "good") as Row;
        expect(good.gradeC).toBeGreaterThanOrEqual(0.9);
        for (const row of rows) expect(row.human).toBe(1);
    });
});
