import { routing } from "@/i18n/routing";
import { AGENT_REQUIRED, run } from "@/lib/ai/agent";
import { AiError, clientErrorPayload, statusFor } from "@/lib/ai/errors";
import { REQUEST_BUDGET_MS } from "@/lib/ai/output";
import { quotaDeniedResponse, quotaField, refundQuota, reserveQuota } from "@/lib/ai/quota";
import { clientIpFrom, hitRateLimit } from "@/lib/ai/rate-limit";
import { NextResponse } from "next/server";
export const runtime = "nodejs";
// Unified AI route. Quota: hitRateLimit (memory, free) then reserveQuota (shared store)
// before the LLM; credit refunded (refundQuota) if run throws (including an `unusable` reply
// that broke the agent's output contract) or the reply is empty. Every answer carries
// `quota.remaining` when the quota is enforced, so the browser counter follows the server.
// Body: { prompt (required), agentId (required), skillId?, inputs?, includeResources? }.
// No agentId => 400 `invalid` before the quota (no credit reserved, no model call): the route is
// not an open relay, every call runs under a declared agent (model, maxTokens, prompt bound).
// The route owns the HTTP concerns (rate limit, body parsing, locale resolution, merging the
// locale into inputs); composition and network live in lib/ai (run -> composeRun +
// runPrompt). Adding a capability = drop capabilities/agents/<id>.md or
// capabilities/skills/<id>/SKILL.md (+ resources), then call this route with the id.
export async function POST(request: Request) {
    // Request budget starts now: on Netlify the browser leaving never aborts this handler, so it
    // must answer before the browser gives up (30 s), cold start included (lib/ai/output.ts).
    const deadlineAt = Date.now() + REQUEST_BUDGET_MS;
    const ip = clientIpFrom(request.headers);
    if (!hitRateLimit(ip)) {
        return NextResponse.json(clientErrorPayload(new AiError("busy", undefined, 429)), { status: 429 });
    }
    let body: Record<string, unknown> = {};
    try {
        body = (await request.json()) as Record<string, unknown>;
    } catch {
        body = {};
    }

    const prompt = typeof body.prompt === "string" ? body.prompt : "";
    const agentId = typeof body.agentId === "string" ? body.agentId : "";
    if (!agentId) {
        return NextResponse.json(clientErrorPayload(new AiError("invalid", AGENT_REQUIRED, 400)), { status: 400 });
    }
    const skillId = typeof body.skillId === "string" ? body.skillId : undefined;
    const includeResources = Array.isArray(body.includeResources)
        ? (body.includeResources as unknown[]).filter((x): x is string => typeof x === "string")
        : undefined;

    const rawInputs = body.inputs && typeof body.inputs === "object" ? (body.inputs as Record<string, unknown>) : {};
    const inputs: Record<string, string> = {};
    for (const [k, v] of Object.entries(rawInputs)) if (typeof v === "string") inputs[k] = v;
    const reqLocale = typeof rawInputs.locale === "string" ? rawInputs.locale : undefined;
    inputs.locale =
        reqLocale && (routing.locales as readonly string[]).includes(reqLocale) ? reqLocale : routing.defaultLocale;

    const logTag = `run(${agentId}+${skillId ?? "-"})`;
    const gate = await reserveQuota(ip);
    if (!gate.ok) return quotaDeniedResponse(gate);
    try {
        const { text } = await run({
            prompt,
            agentId,
            skillId,
            inputs,
            includeResources,
            request,
            deadlineAt,
            logTag,
        });
        const empty = !text.trim();
        if (empty) await refundQuota(gate.ticket);
        return NextResponse.json({ text, ...quotaField(gate.ticket, empty) });
    } catch (e) {
        await refundQuota(gate.ticket);
        return NextResponse.json(
            { ...clientErrorPayload(e), ...quotaField(gate.ticket, true) },
            { status: statusFor(e) },
        );
    }
}
