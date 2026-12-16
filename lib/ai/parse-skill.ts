// Skill contract: capabilities/skills/<id>/SKILL.md (docs/ai-capabilities.md → Skill contract).
// The manifest front matter (YAML, read by lib/frontmatter.ts) must contain name and description.
// App-specific fields should live under metadata: to avoid conflicting with editor-owned agent
// schemas. Legacy top-level inputs/outputs/model/... are still accepted as fallback, but
// metadata wins when both are present. Pure parser: no fs, no network, no server-only.
import { readFrontMatter, scalarField } from "../frontmatter";

export interface SkillDef {
    name: string;
    description: string;
    inputs: string[];
    outputs: string[];
    /** OpenRouter model id; undefined = the site default (`OPENROUTER_MODEL`, applied by run()). */
    model?: string;
    temperature: number;
    maxTokens: number;
    timeoutMs: number;
    procedure: string;
}

// The model has no default here: it is the site's `OPENROUTER_MODEL` (see parse-agent.ts).
const DEFAULTS = {
    temperature: 0.3,
    maxTokens: 2000,
    timeoutMs: 25000,
} as const;

const LABEL = "Invalid skill";

type Fields = Record<string, unknown>;

function finiteOrThrow(raw: string | undefined, field: string, fallback: number): number {
    if (raw === undefined) return fallback;

    const n = Number(raw);

    if (!Number.isFinite(n)) {
        throw new Error(`${LABEL}: field "${field}" is not numeric (${JSON.stringify(raw)}).`);
    }

    return n;
}

// A list field: YAML list (inline `[a, b]` or block `- a`), a single scalar (one item), or an
// empty key (no item). Undefined when the key is absent, so the fallback source can apply.
function listField(fields: Fields, key: string): string[] | undefined {
    if (!(key in fields)) return undefined;

    const value = fields[key];

    if (Array.isArray(value)) {
        return value
            .filter((item) => item !== null && item !== undefined)
            .map((item) => String(item).trim())
            .filter(Boolean);
    }

    const scalar = scalarField(fields, key, LABEL);

    return scalar === undefined ? [] : [scalar];
}

export function parseSkill(raw: string): SkillDef {
    const { data: top, body } = readFrontMatter(raw, LABEL);
    const meta = top.metadata;
    // `metadata:` holding a scalar (or nothing) is not a block: only the top-level fields apply.
    const metadata: Fields = meta && typeof meta === "object" && !Array.isArray(meta) ? (meta as Fields) : {};

    const name = scalarField(top, "name", LABEL);

    if (!name) {
        throw new Error(`${LABEL}: name field required.`);
    }

    const description = scalarField(top, "description", LABEL);

    if (!description) {
        throw new Error(`${LABEL}: description field required.`);
    }

    const list = (key: string) => listField(metadata, key) ?? listField(top, key) ?? [];
    const scalar = (key: string) => scalarField(metadata, key, LABEL) ?? scalarField(top, key, LABEL);

    return {
        name,
        description,
        inputs: list("inputs"),
        outputs: list("outputs"),
        model: scalar("model"),
        temperature: finiteOrThrow(scalar("temperature"), "temperature", DEFAULTS.temperature),
        maxTokens: finiteOrThrow(scalar("maxTokens"), "maxTokens", DEFAULTS.maxTokens),
        timeoutMs: finiteOrThrow(scalar("timeoutMs"), "timeoutMs", DEFAULTS.timeoutMs),
        procedure: body,
    };
}
