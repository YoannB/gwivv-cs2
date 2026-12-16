// @vitest-environment node
// lib/env-server.ts reads process.env once, at import: each case sets the variables, then imports a
// fresh copy, so the result never depends on the environment the suite runs in (CI sets some).
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const KEYS = [
    "OPENROUTER_API_KEY",
    "OPENROUTER_MODEL",
    "OPENROUTER_BASE_URL",
    "COLLECTION_PAGE_SIZE",
    "LEETIFY_API_KEY",
    "STEAM_API_KEY",
] as const;

async function load(env: Partial<Record<(typeof KEYS)[number], string>>) {
    for (const key of KEYS) vi.stubEnv(key, env[key]);
    vi.resetModules();
    return (await import("@/lib/env-server")).SERVER_ENV;
}

afterEach(() => {
    vi.unstubAllEnvs();
});

describe("SERVER_ENV", () => {
    it("falls back to the defaults when nothing is set", async () => {
        expect(await load({})).toEqual({
            openrouterApiKey: "",
            openrouterModel: "openrouter/free",
            leetifyApiKey: "",
            steamApiKey: "",
            openrouterBaseUrl: "",
            collectionPageSize: undefined,
        });
    });

    it("reads every variable when set", async () => {
        expect(
            await load({
                OPENROUTER_API_KEY: "key",
                OPENROUTER_MODEL: "vendor/model",
                OPENROUTER_BASE_URL: "http://127.0.0.1:4010/api/v1",
                COLLECTION_PAGE_SIZE: "2",
                LEETIFY_API_KEY: "leetify",
                STEAM_API_KEY: "steam",
            }),
        ).toEqual({
            openrouterApiKey: "key",
            openrouterModel: "vendor/model",
            leetifyApiKey: "leetify",
            steamApiKey: "steam",
            openrouterBaseUrl: "http://127.0.0.1:4010/api/v1",
            collectionPageSize: 2,
        });
    });
});
