import "server-only";
import { parsePageSizeOverride } from "./articles/pagination";
export const SERVER_ENV = {
    openrouterApiKey: process.env.OPENROUTER_API_KEY ?? "",
    openrouterModel: process.env.OPENROUTER_MODEL ?? "openrouter/free",
    /** Leetify public API key (player statistics strip); empty = the strip shows "unavailable". */
    leetifyApiKey: process.env.LEETIFY_API_KEY ?? "",
    /**
     * Steam Web API key (Sage Range leaderboard: resolves a pasted profile link to its persona name and
     * avatar). Empty = the public XML profile view, which Steam rate-limits from shared cloud IPs.
     */
    steamApiKey: process.env.STEAM_API_KEY ?? "",
    // Tests only (the E2E fake OpenRouter, tests/e2e/support/mock-openrouter.ts). Empty = the
    // official API. Never set it in a deployment: every prompt would go to that host.
    openrouterBaseUrl: process.env.OPENROUTER_BASE_URL ?? "",
    // Tests only (playwright.config.ts sets 1: the demo has 2 articles, i.e. 2 listing pages).
    // Replaces the page size of every collection. Never set it in a deployment. Invalid => throws.
    collectionPageSize: parsePageSizeOverride(process.env.COLLECTION_PAGE_SIZE),
} as const;
