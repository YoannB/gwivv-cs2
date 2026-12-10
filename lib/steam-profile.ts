// Steam profile links for the Sage Range leaderboard (pure). A player pastes the link of their
// profile; the server resolves it to the persona name and avatar, through the Steam Web API when a
// key is set (STEAM_API_KEY), else the public XML view (rate-limited from cloud IPs). The link is not
// proof of ownership: this is a demo board, entries are moderated by hand (docs/sage-range.md).

const STEAM_ID64 = /^7656119\d{10}$/;
const PROFILE_URL = "https://steamcommunity.com/profiles/";
const VANITY = /^[A-Za-z0-9_-]{2,32}$/;
const HOSTS = new Set(["steamcommunity.com", "www.steamcommunity.com"]);

export type ProfileRef = { kind: "id64"; id: string } | { kind: "vanity"; id: string };

export interface SteamProfile {
    readonly id64: string;
    /** Persona name, raw (the game cleans and filters it). */
    readonly name: string;
    /** Medium avatar on Steam's CDN, or null. */
    readonly avatar: string | null;
    /** Canonical profile URL. */
    readonly url: string;
}

/** Reads a pasted profile link (or a bare SteamID64). null when it is not a Steam profile. */
export function parseProfileInput(input: string): ProfileRef | null {
    const value = input.trim();
    if (STEAM_ID64.test(value)) return { kind: "id64", id: value };
    let url: URL;
    try {
        url = new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`);
    } catch {
        return null;
    }
    if (!HOSTS.has(url.hostname.toLowerCase())) return null;
    const [section, id, ...rest] = url.pathname.split("/").filter(Boolean);
    if (rest.length > 0 || id === undefined) return null;
    if (section === "profiles" && STEAM_ID64.test(id)) return { kind: "id64", id };
    if (section === "id" && VANITY.test(id)) return { kind: "vanity", id };
    return null;
}

/** Public XML view of a profile. */
export function profileXmlUrl(ref: ProfileRef): string {
    return `https://steamcommunity.com/${ref.kind === "id64" ? "profiles" : "id"}/${ref.id}/?xml=1`;
}

const cdata = (xml: string, tag: string): string | null => {
    const match = new RegExp(`<${tag}><!\\[CDATA\\[([\\s\\S]*?)\\]\\]></${tag}>`).exec(xml);
    return match ? match[1] : null;
};
const AVATAR = /^https:\/\/avatars\.(?:[a-z]+\.)?steamstatic\.com\/[0-9a-f]+_medium\.jpg$/;

/** Parses the XML view; null for an error page, an unknown profile or a malformed answer. */
export function parseProfileXml(xml: string): SteamProfile | null {
    if (xml.includes("<error>")) return null;
    const id64 = /<steamID64>(\d+)<\/steamID64>/.exec(xml)?.[1];
    if (!id64 || !STEAM_ID64.test(id64)) return null;
    const name = cdata(xml, "steamID");
    if (name === null) return null;
    const avatar = cdata(xml, "avatarMedium");
    return {
        id64,
        name,
        avatar: avatar !== null && AVATAR.test(avatar) ? avatar : null,
        url: `https://steamcommunity.com/profiles/${id64}`,
    };
}

// --- Steam Web API (api.steampowered.com, needs a key; reliable from cloud servers) ---

const API = "https://api.steampowered.com/ISteamUser";

/** ResolveVanityURL: `/id/<vanity>` → SteamID64. The key travels in the query: never log this URL. */
export function vanityApiUrl(key: string, vanity: string): string {
    return `${API}/ResolveVanityURL/v1/?key=${encodeURIComponent(key)}&vanityurl=${encodeURIComponent(vanity)}`;
}

/** GetPlayerSummaries for one SteamID64. The key travels in the query: never log this URL. */
export function summaryApiUrl(key: string, id64: string): string {
    return `${API}/GetPlayerSummaries/v2/?key=${encodeURIComponent(key)}&steamids=${id64}`;
}

const record = (v: unknown): Record<string, unknown> | null =>
    typeof v === "object" && v !== null ? (v as Record<string, unknown>) : null;

/** SteamID64 from a ResolveVanityURL answer; null when the vanity name is unknown. */
export function parseVanityAnswer(json: unknown): string | null {
    const response = record(record(json)?.response);
    if (response?.success !== 1 || typeof response.steamid !== "string") return null;
    return STEAM_ID64.test(response.steamid) ? response.steamid : null;
}

/** The profile from a GetPlayerSummaries answer; null when the player is not in it. */
export function parseSummaryAnswer(json: unknown, id64: string): SteamProfile | null {
    const players = record(record(json)?.response)?.players;
    if (!Array.isArray(players)) return null;
    const player = players.map(record).find((p) => p?.steamid === id64);
    if (!player || typeof player.personaname !== "string") return null;
    const avatar = player.avatarmedium;
    return {
        id64,
        name: player.personaname,
        avatar: typeof avatar === "string" && AVATAR.test(avatar) ? avatar : null,
        url: `https://steamcommunity.com/profiles/${id64}`,
    };
}

// --- Resolved profiles kept in the leaderboard store (so a repeat submission does not depend on Steam) ---

/** A cached profile is used without asking Steam for this long; older, only when Steam does not answer. */
export const PROFILE_FRESH_MS = 24 * 60 * 60 * 1000;

export interface CachedProfile {
    readonly profile: SteamProfile;
    /** When Steam last confirmed it, ms since the epoch. */
    readonly at: number;
}

/** Prefix of every cached profile key in the store. */
export const PROFILE_CACHE_PREFIX = "steam-";

/** Store key of a pasted profile (vanity names are case-insensitive on Steam). */
export function profileCacheKey(ref: ProfileRef): string {
    return `${PROFILE_CACHE_PREFIX}${ref.kind}-${ref.id.toLowerCase()}`;
}

/** SteamID64 that a cache key names by itself (`/profiles/` links); null for a vanity key (read the entry). */
export function id64FromCacheKey(key: string): string | null {
    const id = key.startsWith(`${PROFILE_CACHE_PREFIX}id64-`) ? key.slice(PROFILE_CACHE_PREFIX.length + 5) : "";
    return STEAM_ID64.test(id) ? id : null;
}

/** SteamID64s of the players on the boards, from their canonical profile URLs. */
export function boardSteamIds(urls: Iterable<string | null>): Set<string> {
    const ids = new Set<string>();
    for (const url of urls) {
        const id = url?.startsWith(PROFILE_URL) ? url.slice(PROFILE_URL.length) : "";
        if (STEAM_ID64.test(id)) ids.add(id);
    }
    return ids;
}

/**
 * Whether a cached profile must go: the cache only outlives a submission while its player holds a board
 * line. `id64` null (unreadable entry) is pruned too.
 */
export function isStaleProfile(id64: string | null, onBoards: ReadonlySet<string>): boolean {
    return id64 === null || !onBoards.has(id64);
}

/** Reads a stored entry defensively: anything unexpected is a cache miss. */
export function parseCachedProfile(raw: unknown): CachedProfile | null {
    const entry = record(raw);
    const p = record(entry?.profile);
    if (!entry || !p || typeof entry.at !== "number" || !Number.isFinite(entry.at)) return null;
    if (typeof p.id64 !== "string" || !STEAM_ID64.test(p.id64) || typeof p.name !== "string") return null;
    if (p.avatar !== null && (typeof p.avatar !== "string" || !AVATAR.test(p.avatar))) return null;
    if (p.url !== `https://steamcommunity.com/profiles/${p.id64}`) return null;
    return { profile: { id64: p.id64, name: p.name, avatar: p.avatar, url: p.url }, at: entry.at };
}

/** True while a cached profile can be used without asking Steam again. */
export function isFresh(cached: CachedProfile, now: number): boolean {
    return now - cached.at < PROFILE_FRESH_MS;
}
