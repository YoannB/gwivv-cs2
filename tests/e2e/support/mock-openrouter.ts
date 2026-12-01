// FAKE OpenRouter for the server-contract E2E (tests/e2e/api-run-output.spec.ts). Started by
// playwright.config.ts as a second webServer (`node tests/e2e/support/mock-openrouter.ts`, Node
// strips the types), and the app under test points at it with OPENROUTER_BASE_URL. It lets a
// spec decide the MODEL REPLY, so the route's handling of that reply (output contract, refund,
// `quota.remaining`) is tested end to end without ever reaching the real provider.
//
// Protocol: the spec's prompt is `mock:{"id":"<unique>","reply":"<model reply>"}`. The mock
// answers an OpenAI-style chat completion whose content is `reply`, and remembers `id`;
// GET /seen?id=<unique> tells the spec the call really came here (a reused dev server started
// WITHOUT OPENROUTER_BASE_URL would otherwise go to the real provider unnoticed).
// Erasable TypeScript only (no enum, no parameter property): run directly by Node 24.
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";

export const MOCK_OPENROUTER_PORT = 4010;
export const MOCK_PREFIX = "mock:";

type Part = { type?: string; text?: string };
type Message = { role?: string; content?: string | Part[] };

const seen = new Set<string>();

function lastUserText(body: unknown): string {
    const messages = (body as { messages?: Message[] } | null)?.messages ?? [];
    const user = messages.filter((m) => m.role === "user").at(-1);
    const content = user?.content ?? "";
    if (typeof content === "string") return content;
    return content.map((part) => part.text ?? "").join("");
}

function send(res: ServerResponse, status: number, payload: unknown): void {
    res.writeHead(status, { "content-type": "application/json" });
    res.end(JSON.stringify(payload));
}

async function readJson(req: IncomingMessage): Promise<unknown> {
    let raw = "";
    for await (const chunk of req) raw += String(chunk);
    try {
        return JSON.parse(raw);
    } catch {
        return null;
    }
}

function completion(content: string) {
    return {
        id: "mock-completion",
        object: "chat.completion",
        created: Math.floor(Date.now() / 1000),
        model: "mock/model",
        choices: [{ index: 0, message: { role: "assistant", content }, finish_reason: "stop" }],
        usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
    };
}

const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", `http://127.0.0.1:${MOCK_OPENROUTER_PORT}`);
    if (req.method === "GET" && url.pathname === "/health") return send(res, 200, { ok: true });
    if (req.method === "GET" && url.pathname === "/seen") {
        return send(res, 200, { seen: seen.has(url.searchParams.get("id") ?? "") });
    }
    if (req.method === "POST" && url.pathname.endsWith("/chat/completions")) {
        const prompt = lastUserText(await readJson(req)).trim();
        if (!prompt.startsWith(MOCK_PREFIX)) return send(res, 400, { error: { message: "not a mock prompt" } });
        try {
            const { id, reply } = JSON.parse(prompt.slice(MOCK_PREFIX.length)) as { id: string; reply: string };
            seen.add(id);
            return send(res, 200, completion(reply));
        } catch {
            return send(res, 400, { error: { message: "malformed mock prompt" } });
        }
    }
    return send(res, 404, { error: { message: "not found" } });
});

// Only when run as the webServer, not when a spec imports the constants above.
if (process.argv[1]?.endsWith("mock-openrouter.ts")) {
    server.listen(MOCK_OPENROUTER_PORT, "127.0.0.1", () => {
        console.log(`[mock-openrouter] listening on ${MOCK_OPENROUTER_PORT}`);
    });
}
