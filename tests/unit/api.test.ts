// lib/api.ts (postJson): the browser side of every AI call. fetch is stubbed; each `it` locks one
// branch of the credit contract: a thrown ApiError carries the server's `quota.remaining`, so the
// hook can align the counter on errors too, and every failure becomes a known error code.
import { ApiError, postJson } from "@/lib/api";
import { afterEach, describe, expect, it, vi } from "vitest";

function reply(status: number, body: unknown) {
    return {
        ok: status >= 200 && status < 300,
        status,
        json: () => (body instanceof Error ? Promise.reject(body) : Promise.resolve(body)),
    };
}

function stubFetch(impl: (url: string, init: RequestInit) => unknown) {
    const fetchMock = vi.fn(impl);
    vi.stubGlobal("fetch", fetchMock);
    return fetchMock;
}

// A fetch that never settles by itself: it rejects with the signal's reason when aborted.
function hangingFetch() {
    return stubFetch(
        (_url, init) =>
            new Promise((_resolve, reject) => {
                init.signal?.addEventListener("abort", () => reject(init.signal?.reason));
            }),
    );
}

async function caught(p: Promise<unknown>): Promise<ApiError> {
    try {
        await p;
    } catch (e) {
        expect(e).toBeInstanceOf(ApiError);
        return e as ApiError;
    }
    throw new Error("expected a rejection");
}

afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
});

describe("ApiError", () => {
    it("defaults its message to the code", () => {
        const e = new ApiError("busy", 429);
        expect(e).toMatchObject({ name: "ApiError", code: "busy", status: 429, message: "busy", remaining: undefined });
    });
    it("keeps an explicit message and the remaining credits", () => {
        expect(new ApiError("rate", 429, "quota", 0)).toMatchObject({ message: "quota", remaining: 0 });
    });
});

describe("postJson — success", () => {
    it("POSTs the JSON body and returns the parsed reply", async () => {
        const fetchMock = stubFetch(() => Promise.resolve(reply(200, { text: "hi", quota: { remaining: 2 } })));
        await expect(postJson("/api/run", { prompt: "p" })).resolves.toEqual({ text: "hi", quota: { remaining: 2 } });
        const [url, init] = fetchMock.mock.calls[0];
        expect(url).toBe("/api/run");
        expect(init).toMatchObject({
            method: "POST",
            headers: { "content-type": "application/json" },
            body: '{"prompt":"p"}',
        });
    });
    it("returns {} when a 200 reply is not JSON", async () => {
        stubFetch(() => Promise.resolve(reply(200, new SyntaxError("bad json"))));
        await expect(postJson("/x", {})).resolves.toEqual({});
    });
});

describe("postJson — HTTP errors", () => {
    it("throws the server's code, status, message and quota.remaining", async () => {
        stubFetch(() =>
            Promise.resolve(reply(429, { error: { code: "rate", message: "quota" }, quota: { remaining: 0 } })),
        );
        const e = await caught(postJson("/x", {}));
        expect(e).toMatchObject({ code: "rate", status: 429, message: "quota", remaining: 0 });
    });
    it("leaves remaining undefined when the server sent no quota field", async () => {
        stubFetch(() => Promise.resolve(reply(502, { error: { code: "provider", message: "provider" } })));
        expect((await caught(postJson("/x", {}))).remaining).toBeUndefined();
    });
    it("falls back to `generic` when the error has no code", async () => {
        stubFetch(() => Promise.resolve(reply(500, { error: {} })));
        expect(await caught(postJson("/x", {}))).toMatchObject({ code: "generic", status: 500, message: "generic" });
    });
    it("falls back to `generic` when the error body is not JSON", async () => {
        stubFetch(() => Promise.resolve(reply(503, new SyntaxError("html page"))));
        expect(await caught(postJson("/x", {}))).toMatchObject({ code: "generic", status: 503 });
    });
});

describe("postJson — network failures", () => {
    it("maps a TimeoutError to `timeout` 504", async () => {
        stubFetch(() => Promise.reject(new DOMException("t", "TimeoutError")));
        expect(await caught(postJson("/x", {}))).toMatchObject({ code: "timeout", status: 504 });
    });
    it("maps an AbortError to `timeout` 504", async () => {
        stubFetch(() => Promise.reject(new DOMException("a", "AbortError")));
        expect(await caught(postJson("/x", {}))).toMatchObject({ code: "timeout", status: 504 });
    });
    it("maps any other error to `generic` 500 with its message", async () => {
        stubFetch(() => Promise.reject(new TypeError("Failed to fetch")));
        expect(await caught(postJson("/x", {}))).toMatchObject({
            code: "generic",
            status: 500,
            message: "Failed to fetch",
        });
    });
    it("maps a non-Error rejection to `generic` 500", async () => {
        stubFetch(() => Promise.reject(undefined));
        expect(await caught(postJson("/x", {}))).toMatchObject({ code: "generic", status: 500, message: "generic" });
    });
});

describe("postJson — aborts", () => {
    it("gives up after 30 s with `timeout` (the server answers within 25 s)", async () => {
        vi.useFakeTimers();
        hangingFetch();
        const pending = caught(postJson("/x", {}));
        await vi.advanceTimersByTimeAsync(29_999);
        await vi.advanceTimersByTimeAsync(1);
        expect(await pending).toMatchObject({ code: "timeout", status: 504 });
    });
    it("follows an external abort signal, then detaches from it", async () => {
        hangingFetch();
        const external = new AbortController();
        const remove = vi.spyOn(external.signal, "removeEventListener");
        const pending = caught(postJson("/x", {}, external.signal));
        external.abort(new DOMException("left", "AbortError"));
        expect(await pending).toMatchObject({ code: "timeout", status: 504 });
        expect(remove).toHaveBeenCalledWith("abort", expect.any(Function));
    });
});
