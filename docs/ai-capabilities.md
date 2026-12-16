# AI integration — unified composition (`capabilities/` + `lib/ai/`)

Flow: browser → one Route Handler (`app/api/run/route.ts`) → OpenRouter. Timeouts: the handler
answers within a 25 s request budget measured from its own start (model timeout = the agent's
`timeoutMs` capped by what is left, see the _Request budget_ heading), client 30 s (`lib/api.ts`,
so the server's reply arrives first). Errors normalize to codes
(`rate | busy | timeout | provider | invalid | unusable | generic | empty`) and surface as toasts; technical
details, the key, the raw prompt, and generated HTML/code stay server-side. An empty model
reply must raise the `empty` error toast, not an empty success toast. While a call is pending,
`aiPending` disables the button, blocks edits, and prevents re-clicks. The whole orchestration
(pending guard, quota, increment, success/error toasts) lives in one hook,
`hooks/use-ai-call.ts`, reused by every AI button — never duplicate it per component. The
server decides what a call costs (see the _Rate limit_ heading): every answer of `/api/run`
carries `quota: { remaining }` when the server quota is enforced, and the hook
aligns the browser counter on it (`syncUsage`), on success and on error alike. Without that
field (fail-open, old server) the local fallback applies: `increment()` runs after the `await`,
after the `if (!reply)` guard and after `onSuccess` accepted the reply, so a thrown HTTP error
(`postJson` raises on `!res.ok`) or an empty 200 reply never debits a call. By default a useful reply is shown as a success toast
(demo behavior); pass the hook's third argument `onSuccess(reply)` to hand the trimmed reply
to the app instead (fill a result pane, diff it — see `docs/text-tools.md`); the success toast
is then skipped and everything else (guard, quota, error toasts) stays in the hook.
`onSuccess` may return `false` to reject a reply for an application reason the server cannot
see: the hook shows the generic error toast and does not increment, but the server already
counted that reply, so the synced counter shows it as used. A format check (JSON, required
field) never belongs in `onSuccess`: declare it in the agent's output contract (see the _Output
contract_ heading), where a broken reply is refunded and answered `unusable`. Keep
`buildBody` and `onSuccess` stable references (module level or `useCallback`). The store
records `aiPendingSince` with `aiPending`, so `useElapsedSeconds(useAiPendingSince())` can
show the wait time on the pending button.

## AI on/off switch

The AI layer is optional per site. `next.config.ts` inlines `NEXT_PUBLIC_AI_ENABLED` = whether
`OPENROUTER_API_KEY` was present at build (a boolean only, never the key); `constants/site.ts`
`AI_ENABLED` = that flag and `NEXT_PUBLIC_AI_DAILY_LIMIT > 0` (pure `lib/flags.ts`). Every AI
surface gates on it: `useDailyLimiter` (`hidden`, `canCall`), `LimitBadge`,
`ResetLimiterButton`, the AI buttons/CTA, and `AiNotice` placements (never show an AI
disclosure on a site that makes no AI call). The server stays authoritative: without a key
`/api/run` answers `503`. A new AI surface must read `AI_ENABLED` (or `useDailyLimiter`), never
re-derive it. CI sets a placeholder key so the AI specs run; no spec reaches the provider.
On Netlify, scope `OPENROUTER_API_KEY` to **Builds and Functions**: a key the build cannot see
leaves the AI hidden.

## The model (one execution composing three bricks)

`prompt` — the user message, always required and non-empty (the concrete task).

`agent` — the profile, required by `run()` and `/api/run`: a `## Agent profile` section in the
system message (its system prompt, placeholders substituted from `inputs`) and it governs
execution params (`model`/`temperature`/`maxTokens`/`timeoutMs`/`maxPromptChars`). Without an
agent the route would be an open relay to the model (free prompt, default settings); with one,
the site bounds what each call can cost.

`skill?` — optional method: `## Skill procedure` (placeholders substituted from `inputs`)
plus `## Skill resources` (the directory's other files, serialized, filterable by
`includeResources`).

Valid shapes at the HTTP edge: prompt+agent / prompt+agent+skill (no agent ⇒ `400 invalid`,
before the quota). `composeRun` itself stays generic (it also composes prompt only / prompt+skill,
for its unit tests). Param precedence is by whole source, not per field: agent present → its
params; else skill → its params; else `AGENT_DEFAULTS`. (Per-field merging was rejected: an agent
omitting `model` would silently take a skill's `model`.)

## Site default model — `OPENROUTER_MODEL`

The model of a call is the source's `model:` when it declares one, else the site default:
`OPENROUTER_MODEL` (server env, `SERVER_ENV.openrouterModel` in `lib/env-server.ts`, the only
place holding the `openrouter/free` fallback). The pure parsers leave `model` undefined when it
is absent; `run()` passes `defaultModel: SERVER_ENV.openrouterModel` to `composeRun`. Never
hardcode a model id anywhere else. The demo agents declare no `model:`, so they follow the env
var. A paid model in `OPENROUTER_MODEL` makes every agent without `model:` paid: set a credit
limit on the key (see the _Rate limit_ heading).

`SkillDef.inputs`, populated from `metadata.inputs` with legacy top-level `inputs` accepted
as fallback, are the named variables the procedure interpolates (e.g. `locale`, `namespace`)
— distinct from the free `prompt`.

## Code map (pure first, IO second — the testing rule depends on this split)

`lib/ai/compose.ts` — pure `composeRun({ prompt, agent?, skill?, inputs?, includeResources? })`
→ `{ messages:[{role,content}], model, temperature, maxTokens, timeoutMs }`. No fs/network/
`server-only` → importable and 100%-unit-tested. Throws on empty prompt. Resource filter is
tolerant (a requested-but-missing relPath is ignored, never crashes the request).

`lib/ai/output.ts` — pure output contract (`parseOutputContract`, tolerant `extractJsonObject`,
`checkOutput`) and request budget (`REQUEST_BUDGET_MS`, `modelTimeoutMs`).

`lib/ai/parse-agent.ts`, `lib/ai/parse-skill.ts` — pure front matter parsers (fail-fast) on top
of `lib/frontmatter.ts`, the one YAML front matter reader of the repo (shared with the
articles). `parse-skill.ts` is metadata-aware: it reads the recommended `metadata:` block and
still accepts legacy top-level fields as fallback. When both are present, `metadata` wins.
`parse-agent.ts` holds `AGENT_DEFAULTS` (temperature/maxTokens/timeoutMs), imported by
`composeRun`: one copy.

`lib/ai/skill-pure.ts` — pure `serializeSkillResources` / `validateSkillInputs`
(pass-through of undeclared keys, required-key enforcement). No `server-only`, no `AiError`,
so it stays importable by Vitest.

`lib/ai/skill-io.ts` — thin IO `loadSkill(id)` (recursive, deterministic walk: binary sort by
relative path, `/` separators, `SKILL.md` excluded). This module is server-only and is not
covered by mocked unit tests; it is covered by E2E/integration. Client-never exposure is
guaranteed by no client component importing this file.

`lib/ai/agent.ts` — `runPrompt({ ...composed, request, logTag })` is the network kernel only
(timeout+signal, `generateText(messages)`, anchored `User Safety:` strip, truncation guard
throwing only on `finishReason === 'length'` — never on `content-filter` / `other` which may
carry usable text — and error normalization with no re-wrapping of an already-normalized
`AiError`; a provider `429` maps to `busy` from the structured status (`providerStatus` in
`lib/ai/errors.ts`: `statusCode` of the SDK's `APICallError`, followed through `RetryError.lastError`
and `cause`), never from words of the message; OpenRouter `reasoning: { effort: "low", exclude: true }` on every call, because
reasoning models behind `openrouter/free` spend hidden tokens from `maxTokens` and can end on
`length` with empty text — keep `maxTokens` generous, it is a ceiling, not a cost). `run({ prompt, agentId?, skillId?, inputs?, includeResources?, request, logTag })`
is the orchestrator: load (fs) → validate → composeRun (pure) → runPrompt (timeout capped by
the request budget) → `checkOutput` (the agent's output contract; a broken reply throws
`AiError('unusable', 502)`). Every
load/validate/compose failure (bad/missing capability, empty prompt) maps to
`AiError('invalid', 400)` here, before the network, so `runPrompt` only sees model failures.
A missing `agentId` throws `AGENT_REQUIRED` there too (mapped to `invalid` 400), so no caller of
`run` can bypass the agent rule. There is no `runAgent` / `runSkill` / `buildSkillPayload`: do not
add per-kind entry points.

## HTTP

`app/api/run/route.ts` is the only AI entry; body `{ prompt (required), agentId (required),
skillId?, inputs?, includeResources? }`. A missing or empty `agentId` answers `400` code
`invalid` right after the body parse, before `reserveQuota` (no credit reserved, no `quota`
field, no model call). The route owns HTTP concerns (best-effort rate limit, body parse, locale
resolution, injecting `locale` into `inputs`); composition/network live in `lib/ai`.

There is no greeting route: the greeting buttons ("Test the AI" in the
showcase and the SEO CTA) post `{ prompt: "Greet the visitor.", agentId: "hello", inputs: { locale } }`
to `/api/run` (`HELLO_BODY`, `components/home/ComponentShowcase.tsx`); the E2E client specs mock
`**/api/run`. `useAiCall(endpoint, buildBody, onSuccess?)` has no default body: every caller
names its agent.

A successful call returns `{ "text": "..." }` (plus `quota` when the server quota is enforced).
Calling the route by hand while `npm run dev` runs:

```bash
curl -sS -X POST http://localhost:3000/api/run \
  -H "Content-Type: application/json" \
  -d '{ "prompt": "Draft a short welcome message.", "agentId": "hello", "skillId": "i18n-copy", "inputs": { "namespace": "hero" } }'
```

```powershell
Invoke-RestMethod -Uri http://localhost:3000/api/run -Method Post -ContentType "application/json" `
  -Body (@{ prompt = "Draft a short welcome message."; agentId = "hello"; skillId = "i18n-copy"; inputs = @{ namespace = "hero" } } | ConvertTo-Json -Depth 5)
```

In the UI, call it through `useAiCall` (`hooks/use-ai-call.ts`): pending state, daily quota,
toasts, credit spent only on a useful reply. Pass `onSuccess(reply)` when the app consumes the
reply itself (e.g. a result pane) instead of a toast. Never add a second AI client hook.

## Agent contract — `capabilities/agents/<id>.md`

YAML front matter delimited by `---` head and tail (`lib/frontmatter.ts`, see the _Front matter
is YAML_ heading); `key: value` scalars; `id` required (a bare number is read as text); `name`
defaults to `id`; `model` defaults to the site's `OPENROUTER_MODEL` (see the _Site default
model_ heading); an empty value counts as absent; `temperature` / `maxTokens` / `timeoutMs` default to 0.7/300/25000 and must be
finite (NaN/Infinity is an authoring error and throws, never silently defaults);
`maxPromptChars` (default `DEFAULT_MAX_PROMPT_CHARS` = 8000, must be > 0) is the server bound on
the trimmed prompt: `composeRun` throws above it (no agent ⇒ the default applies), so `run` maps
it to `AiError('invalid', 400)` before any network call and the reserved credit is refunded.
Set it to the tool's client `maxLength` (the client bound is a convenience, a direct POST is
not bounded by it); `output` (`text` default | `json`) and `outputFields` (`a, b` or a YAML list
`[a, b]`) declare the output contract (see the next heading); the body is
the system prompt with `{locale}` (and any `{input}`-style) placeholders. The former
`input: none|optional|required` field is removed — in the unified model the prompt is always
the user message and always required, so an "expects/doesn't expect a prompt" guard was dead
and contradictory. Parser: `lib/ai/parse-agent.ts` (fail-fast, BOM/CRLF tolerant).

## Front matter is YAML (agents, skills, articles)

Agents and skills are read by the same YAML reader as the articles (`lib/frontmatter.ts`, the
`yaml` library). Three authoring habits are YAML errors or change meaning:

- A value holding `: ` must be quoted: `description: "Step 1: read the file"`.
- ` #` starts a comment: `name: Tool #2` reads `Tool`. Quote the value to keep the `#`.
- Tabs are not allowed for indentation (use spaces, e.g. under `metadata:`).

Also: a duplicated key, a line that is not `key: value`, or an unclosed `[` is an error; a list
or object where one value is expected throws (`field "x" must be a single value`). Every error
names the kind (`Invalid agent:` / `Invalid skill:`) and maps to `400 invalid` at request time.
`tests/unit/capabilities-files.test.ts` parses every real capability file, so `npm run test`
catches these before a visitor does.

## Output contract — `output` / `outputFields` (agents)

The server quota counts a call only when its reply is usable. An agent whose reply must have a
shape declares it, and `run` checks it on the server, so a broken reply is refunded instead of
being thrown away by the browser after the server counted it.

```yaml
output: json # "text" (default) | "json"; any other value is an authoring error
outputFields: corrected, notes # optional, json only: each must be a NON-EMPTY string
```

- `output: text` (or absent): unchanged behavior, any non-empty reply is usable.
- `output: json`: `extractJsonObject` takes the whole reply, else a fenced block (` ```json `
  or ` ``` `), else the first balanced `{...}` that parses (braces inside strings are
  ignored). Arrays and scalars are not objects. Every `outputFields` entry must be a non-empty
  string. Usable → the reply is returned as canonical JSON (`JSON.stringify`), so the client's
  `JSON.parse(reply)` cannot fail. Not usable → `AiError('unusable', 502)`, logged server-side
  with the reason and a 160-character excerpt; the route refunds the credit; the client shows
  `errors.unusable` and consumes nothing.
- An empty reply keeps its own path whatever the contract (200 `{ text: "" }`, refunded,
  `errors.empty` toast).
- `outputFields` without `output: json`, an empty `outputFields`, or an unknown `output` throw
  at load (`AiError('invalid', 400)`, refunded).
- Without `outputFields`, any object is accepted, including an inner object found after a
  broken outer one: list the fields the app needs.
- Skills: `metadata.outputs` stays descriptive; the contract is agents-only for now.

`capabilities/agents/json-demo.md` is the reference example (and the agent the server-contract
E2E uses); a derived site deletes it with the rest of the demo.

## Skill contract — `capabilities/skills/<id>/SKILL.md` (+ resource files/subdirs)

A skill is a directory, not a flat file. The manifest `SKILL.md` has `---` frontmatter with
`name` and `description` required. The file name is case-sensitive: exactly `SKILL.md` (Linux,
CI and Netlify file systems are case-sensitive, unlike Windows).

App-specific fields should live under `metadata:` to avoid conflicting with editor-owned
agent schemas, such as VS Code agent validation. The supported metadata keys are:

- `metadata.inputs`
- `metadata.outputs`
- `metadata.model`
- `metadata.temperature`
- `metadata.maxTokens`
- `metadata.timeoutMs`

`metadata.inputs` and `metadata.outputs` are YAML lists, either inline:

```yaml
metadata:
    inputs: [locale, namespace]
    outputs: [messages patch]
```

or block-style:

```yaml
metadata:
    inputs:
        - locale
        - namespace
    outputs:
        - messages patch
```

`metadata.model`, `metadata.temperature`, `metadata.maxTokens`, and `metadata.timeoutMs` are
optional scalars. Defaults are:

- `model`: the site's `OPENROUTER_MODEL` (see the _Site default model_ heading)
- `temperature`: `0.3`
- `maxTokens`: `2000`
- `timeoutMs`: `25000`

Legacy top-level `inputs`, `outputs`, `model`, `temperature`, `maxTokens`, and `timeoutMs`
fields remain accepted as fallback during migration. However, when both legacy top-level
fields and `metadata` fields are present, `metadata` wins.

`metadata.outputs` is currently descriptive. It is not enforced as a response schema by
`skill-pure.ts` or `skill-io.ts`.

The body is the procedure, with `{placeholder}` substituted from caller-supplied `inputs`.
Every other file in the directory is a resource loaded alongside the manifest.

Adding a skill: drop `capabilities/skills/<id>/SKILL.md` (+ resources), then POST `/api/run`
with `{ prompt, agentId, skillId, inputs }` (a skill always runs under an agent); the route stays
thin.

Recommended example:

```yaml
---
name: i18n-copy
description: Draft or review the labels of one locale in messages/<locale>.json while preserving existing keys.
metadata:
    inputs: [locale, namespace]
    outputs: [messages patch]
---
# Procedure

1. Treat messages/fr.json as the structural reference for key names.
2. Draft or review the label(s) for the {namespace} namespace in the {locale} locale.
3. Never introduce a new key without declaring it in EVERY active locale file.
4. Keep placeholders ({site}, {count}, {value}, {name}) byte-for-byte identical.
5. Ensure URLs/logical hrefs never depend on translated content.
6. Write the agent/skill system prompts in English; only user-facing copy is localized.
```

## Language invariant

`AGENTS.md`, `docs/**`, every `capabilities/agents/*.md` body, and every
`capabilities/skills/**/SKILL.md` (frontmatter values + body) are written in English — they
are model-facing and English yields stable behavior. Never localize them. The reply language
is driven by the `{locale}` placeholder (agents) or caller-supplied `inputs.locale` (skills),
not by the file's language. Only user-facing copy is localized, in `messages/`.

## Deploy note (known risk)

`capabilities/` files are read at runtime via `process.cwd()` and are not imported, so the
function tracer does not include them by default. Under Turbopack builds
`outputFileTracingIncludes` is not applied (vercel/vercel#17554), so there is no clean
config-side fix today. If a serverless invocation ever fails on a missing `.md`/`SKILL.md`,
the fix is to ship the content as imported modules or via a tracked mechanism, not to edit
`next.config.ts` with a flag Turbopack ignores.

## Rate limit

Two server layers run before the model, in `/api/run`:

1. `hitRateLimit` (`lib/ai/rate-limit.ts`): free, in function memory, per instance. A cheap
   filter against naive floods, not a quota.
2. `reserveQuota` (`lib/ai/quota.ts`): the opposable quota, on Netlify Blobs (store
   `ai-quota`, `consistency: "strong"`). Three limits: burst per minute per IP
   (`AI_RATE_PER_MIN`), daily per IP (`NEXT_PUBLIC_AI_DAILY_LIMIT`, the same value the client
   reads via `constants/site.ts`), and a global daily cap across all IPs
   (`AI_GLOBAL_DAILY_CAP`). Days are cut in `NEXT_PUBLIC_AI_QUOTA_TZ` (UTC when empty) by the
   pure `lib/day.ts`, shared by `lib/usage.ts` (client counter), `lib/ai/quota-pure.ts` (keys,
   `Retry-After`) and the purge function — never compute a "day" anywhere else.

Every store round (reserve and refund) is bounded by `withDeadline` (`STORE_DEADLINE_MS`,
4 s). `@netlify/blobs` silently retries 429/5xx/network errors (5 × 5 s): unbounded, the
function is killed by Netlify (~30 s, opaque 502) before the fail mode ever applies. A
`QuotaTimeoutError` is handled like any store failure (`AI_QUOTA_FAIL_MODE`). The Blobs
client gets a logging `fetch` that records each failed HTTP status as `[ai:quota] blobs HTTP
<status>` (never the URL: it may carry a signed token); 404 and 412 are normal protocol replies.

The Blobs client must get `blobsFetch` (`lib/ai/quota.ts`), never the global `fetch`. Inside
a Route Handler the global `fetch` is patched by Next, which `tee()`s every response for its
cache; Blobs does `await res.body.cancel()` on a 404, and cancelling one tee branch never
resolves while the other is open: the first CAS read hangs forever (observed in production).
`blobsFetch` uses Next's original fetch (`_nextOriginalFetch`, `cache: "no-store"`, which also
keeps quota counters out of Next's cache) and fully buffers the body (`bufferResponse`) as a
fallback if that internal property ever disappears.

Reserve-then-refund, never check-then-count: the credit is reserved atomically before the
model call; `refundQuota(ticket)` gives the daily, burst and global credit back when `run`
throws (including an `unusable` reply, see the _Output contract_ heading) or the reply is
empty: only useful replies count, matching the client (in-flight calls
keep their burst slot, which bounds per-IP parallelism). Error codes: daily/global denial =
`rate` ("try tomorrow"); burst, `hitRateLimit` and provider 429 = `busy` (transient, "retry
in a moment") — never show the daily-limit message for a transient limit. Atomicity comes from conditional
writes (`setJSON` with `onlyIfNew` / `onlyIfMatch: etag`, retried with jittered backoff);
burst and daily share one per-IP record, so they are decided in one compare-and-swap.
Ordering: IP record, then global; a global refusal or failure refunds the IP credit. Denials
answer `429` code `rate` with `Retry-After`.

Browser alignment: the ticket records the IP's count after its reservation (`used`), and the
route adds `quota: { remaining }` (`quotaField`, pure `remainingCredits`) to every answer (200,
or error after the refund) and `{ remaining: 0 }` to a `rate` denial. No field on a burst
denial, a missing `agentId`, a store failure or fail-open (no ticket). It is information only: the browser sets its
counter from it (`lib/usage.ts` `syncedUsage`), it cannot reserve or give back anything, and the
server still decides every call. Behind a shared NAT or on two devices of one IP, the badge
therefore shows the server's count, which is the one that will block.

Logic split for the 100%-branch rule: `lib/ai/quota-pure.ts` (config, keys, IP
normalization, decisions) and `lib/ai/quota-core.ts` (CAS engine on an injected `CasStore`,
plus the in-memory store) are pure and unit-tested; `lib/ai/quota.ts` is the IO adapter.

Rules that must hold:

- IPs are stored only as HMAC-SHA256 with `AI_QUOTA_SECRET` (server-only, >= 32 chars). An
  IPv6 address counts as its /64 prefix, otherwise one subscriber rotates addresses forever.
- Fail mode: if the store is missing, misconfigured (no secret) or failing in production,
  `AI_QUOTA_FAIL_MODE=closed` (default) answers `503` code `provider`; `open` lets the call
  through. Both log `[ai:quota]` via `console.error`. Never fall back to memory silently in
  production. Outside production the in-memory store is used (kept on `globalThis` so every
  route shares it; the dev reset button clears both the client counter and this store via
  `POST /api/dev/reset-quota`, which answers 404 outside `next dev`).
- Netlify Blobs has no TTL. Keys are prefixed by the quota day (`<day>/ip/<hash>`,
  `<day>/global`) and the scheduled function `netlify/functions/ai-quota-purge.ts` deletes
  past days daily. It must import only pure code (no `server-only`).
- The global counter is a single hot key: conditional writes serialize it (roughly tens of
  reservations per second). Past that, shard it rather than raising retries.
- The quota is not a financial guarantee. The hard cap is a credit limit on the OpenRouter
  key; set it on every deployment that uses a paid model.

## Request budget (the browser leaving does not stop the handler on Netlify)

On Netlify (`@netlify/plugin-nextjs`), the handler runs behind a fake Node request/response
whose `close` is emitted only after the handler ends, and Next derives `request.signal` from
that `close`: when the browser gives up, `request.signal` never fires and the handler runs to
the end. (Under `next start` it does fire, which is why local runs hide the problem.) A success
sent after the browser's 30 s keeps a credit the browser never counted.

So each route sets `deadlineAt = start + REQUEST_BUDGET_MS` (25 s) before anything else, and
`run` gives the model `modelTimeoutMs(timeoutMs, deadlineAt, now)`: the agent's `timeoutMs`
capped by what is left; with less than `MIN_MODEL_MS` (1 s) left after the quota, it answers
`timeout` (504, refunded) without calling the model. The reply leaves within 25 s of the
handler start, leaving 5 s for cold start and network. `request.signal` stays combined (useful
off Netlify). Keep agents' `timeoutMs` <= 25 000: more is silently capped.

## Post-deploy check (2 minutes, on the deployed site)

Local runs and CI cannot prove the quota on Netlify Blobs. After each deploy that touches AI:

1. Note the badge, then make one call that gives a usable reply: the badge goes down by one.
2. Make one call that gets an unusable reply (an agent with `output: json` and a prompt that
   makes the model answer prose, or a free model that breaks the format): the `unusable` toast
   shows and the badge does not move.
3. In the browser dev tools, the last `/api/run` response has
   `quota.remaining`: the badge equals `limit - remaining`. In the function logs, the unusable
   call shows `[ai:<tag>] unusable output (...)` and no `[ai:quota] refund lost`.

## Residual limits (known, accepted)

- Cold start over ~5 s plus a slow model: the reply can still arrive after the browser's 30 s.
  The credit is kept server-side; the next answer's `quota.remaining` re-aligns the badge.
- An application-level `onSuccess` rejection (returning `false`) still costs a credit: the
  server cannot see that reason. Move every format check into the output contract.
- A refund that fails (store down past its 4 s deadline) is lost and logged
  (`[ai:quota] refund lost`); the badge follows the server, so it shows that credit as used.
- CI never exercises Netlify Blobs: `next start` runs with `AI_QUOTA_FAIL_MODE=open`, so the
  quota is not enforced there and replies carry no `quota` field. The refund is proven by the
  quota unit tests and by the server-contract E2E under `next dev` (in-memory store); the
  post-deploy check above covers Blobs.
- `OPENROUTER_BASE_URL` exists for the E2E fake provider only; never set it in a deployment.

## Caching, response safety & abuse guardrails

Next 16 does not guarantee a Route Handler is uncacheable by default; never assume the
previous version's behavior. An OpenRouter reply is user-specific and costly, so a shared
cache could mix user data or serve a stale answer. Ensure AI handlers are not cached
(shared) — make the intent explicit at the handler (e.g. force-dynamic / no-store semantics
appropriate to the installed Next), rather than relying on a default. Verify the current
`app/api/run/route.ts` against the file on disk before claiming compliance.

The model's output is text. Render it as text (the toast escapes it); never interpret it as
HTML or code (`dangerouslySetInnerHTML`, eval, or piping it into a renderer is forbidden).
Generated HTML/code stays server-side and is never sent to the client.

If `OPENROUTER_API_KEY` is absent, answer `503` "service not configured" — do not let it
surface as a confusing `502` provider error. Bound the prompt and each input server-side
(the parsers already slice to 10 000 chars); enforce that bound at the edge of `run`.

A size cap is not an abuse shield. Real protection needs authentication (if the product
allows), durable rate limiting, and cost rules at the provider — the in-memory per-IP limit
and the client quota are convenience, not security; the durable layer is `reserveQuota`
(see the Rate limit heading). For a progressive UI, `generateText` is
non-streamed; if you later want streaming, use `streamText` + flux adaptation in the handler,
and validate it through the Netlify adapter, not only in `next dev` (local dev proves
nothing about function limits, prod env, or platform cache). The request budget (see the _Request budget_
heading) keeps the whole handler below the Netlify function limit (observed ~30 s); without it
the function dies before the model replies and the client gets an opaque 502 instead of
`timeout`.
