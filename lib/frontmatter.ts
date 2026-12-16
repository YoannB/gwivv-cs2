// Pure module (no fs): the one front matter reader of the repo, shared by the Markdown entries
// (lib/articles/parse.ts) and the AI capabilities (lib/ai/parse-agent.ts, lib/ai/parse-skill.ts).
// Format: `---\n<yaml>\n---\n<body>`, both delimiters mandatory; BOM, CRLF and leading blank
// lines tolerated. The YAML is read by the `yaml` library (YAML 1.2), so a value holding `: `
// must be quoted, ` #` starts a comment and tabs are not allowed for indentation.
// Every error is prefixed by `label` (the caller names the file or the capability kind).
import { parse as parseYaml } from "yaml";

const DELIMITER = "---";

// Splits the front matter from the body and parses the YAML. `data` is whatever YAML gives
// (object, scalar, list, null): the caller narrows it, or uses readFrontMatter for an object.
export function splitFrontMatter(raw: string, label: string): { data: unknown; body: string } {
    const lines = raw.replace(/^﻿/, "").replace(/^\s+/, "").split(/\r?\n/);
    if (lines[0].trim() !== DELIMITER)
        throw new Error(`${label}: YAML front matter missing (expected first line: ---).`);
    const end = lines.findIndex((line, i) => i > 0 && line.trim() === DELIMITER);
    if (end === -1) throw new Error(`${label}: YAML front matter not closed (closing --- missing).`);
    let data: unknown;
    try {
        data = parseYaml(lines.slice(1, end).join("\n"));
    } catch (e) {
        throw new Error(`${label}: invalid YAML front matter (${(e as Error).message})`);
    }
    return {
        data,
        body: lines
            .slice(end + 1)
            .join("\n")
            .trim(),
    };
}

// Same, but the front matter must be a key/value object (the shape of every file Axons reads).
export function readFrontMatter(raw: string, label: string): { data: Record<string, unknown>; body: string } {
    const { data, body } = splitFrontMatter(raw, label);
    if (!data || typeof data !== "object" || Array.isArray(data)) {
        throw new Error(`${label}: the YAML front matter must be an object.`);
    }
    return { data: data as Record<string, unknown>, body };
}

// A single text value (string, number or boolean written bare), or undefined when absent/empty.
// A list or an object where one value is expected is an authoring error.
export function scalarField(data: Record<string, unknown>, key: string, label: string): string | undefined {
    const value = data[key];
    if (value === undefined || value === null) return undefined;
    if (typeof value === "string") return value.trim() || undefined;
    if (typeof value === "number" || typeof value === "boolean") return String(value);
    throw new Error(`${label}: field "${key}" must be a single value, not a list or an object.`);
}
