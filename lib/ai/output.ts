// PURE output contract of an agent (docs/ai-capabilities.md → Output contract) and request
// budget. No fs, no network, no `server-only`: importable and 100%-unit-tested.
//
// Why on the server: the quota counts a call when the reply is USABLE. If only the browser
// judged the reply (onSuccess returning false), the server would keep the credit of a reply the
// app threw away, and the two counters would drift apart (1/3 shown, 3/3 enforced). An agent that
// declares `output: json` gets its reply extracted and checked HERE; a reply that breaks the
// contract becomes AiError("unusable") in `run`, so the route refunds the credit.

export type OutputKind = "text" | "json";

export interface OutputContract {
    /** "text" (default): any non-empty reply is usable. "json": one JSON object is required. */
    kind: OutputKind;
    /** With "json": fields that MUST be non-empty strings. */
    fields: string[];
}

export const TEXT_OUTPUT: OutputContract = { kind: "text", fields: [] };

/** Front matter `output` / `outputFields` → contract. Fail-fast on an authoring error. */
export function parseOutputContract(rawKind: string | undefined, rawFields: string | undefined): OutputContract {
    const kind = rawKind ?? "text";
    if (kind !== "text" && kind !== "json") {
        throw new Error(`Invalid agent: field "output" must be "text" or "json" (${JSON.stringify(rawKind)}).`);
    }
    if (rawFields === undefined) return { kind, fields: [] };
    const fields = rawFields
        .split(",")
        .map((field) => field.trim())
        .filter(Boolean);
    if (fields.length === 0) throw new Error('Invalid agent: field "outputFields" is empty.');
    if (kind !== "json") throw new Error('Invalid agent: field "outputFields" requires "output: json".');
    return { kind, fields };
}

function asObject(raw: string): Record<string, unknown> | null {
    try {
        const value: unknown = JSON.parse(raw);
        return value !== null && typeof value === "object" && !Array.isArray(value)
            ? (value as Record<string, unknown>)
            : null;
    } catch {
        return null;
    }
}

// Index of the `}` closing the `{` at `start`, ignoring braces inside JSON strings; -1 if none.
function closingBrace(text: string, start: number): number {
    let depth = 0;
    let inString = false;
    let escaped = false;
    for (let i = start; i < text.length; i += 1) {
        const c = text[i];
        if (inString) {
            if (escaped) escaped = false;
            else if (c === "\\") escaped = true;
            else if (c === '"') inString = false;
        } else if (c === '"') inString = true;
        else if (c === "{") depth += 1;
        else if (c === "}") {
            depth -= 1;
            if (depth === 0) return i;
        }
    }
    return -1;
}

const FENCE = /```[\w-]*[^\S\n]*\n?([\s\S]*?)```/g;

/**
 * Tolerant extraction of ONE JSON object from a model reply: the whole text, else a fenced
 * block (```json … ``` or ``` … ```), else the first balanced `{…}` that parses. Free models
 * often wrap JSON in a fence or a sentence. Arrays and scalars are not objects: null.
 */
export function extractJsonObject(text: string): Record<string, unknown> | null {
    const trimmed = text.trim();
    const whole = asObject(trimmed);
    if (whole) return whole;
    for (const match of trimmed.matchAll(FENCE)) {
        const fenced = asObject(match[1].trim());
        if (fenced) return fenced;
    }
    for (let start = trimmed.indexOf("{"); start !== -1; start = trimmed.indexOf("{", start + 1)) {
        const end = closingBrace(trimmed, start);
        if (end === -1) continue;
        const inner = asObject(trimmed.slice(start, end + 1));
        if (inner) return inner;
    }
    return null;
}

export type OutputCheck = { ok: true; text: string } | { ok: false; reason: string };

/**
 * Applies the contract to the (already trimmed) reply. An EMPTY reply passes through unchanged
 * whatever the contract: it keeps its own path (refund + `empty` toast). A usable JSON reply
 * is returned as CANONICAL JSON (`JSON.stringify`), so the client's `JSON.parse` cannot fail.
 */
export function checkOutput(contract: OutputContract, text: string): OutputCheck {
    if (contract.kind === "text" || !text.trim()) return { ok: true, text };
    const value = extractJsonObject(text);
    if (!value) return { ok: false, reason: "no JSON object" };
    for (const field of contract.fields) {
        const v = value[field];
        if (typeof v !== "string" || !v.trim()) return { ok: false, reason: `field "${field}" missing or empty` };
    }
    return { ok: true, text: JSON.stringify(value) };
}

// REQUEST BUDGET. On Netlify the browser leaving does NOT abort the handler (`request.signal`
// never fires there, see docs/ai-capabilities.md), so a success sent after the browser gave up
// (30 s, lib/api.ts) keeps a credit the browser never counted. The handler therefore answers
// within REQUEST_BUDGET_MS of its own start, leaving the rest for cold start and network.
export const REQUEST_BUDGET_MS = 25_000;
/** Below this, calling the model is pointless: answer `timeout` (credit refunded). */
export const MIN_MODEL_MS = 1_000;

/** Model timeout: the agent's, capped by what is left of the budget; null = no time left. */
export function modelTimeoutMs(timeoutMs: number, deadlineAt: number | undefined, now: number): number | null {
    if (deadlineAt === undefined) return timeoutMs;
    const left = deadlineAt - now;
    if (left < MIN_MODEL_MS) return null;
    return Math.min(timeoutMs, left);
}
