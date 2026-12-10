// @vitest-environment node
// Sage Range store on the dev/test memory adapter: the cached Steam profiles live only as long as
// their player's board line.
import type { BoardEntry, Boards } from "@/games/sage-range/server";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { pruneCachedProfiles, readCachedProfile, saveCachedProfile } = await import("@/lib/range-scores");

const ON = "76561197960287930";
const OFF = "76561198000000001";
const profile = (id64: string) => ({
    id64,
    name: "Ace",
    avatar: null,
    url: `https://steamcommunity.com/profiles/${id64}`,
});
const entry = (id64: string): BoardEntry => ({
    ...profile(id64),
    score: 100,
    accuracy: 1,
    headshotRate: 1,
    timeToDamageMs: null,
    day: "2026-12-10",
    run: "0000abcd",
});
const memory = globalThis as { __sageRangeMemory?: unknown };

afterEach(() => {
    memory.__sageRangeMemory = undefined;
});

describe("cached Steam profiles", () => {
    it("round-trips and overwrites an entry", async () => {
        expect(await readCachedProfile("steam-vanity-ace")).toBeNull();
        await saveCachedProfile("steam-vanity-ace", { profile: profile(ON), at: 1 });
        await saveCachedProfile("steam-vanity-ace", { profile: profile(ON), at: 2 });
        expect(await readCachedProfile("steam-vanity-ace")).toEqual({ profile: profile(ON), at: 2 });
    });

    it("keeps only the profiles of players on a board, whatever the key kind", async () => {
        await saveCachedProfile(`steam-id64-${ON}`, { profile: profile(ON), at: 1 });
        await saveCachedProfile("steam-vanity-ace", { profile: profile(ON), at: 1 });
        await saveCachedProfile(`steam-id64-${OFF}`, { profile: profile(OFF), at: 1 });
        await saveCachedProfile("steam-vanity-gone", { profile: profile(OFF), at: 1 });
        // An entry that no longer parses is dropped too.
        await saveCachedProfile("steam-vanity-broken", { at: 1 } as never);
        const boards: Boards = { recruit: [entry(ON)], regular: [], elite: [] };

        await pruneCachedProfiles(boards);

        expect(await readCachedProfile(`steam-id64-${ON}`)).not.toBeNull();
        expect(await readCachedProfile("steam-vanity-ace")).not.toBeNull();
        expect(await readCachedProfile(`steam-id64-${OFF}`)).toBeNull();
        expect(await readCachedProfile("steam-vanity-gone")).toBeNull();
        expect(await readCachedProfile("steam-vanity-broken")).toBeNull();
    });

    it("empties the cache once the boards are empty (a new season)", async () => {
        await saveCachedProfile(`steam-id64-${ON}`, { profile: profile(ON), at: 1 });
        await pruneCachedProfiles({ recruit: [], regular: [], elite: [] });
        expect(await readCachedProfile(`steam-id64-${ON}`)).toBeNull();
    });
});
