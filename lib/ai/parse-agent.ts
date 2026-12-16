import { readFrontMatter, scalarField } from "../frontmatter";
import { parseOutputContract, type OutputContract } from "./output";

export interface AgentDef {
    id: string;
    name: string;
    /** OpenRouter model id; undefined = the site default (`OPENROUTER_MODEL`, applied by run()). */
    model?: string;
    temperature: number;
    maxTokens: number;
    timeoutMs: number;
    /** Server bound on the user prompt length (characters, after trim). See composeRun. */
    maxPromptChars: number;
    /** Output contract checked on the server (front matter `output` / `outputFields`). */
    output: OutputContract;
    systemPrompt: string;
}

// Server-side bound on the user prompt when the agent does not set `maxPromptChars`. The client
// bound (`Textarea maxLength`) is only a convenience: a direct POST to /api/run must not push an
// unbounded text to the provider (cost, latency, and the O(n·m) diff the client runs on the reply).
export const DEFAULT_MAX_PROMPT_CHARS = 8000;

// Execution defaults of an agent that omits them (the one copy: composeRun imports it). The
// model has no default here: it is the site's `OPENROUTER_MODEL` (lib/env-server.ts), which a
// pure parser cannot read.
export const AGENT_DEFAULTS = {
    temperature: 0.7,
    maxTokens: 300,
    timeoutMs: 25000,
} as const;

const LABEL = "Invalid agent";

// Front matter contract (docs/ai-capabilities.md → Agent contract): YAML read by lib/frontmatter.ts;
// `id` required; finite numbers (NaN/Infinity = author error, never a silent default).
function finiteOrThrow(raw: string | undefined, field: string, fallback: number): number {
    if (raw === undefined) return fallback;
    const n = Number(raw);
    if (!Number.isFinite(n)) {
        throw new Error(`${LABEL}: field "${field}" is not numeric (${JSON.stringify(raw)}).`);
    }
    return n;
}

function positiveOrThrow(raw: string | undefined, field: string, fallback: number): number {
    const n = finiteOrThrow(raw, field, fallback);
    if (n <= 0) throw new Error(`${LABEL}: field "${field}" must be > 0 (${JSON.stringify(raw)}).`);
    return n;
}

// `outputFields: a, b` (documented) or a YAML list `[a, b]`: both give "a, b".
function outputFields(data: Record<string, unknown>): string | undefined {
    const value = data.outputFields;
    if (Array.isArray(value)) return value.map(String).join(", ");
    return scalarField(data, "outputFields", LABEL);
}

export function parseAgent(raw: string): AgentDef {
    const { data, body } = readFrontMatter(raw, LABEL);
    const field = (key: string) => scalarField(data, key, LABEL);

    const id = field("id");
    if (!id) throw new Error(`${LABEL}: id field required.`);

    return {
        id,
        name: field("name") ?? id,
        model: field("model"),
        temperature: finiteOrThrow(field("temperature"), "temperature", AGENT_DEFAULTS.temperature),
        maxTokens: finiteOrThrow(field("maxTokens"), "maxTokens", AGENT_DEFAULTS.maxTokens),
        timeoutMs: finiteOrThrow(field("timeoutMs"), "timeoutMs", AGENT_DEFAULTS.timeoutMs),
        maxPromptChars: positiveOrThrow(field("maxPromptChars"), "maxPromptChars", DEFAULT_MAX_PROMPT_CHARS),
        output: parseOutputContract(field("output"), outputFields(data)),
        systemPrompt: body,
    };
}

export function renderPrompt(template: string, vars: Record<string, string>): string {
    return template.replace(/{(\w+)}/g, (_, k) => vars[k] ?? "");
}
