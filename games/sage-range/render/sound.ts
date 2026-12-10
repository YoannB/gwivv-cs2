// Game sounds, synthesised with WebAudio (no audio file, nothing third-party): shot, hit, headshot,
// error (decoy hit, early shot). Render-only and real time, never part of a replay. The AudioContext
// is created on a user gesture only (`unlock`, called from the click that fires); without WebAudio
// every call is a no-op and the game plays silently.
import type { GameEvent } from "../core/engine";

export type SoundKind = "shot" | "hit" | "headshot" | "error";

/** The engine's events of one tick → the sounds to play (each kind once). */
export function soundsFor(events: readonly GameEvent[]): SoundKind[] {
    const kinds = new Set<SoundKind>();
    for (const e of events) {
        if (e.type === "kill" || e.type === "hit") kinds.add(e.headshot ? "headshot" : "hit");
        else if (e.type === "decoy" || e.type === "early") kinds.add("error");
    }
    return [...kinds];
}

/** Overall level: kept modest, the sounds sit under whatever the player listens to. */
const MASTER = 0.35;

export interface Sound {
    /** On a user gesture: creates (or resumes) the audio context. */
    unlock(): void;
    play(kind: SoundKind): void;
    close(): void;
}

type MakeContext = () => AudioContext | null;

const defaultMake: MakeContext = () => {
    const Ctor =
        globalThis.AudioContext ??
        (globalThis as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    return Ctor ? new Ctor() : null;
};

export function createSound(make: MakeContext = defaultMake): Sound {
    let ctx: AudioContext | null = null;
    let out: GainNode | null = null;
    let noise: AudioBuffer | null = null;
    let failed = false;
    /** The resume asked by the last unlock, until it settles: sounds asked meanwhile wait for it. */
    let resuming: Promise<void> | null = null;

    const tone = (
        type: OscillatorType,
        from: number,
        to: number,
        at: number,
        duration: number,
        level: number,
        audio: AudioContext,
        dest: AudioNode,
    ) => {
        const osc = audio.createOscillator();
        const gain = audio.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(from, at);
        osc.frequency.exponentialRampToValueAtTime(to, at + duration);
        gain.gain.setValueAtTime(level, at);
        gain.gain.exponentialRampToValueAtTime(0.0001, at + duration);
        osc.connect(gain).connect(dest);
        osc.start(at);
        osc.stop(at + duration + 0.02);
    };

    const shot = (audio: AudioContext, dest: AudioNode, at: number) => {
        // A short filtered noise crack over a low thump.
        if (!noise) {
            noise = audio.createBuffer(1, Math.round(audio.sampleRate * 0.12), audio.sampleRate);
            const data = noise.getChannelData(0);
            for (let i = 0; i < data.length; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
        }
        const src = audio.createBufferSource();
        src.buffer = noise;
        const filter = audio.createBiquadFilter();
        filter.type = "lowpass";
        filter.frequency.setValueAtTime(2400, at);
        const gain = audio.createGain();
        gain.gain.setValueAtTime(0.5, at);
        gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.11);
        src.connect(filter).connect(gain).connect(dest);
        src.start(at);
        tone("sine", 140, 50, at, 0.09, 0.4, audio, dest);
    };

    const now = (kind: SoundKind, audio: AudioContext, dest: AudioNode) => {
        try {
            const at = audio.currentTime;
            if (kind === "shot") shot(audio, dest, at);
            else if (kind === "hit") tone("triangle", 900, 600, at, 0.07, 0.35, audio, dest);
            else if (kind === "headshot") {
                tone("sine", 1400, 1300, at, 0.16, 0.3, audio, dest);
                tone("sine", 2100, 2000, at + 0.03, 0.18, 0.2, audio, dest);
            } else tone("square", 190, 110, at, 0.22, 0.12, audio, dest);
        } catch {
            // A failing node must never break the game loop.
        }
    };

    return {
        unlock() {
            if (failed) return;
            try {
                if (!ctx) {
                    ctx = make();
                    if (!ctx) {
                        failed = true;
                        return;
                    }
                    out = ctx.createGain();
                    out.gain.value = MASTER;
                    out.connect(ctx.destination);
                }
                if (ctx.state === "suspended" && !resuming) {
                    const settle = () => {
                        resuming = null;
                    };
                    resuming = ctx.resume().then(settle, settle);
                }
            } catch {
                failed = true;
                ctx = null;
            }
        },
        play(kind) {
            const audio = ctx;
            if (!audio) return;
            const dest = out as GainNode;
            if (audio.state === "running") {
                now(kind, audio, dest);
                return;
            }
            // The context is still starting (the click that unlocked it also fires the first shot):
            // play once it runs, so the first shot of a visit is heard too. Dropped if it never runs
            // or was closed meanwhile.
            void resuming?.then(() => {
                if (ctx === audio && audio.state === "running") now(kind, audio, dest);
            });
        },
        close() {
            const audio = ctx;
            ctx = null;
            out = null;
            if (audio) void audio.close().catch(() => {});
        },
    };
}
