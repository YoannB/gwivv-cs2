import "server-only";
// Storage of the SAGE RANGE global top scores (IO adapter; the ranking rules live in the game,
// games/sage-range/core/leaderboard.ts). Prod: Netlify Blobs, strong consistency, conditional
// writes (ETag) so two players finishing at once never erase each other. Dev/test: process memory.
// Stored: the public boards (Steam persona name, avatar and profile URL with its SteamID64, score, a
// few stats, the day) and the Steam profiles resolved for them (one key per pasted profile, so a
// repeat submission does not depend on Steam answering), kept only while their player holds a board
// line (pruneCachedProfiles). Never the IP.
import {
    BOARDS_KEY,
    emptyBoards,
    insertEntry,
    parseBoards,
    type BoardEntry,
    type Boards,
    type Difficulty,
} from "@/games/sage-range/server";
import {
    PROFILE_CACHE_PREFIX,
    boardSteamIds,
    id64FromCacheKey,
    isStaleProfile,
    parseCachedProfile,
    type CachedProfile,
} from "./steam-profile";
import { getStore } from "@netlify/blobs";
import { bufferResponse, createMemoryStore, withDeadline, type ListableCasStore } from "./ai/quota-core";

const IS_PROD = process.env.NODE_ENV === "production";
const STORE_NAME = "sage-range";
const MAX_ATTEMPTS = 6;
const DEADLINE_MS = 4_000;

const devGlobal = globalThis as { __sageRangeMemory?: ListableCasStore };

// Same reasons as lib/ai/quota.ts: the ORIGINAL fetch (Next's patched fetch tees bodies and can
// hang Blobs on a 404), fully buffered, never cached.
const originalFetch: typeof fetch =
    (globalThis.fetch as typeof fetch & { _nextOriginalFetch?: typeof fetch })._nextOriginalFetch ?? globalThis.fetch;
const blobsFetch: typeof fetch = async (input, init) =>
    bufferResponse(await originalFetch(input, { ...init, cache: "no-store" }));

function store(): ListableCasStore {
    if (!IS_PROD) return (devGlobal.__sageRangeMemory ??= createMemoryStore());
    const blobs = getStore({ name: STORE_NAME, consistency: "strong", fetch: blobsFetch });
    return {
        async read(key) {
            const entry = await blobs.getWithMetadata(key, { type: "json" });
            if (!entry) return null;
            if (!entry.etag) throw new Error("sage-range: missing ETag");
            return { data: entry.data, etag: entry.etag };
        },
        async write(key, value, etag) {
            const result = await blobs.setJSON(key, value, etag === null ? { onlyIfNew: true } : { onlyIfMatch: etag });
            return result.modified;
        },
        async list(prefix) {
            const { blobs: found } = await blobs.list({ prefix });
            return found.map((b) => b.key);
        },
        async delete(key) {
            await blobs.delete(key);
        },
    };
}

/** Current boards; throws when the store is unavailable (the route answers 503). */
export async function readBoards(): Promise<Boards> {
    const entry = await withDeadline(store().read(BOARDS_KEY), DEADLINE_MS);
    return entry ? parseBoards(entry.data) : emptyBoards();
}

/** Inserts a verified entry (compare-and-swap, retried on a concurrent write). */
export async function addEntry(
    difficulty: Difficulty,
    entry: BoardEntry,
): Promise<{ boards: Boards; rank: number | null; duplicate: boolean }> {
    const s = store();
    const work = async () => {
        for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
            const current = await s.read(BOARDS_KEY);
            const result = insertEntry(current ? parseBoards(current.data) : emptyBoards(), difficulty, entry);
            if (!result.changed) return result;
            if (await s.write(BOARDS_KEY, result.boards, current?.etag ?? null)) return result;
            await new Promise((resolve) => setTimeout(resolve, 40 * (attempt + 1) + Math.random() * 40));
        }
        throw new Error("sage-range: board contention");
    };
    const { boards, rank, duplicate } = await withDeadline(work(), DEADLINE_MS);
    return { boards, rank, duplicate };
}

/** A Steam profile resolved earlier (key: lib/steam-profile.ts profileCacheKey), or null. Throws when the store fails. */
export async function readCachedProfile(key: string): Promise<CachedProfile | null> {
    const entry = await withDeadline(store().read(key), DEADLINE_MS);
    return entry ? parseCachedProfile(entry.data) : null;
}

/** Keeps a resolved profile (last write wins: a lost race only keeps a slightly older copy). */
export async function saveCachedProfile(key: string, cached: CachedProfile): Promise<void> {
    const s = store();
    const work = async () => {
        const current = await s.read(key);
        await s.write(key, cached, current?.etag ?? null);
    };
    await withDeadline(work(), DEADLINE_MS);
}

/**
 * Deletes the cached Steam profiles whose player holds no line on `boards` (evicted, or never ranked).
 * Run after a submission; the caller treats a failure as best effort.
 */
export async function pruneCachedProfiles(boards: Boards): Promise<void> {
    const s = store();
    const onBoards = boardSteamIds(Object.values(boards).flatMap((list) => list.map((e) => e.url)));
    const work = async () => {
        for (const key of await s.list(PROFILE_CACHE_PREFIX)) {
            const id64 = id64FromCacheKey(key) ?? parseCachedProfile((await s.read(key))?.data)?.profile.id64 ?? null;
            if (isStaleProfile(id64, onBoards)) await s.delete(key);
        }
    };
    await withDeadline(work(), DEADLINE_MS);
}
