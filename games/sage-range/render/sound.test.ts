// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { createSound, MAX_VOICES, soundsFor } from "./sound";

/** A minimal WebAudio mock: records the nodes made and the sources started. */
function fakeAudio(state: AudioContextState = "running") {
    const log: string[] = [];
    const param = () => ({ value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} });
    const node = (kind: string) => {
        const n = {
            kind,
            type: "",
            buffer: null as unknown,
            gain: param(),
            frequency: param(),
            connect: (next: unknown) => next,
            start: () => log.push(`start:${kind}`),
            stop: () => {},
        };
        return n;
    };
    const ctx = {
        state,
        currentTime: 1,
        sampleRate: 1000,
        destination: {},
        resume: vi.fn(() => Promise.resolve()),
        close: vi.fn(() => Promise.resolve()),
        createGain: () => node("gain"),
        createOscillator: () => node("osc"),
        createBiquadFilter: () => node("filter"),
        createBufferSource: () => node("noise"),
        createBuffer: vi.fn((_c: number, length: number) => {
            const data = new Float32Array(length);
            return { getChannelData: () => data };
        }),
    };
    return { ctx, log, audio: ctx as unknown as AudioContext };
}

afterEach(() => {
    vi.unstubAllGlobals();
});

describe("soundsFor", () => {
    it("maps the engine events to sounds, each kind once", () => {
        expect(
            soundsFor([
                { type: "kill", x: 0, y: 0, points: 1, headshot: true },
                { type: "hit", x: 0, y: 0, headshot: true },
                { type: "kill", x: 0, y: 0, points: 1, headshot: false },
                { type: "hit", x: 0, y: 0, headshot: false },
                { type: "decoy", x: 0, y: 0, points: -1 },
                { type: "early", x: 0, y: 0, points: -1 },
                { type: "wasted", x: 0, y: 0, points: 0 },
                { type: "escaped", x: 0, y: 0 },
                { type: "rejected", x: 0, y: 0, points: 1 },
                { type: "end" },
            ]),
        ).toEqual(["headshot", "hit", "error"]);
        expect(soundsFor([])).toEqual([]);
    });
});

describe("createSound", () => {
    it("stays silent until a gesture unlocks it", () => {
        const { audio, log } = fakeAudio();
        const make = vi.fn(() => audio);
        const sound = createSound(make);
        sound.play("shot");
        expect(make).not.toHaveBeenCalled();
        expect(log).toEqual([]);
        sound.unlock();
        sound.unlock();
        expect(make).toHaveBeenCalledTimes(1);
    });

    it("plays every kind once unlocked, the noise buffer made once", () => {
        const { audio, ctx, log } = fakeAudio();
        const sound = createSound(() => audio);
        sound.unlock();
        for (const kind of ["shot", "shot", "hit", "headshot", "error"] as const) {
            sound.play(kind);
            ctx.currentTime += 1;
        }
        expect(ctx.createBuffer).toHaveBeenCalledTimes(1);
        expect(log.filter((l) => l === "start:noise")).toHaveLength(2);
        expect(log.filter((l) => l === "start:osc")).toHaveLength(2 + 1 + 2 + 1);
        expect(ctx.resume).not.toHaveBeenCalled();
    });

    it("resumes a suspended context and waits for it to run", () => {
        const { audio, ctx, log } = fakeAudio("suspended");
        const sound = createSound(() => audio);
        sound.unlock();
        expect(ctx.resume).toHaveBeenCalledTimes(1);
        sound.play("hit");
        expect(log).toEqual([]);
    });

    it("plays a sound asked while the context starts once it runs (the first shot)", async () => {
        const { audio, ctx, log } = fakeAudio("suspended");
        ctx.resume.mockImplementation(() =>
            Promise.resolve().then(() => {
                ctx.state = "running";
            }),
        );
        const sound = createSound(() => audio);
        sound.unlock();
        sound.unlock();
        sound.play("shot");
        expect(log).toEqual([]);
        await new Promise((r) => setTimeout(r, 0));
        expect(ctx.resume).toHaveBeenCalledTimes(1);
        expect(log).toContain("start:noise");
    });

    it("plays at most MAX_VOICES sounds at once", () => {
        const { audio, ctx, log } = fakeAudio();
        const sound = createSound(() => audio);
        sound.unlock();
        for (let i = 0; i < MAX_VOICES + 3; i += 1) sound.play("hit");
        expect(log.filter((l) => l === "start:osc")).toHaveLength(MAX_VOICES);
        // Once they have ended, new sounds play again.
        ctx.currentTime += 1;
        sound.play("hit");
        expect(log.filter((l) => l === "start:osc")).toHaveLength(MAX_VOICES + 1);
    });

    it("keeps only one sound waiting for the context to start", async () => {
        const { audio, ctx, log } = fakeAudio("suspended");
        ctx.resume.mockImplementation(() =>
            Promise.resolve().then(() => {
                ctx.state = "running";
            }),
        );
        const sound = createSound(() => audio);
        sound.unlock();
        sound.play("hit");
        sound.play("hit");
        sound.play("error");
        await new Promise((r) => setTimeout(r, 0));
        expect(log.filter((l) => l === "start:osc")).toHaveLength(1);
    });

    it("drops a waiting sound when the context never runs or was closed", async () => {
        const still = fakeAudio("suspended");
        const stuck = createSound(() => still.audio);
        stuck.unlock();
        stuck.play("hit");
        await new Promise((r) => setTimeout(r, 0));
        // Settled but still suspended: nothing played, and nothing waits any more.
        stuck.play("hit");
        await new Promise((r) => setTimeout(r, 0));
        expect(still.log).toEqual([]);

        const gone = fakeAudio("suspended");
        gone.ctx.resume.mockImplementation(() =>
            Promise.resolve().then(() => {
                gone.ctx.state = "running";
            }),
        );
        const closed = createSound(() => gone.audio);
        closed.unlock();
        closed.play("hit");
        closed.close();
        await new Promise((r) => setTimeout(r, 0));
        expect(gone.log).toEqual([]);
    });

    it("swallows a refused resume", async () => {
        const { audio, ctx } = fakeAudio("suspended");
        ctx.resume.mockImplementation(() => Promise.reject(new Error("no")));
        createSound(() => audio).unlock();
        await Promise.resolve();
        expect(ctx.resume).toHaveBeenCalled();
    });

    it("gives up for good without WebAudio", () => {
        const make = vi.fn(() => null);
        const sound = createSound(make);
        sound.unlock();
        sound.unlock();
        sound.play("shot");
        sound.close();
        expect(make).toHaveBeenCalledTimes(1);
    });

    it("gives up for good when the context throws", () => {
        const make = vi.fn((): AudioContext => {
            throw new Error("blocked");
        });
        const sound = createSound(make);
        sound.unlock();
        sound.unlock();
        sound.play("shot");
        expect(make).toHaveBeenCalledTimes(1);
    });

    it("never lets a failing node break the caller", () => {
        const { audio, ctx } = fakeAudio();
        const sound = createSound(() => audio);
        sound.unlock();
        ctx.createOscillator = () => {
            throw new Error("node");
        };
        expect(() => sound.play("hit")).not.toThrow();
    });

    it("closes the context once, and plays nothing after", async () => {
        const { audio, ctx, log } = fakeAudio();
        ctx.close.mockImplementation(() => Promise.reject(new Error("closed")));
        const sound = createSound(() => audio);
        sound.unlock();
        sound.close();
        sound.close();
        await Promise.resolve();
        expect(ctx.close).toHaveBeenCalledTimes(1);
        sound.play("hit");
        expect(log).toEqual([]);
    });

    it("builds the browser context, prefixed or not", () => {
        const made: string[] = [];
        class Plain {
            constructor() {
                made.push("plain");
            }
        }
        class Prefixed {
            constructor() {
                made.push("webkit");
            }
        }
        vi.stubGlobal("AudioContext", Plain);
        vi.stubGlobal("webkitAudioContext", Prefixed);
        createSound().unlock();
        vi.stubGlobal("AudioContext", undefined);
        createSound().unlock();
        vi.stubGlobal("webkitAudioContext", undefined);
        createSound().unlock();
        expect(made).toEqual(["plain", "webkit"]);
    });
});
