import { LOCAL_DEPLOY_ID } from "@/lib/deploy-id";
import { readUpdateTarget, writeUpdateTarget } from "@/lib/storage";
import {
    CHECK_INTERVAL_MS,
    createUpdateChecker,
    fetchDeployInfo,
    findUpdate,
    moduleVersions,
    noticeView,
    parseDeployInfo,
    reloadForUpdate,
    type AvailableUpdate,
} from "@/lib/update-check";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const RUNNING = { deployId: "a", modules: { game: "1.2", quiz: "2" } };
const answer = (body: unknown, ok = true) => ({ ok, json: async () => body }) as Response;
const update = (patch: Partial<AvailableUpdate> = {}): AvailableUpdate => ({
    deployId: "b",
    module: null,
    retried: false,
    ...patch,
});

beforeEach(() => window.sessionStorage.clear());
afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

describe("moduleVersions", () => {
    it("maps each module id to its version", () => {
        expect(moduleVersions([{ id: "game", version: "1.3", notesHref: null }])).toEqual({ game: "1.3" });
        expect(moduleVersions([])).toEqual({});
    });
});

describe("parseDeployInfo", () => {
    it("keeps the id and the string versions", () => {
        expect(parseDeployInfo({ deployId: "b", modules: { game: "1.3", odd: 4 } })).toEqual({
            deployId: "b",
            modules: { game: "1.3" },
        });
    });
    it("accepts an answer without modules (v0.30.0)", () => {
        expect(parseDeployInfo({ deployId: "b" })).toEqual({ deployId: "b", modules: {} });
    });
    it.each([[null], ["b"], [{}], [{ deployId: 1 }], [{ deployId: "" }], [{ deployId: LOCAL_DEPLOY_ID }]])(
        "rejects %j",
        (data) => expect(parseDeployInfo(data)).toBeNull(),
    );
});

describe("findUpdate", () => {
    it("same deploy => none", () => {
        expect(findUpdate(RUNNING, { deployId: "a", modules: { game: "9" } }, null)).toBeNull();
    });
    it("other deploy, same modules => generic", () => {
        expect(findUpdate(RUNNING, { deployId: "b", modules: RUNNING.modules }, null)).toEqual(update());
    });
    it("names the first known module that changed, a rollback included", () => {
        const latest = { deployId: "b", modules: { quiz: "3", game: "1.1" } };
        expect(findUpdate(RUNNING, latest, null)?.module).toEqual({ id: "game", version: "1.1" });
    });
    it("ignores a removed module and one this tab does not know", () => {
        expect(findUpdate(RUNNING, { deployId: "b", modules: { quiz: "2", chess: "1" } }, null)?.module).toBeNull();
    });
    it("flags a deploy this tab already reloaded for", () => {
        const latest = { deployId: "b", modules: {} };
        expect(findUpdate(RUNNING, latest, "b")?.retried).toBe(true);
        expect(findUpdate(RUNNING, latest, "c")?.retried).toBe(false);
    });
});

describe("fetchDeployInfo", () => {
    it("reads /version.json past the browser cache", async () => {
        const fetchMock = vi.fn(async () => answer({ deployId: "b" }));
        vi.stubGlobal("fetch", fetchMock);
        expect(await fetchDeployInfo()).toEqual({ deployId: "b", modules: {} });
        expect(fetchMock).toHaveBeenCalledWith("/version.json", expect.objectContaining({ cache: "no-store" }));
    });
    it("is null on an HTTP error or a network failure", async () => {
        vi.stubGlobal("fetch", async () => answer({ deployId: "b" }, false));
        expect(await fetchDeployInfo()).toBeNull();
        vi.stubGlobal("fetch", async () => Promise.reject(new TypeError("offline")));
        expect(await fetchDeployInfo()).toBeNull();
    });
});

describe("createUpdateChecker", () => {
    it("shares a request in flight, then asks again", async () => {
        const fetchMock = vi.fn(async () => answer({ deployId: "b" }));
        vi.stubGlobal("fetch", fetchMock);
        const { check } = createUpdateChecker(RUNNING);
        const [first, second] = await Promise.all([check(), check()]);
        expect(first).toEqual(update());
        expect(second).toBe(first);
        expect(fetchMock).toHaveBeenCalledTimes(1);
        await check();
        expect(fetchMock).toHaveBeenCalledTimes(2);
    });
    it("interactions check at most once per 5 minutes, any check counting", async () => {
        vi.useFakeTimers();
        const fetchMock = vi.fn(async () => answer({ deployId: "a" }));
        vi.stubGlobal("fetch", fetchMock);
        const { check, checkIfDue } = createUpdateChecker(RUNNING);
        expect(await checkIfDue()).toBeNull();
        vi.advanceTimersByTime(CHECK_INTERVAL_MS - 1);
        expect(await checkIfDue()).toBeUndefined();
        expect(fetchMock).toHaveBeenCalledTimes(1);
        vi.advanceTimersByTime(1);
        await checkIfDue();
        expect(fetchMock).toHaveBeenCalledTimes(2);
        await check();
        vi.advanceTimersByTime(CHECK_INTERVAL_MS - 1);
        await checkIfDue();
        expect(fetchMock).toHaveBeenCalledTimes(3);
    });
    it("a failure is unknown, not up to date", async () => {
        vi.stubGlobal("fetch", async () => Promise.reject(new TypeError("offline")));
        expect(await createUpdateChecker(RUNNING).check()).toBeUndefined();
    });
    it("never asks outside a real deploy", async () => {
        const fetchMock = vi.fn();
        vi.stubGlobal("fetch", fetchMock);
        const { check, checkIfDue } = createUpdateChecker({ deployId: LOCAL_DEPLOY_ID, modules: {} });
        expect(await check()).toBeUndefined();
        expect(await checkIfDue()).toBeUndefined();
        expect(fetchMock).not.toHaveBeenCalled();
    });
});

describe("noticeView", () => {
    const calm = { update: update(), holds: 0, dirtyInputs: 0, aiPending: false };
    it.each([
        ["off", {}, "none"],
        ["banner", { update: null }, "none"],
        ["banner", {}, "bar"],
        ["banner", { holds: 1 }, "none"],
        ["banner", { dirtyInputs: 1 }, "bar"],
        ["blocking", {}, "dialog"],
        ["blocking", { holds: 1 }, "none"],
        ["blocking", { dirtyInputs: 1 }, "bar"],
        ["blocking", { aiPending: true }, "bar"],
        ["blocking", { update: update({ retried: true }) }, "bar"],
    ] as const)("%s %j => %s", (mode, patch, view) => {
        expect(noticeView(mode, { ...calm, ...patch })).toBe(view);
    });
});

describe("reloadForUpdate", () => {
    it("remembers its target, then reloads", () => {
        const reload = vi.fn();
        vi.stubGlobal("location", { reload });
        reloadForUpdate("b");
        expect(readUpdateTarget()).toBe("b");
        expect(reload).toHaveBeenCalledOnce();
    });
    it("works without sessionStorage", () => {
        vi.stubGlobal("sessionStorage", undefined);
        expect(() => writeUpdateTarget("b")).not.toThrow();
        expect(readUpdateTarget()).toBeNull();
    });
});
