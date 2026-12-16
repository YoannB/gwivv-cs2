import { generateText, type ModelMessage } from "ai";
import { readFileSync } from "node:fs";
import path from "node:path";
import "server-only";
import { composeRun, type ComposedRun } from "./compose";
import { SERVER_ENV } from "@/lib/env-server";
import { AiError, providerStatus } from "./errors";
import { checkOutput, modelTimeoutMs, TEXT_OUTPUT, type OutputContract } from "./output";
import { parseAgent, type AgentDef } from "./parse-agent";
import { resolveModel } from "./provider";
import { loadSkill } from "./skill-io";
import { assertCapabilityId, validateSkillInputs } from "./skill-pure";

const agentCache = new Map<string, AgentDef>();

function loadAgent(id: string): AgentDef {
    assertCapabilityId(id);

    const cached = agentCache.get(id);
    if (cached) return cached;

    const file = path.join(process.cwd(), "capabilities", "agents", `${id}.md`);
    const def = parseAgent(readFileSync(file, "utf8"));

    agentCache.set(id, def);
    return def;
}

// Defensive cleanup ("User Safety: safe"): prefix injected by the provider behind
// the openrouter/free alias, absent from our files. Regex anchored at the start, applied once.
const SAFETY_PREFIX = /^\s*User\s+Safety\s*:\s*[A-Za-z]+\s*[:.-]?\s*/i;

function stripSafetyPrefix(text: string, logTag: string): string {
    if (!SAFETY_PREFIX.test(text)) return text;

    const stripped = text.replace(SAFETY_PREFIX, "").trim();

    console.warn(`[ai:${logTag}] safety prefix stripped, len=${text.length}->${stripped.length}`);

    return stripped;
}

// Short reasoning, not returned. "Reasoning" models (common behind
// openrouter/free) count their hidden tokens against maxOutputTokens: unbounded, they can
// consume everything and end with finishReason=length and an empty text (observed in production).
// Models without reasoning ignore the option.
const REASONING = { reasoning: { effort: "low", exclude: true } } as const;

export interface RunPromptInput extends ComposedRun {
    request: Request;
    logTag: string;
}

// Network core only: timeout+signal, generateText(messages), safety strip, truncation
// guard ('length' only), network error normalization. Does neither fs nor
// composition (that is run/composeRun) => capability errors never land here.
export async function runPrompt({
    model,
    temperature,
    maxTokens,
    timeoutMs,
    messages,
    request,
    logTag,
}: RunPromptInput): Promise<{ text: string }> {
    const timeout = AbortSignal.timeout(timeoutMs);

    const anySignal = (
        AbortSignal as unknown as {
            any?: (signals: AbortSignal[]) => AbortSignal;
        }
    ).any;

    const signal = anySignal ? anySignal([timeout, request.signal]) : timeout;

    const instructions = messages
        .filter((message) => message.role === "system")
        .map((message) => message.content)
        .join("\n\n")
        .trim();

    const modelMessages: ModelMessage[] = messages
        .filter((message) => message.role === "user")
        .map((message) => ({
            role: "user" as const,
            content: message.content,
        }));

    try {
        const result = await generateText({
            model: resolveModel(model),
            ...(instructions ? { instructions } : {}),
            messages: modelMessages,
            temperature,
            maxOutputTokens: maxTokens,
            abortSignal: signal,
            providerOptions: { openrouter: REASONING },
        });

        const cleaned = stripSafetyPrefix((result.text ?? "").trim(), logTag);

        if (result.finishReason === "length") {
            console.warn(
                `[ai:${logTag}] finishReason=length (truncation) len=${cleaned.length} excerpt=${cleaned.slice(0, 160)}`,
            );
            throw new AiError("generic", undefined, 502);
        }

        return { text: cleaned };
    } catch (e) {
        if (e instanceof AiError) throw e;

        const err = e as Error & { name?: string };

        if (err.name === "TimeoutError" || /timeout/i.test(err.message ?? ""))
            throw new AiError("timeout", undefined, 504);

        // Provider 429 (common on openrouter/free): transient, not our daily quota. Read from the
        // structured HTTP status (providerStatus), never from words of the message.
        if (providerStatus(e) === 429) throw new AiError("busy", undefined, 429);

        console.error(`[ai:${logTag}] OpenRouter failure`, err);
        throw new AiError("provider", undefined, 502);
    }
}

export interface RunInput {
    prompt: string; // user message, always required (composeRun enforces it)
    agentId: string; // Required declared agent (an empty id is refused): no free prompt without one
    skillId?: string; // optional method (procedure + resources), only with an agent
    inputs?: Record<string, string>; // substitution vars for the system prompt (locale injected by the route)
    includeResources?: string[]; // subset of skill relPaths to send (all of them otherwise)
    request: Request;
    logTag: string;
    /** Epoch ms by which the handler must answer (REQUEST_BUDGET_MS from its start). */
    deadlineAt?: number;
}

export const AGENT_REQUIRED = "agentId is required: declare an agent in capabilities/agents/.";

// Single orchestrator: load (fs) -> validate -> compose (pure) -> network. Any
// load/validation/composition error (malformed/missing capability, empty prompt) = invalid
// request (400), mapped here before the network; runPrompt only sees model failures.
//
// Then the output contract (lib/ai/output.ts): an agent declaring `output: json` gets its reply
// extracted and checked; a reply that breaks it throws AiError("unusable", 502), so the route
// refunds the credit (only a usable reply counts). `output: text` (the default) = any non-empty reply.
export async function run(input: RunInput): Promise<{ text: string }> {
    let composed: ComposedRun;
    let contract: OutputContract = TEXT_OUTPUT;

    try {
        // A declared agent is required: without one, /api/run would be an open relay to the model
        // with a free prompt and the default settings. The agent fixes the model, maxTokens,
        // maxPromptChars and the system prompt, so the site bounds what each call can cost.
        if (!input.agentId) throw new Error(AGENT_REQUIRED);
        const agent = loadAgent(input.agentId);
        contract = agent.output;
        const skill = input.skillId ? loadSkill(input.skillId) : undefined;
        const rawInputs = input.inputs ?? {};
        const inputs = skill ? validateSkillInputs(skill, rawInputs) : rawInputs;

        composed = composeRun({
            prompt: input.prompt,
            agent,
            skill,
            inputs,
            includeResources: input.includeResources,
            defaultModel: SERVER_ENV.openrouterModel,
        });
    } catch (e) {
        throw new AiError("invalid", e instanceof Error ? e.message : undefined, 400);
    }

    // Request budget: the model gets what is left of it (never more than the agent's timeoutMs).
    const timeoutMs = modelTimeoutMs(composed.timeoutMs, input.deadlineAt, Date.now());
    if (timeoutMs === null) throw new AiError("timeout", "request budget spent before the model call", 504);

    const { text } = await runPrompt({
        ...composed,
        timeoutMs,
        request: input.request,
        logTag: input.logTag,
    });

    const checked = checkOutput(contract, text);
    if (!checked.ok) {
        console.warn(
            `[ai:${input.logTag}] unusable output (${checked.reason}) len=${text.length} excerpt=${text.slice(0, 160)}`,
        );
        throw new AiError("unusable", checked.reason, 502);
    }
    return { text: checked.text };
}
