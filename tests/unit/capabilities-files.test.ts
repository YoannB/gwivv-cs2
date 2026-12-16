// @vitest-environment node
// Every real capability file parses with the YAML front matter reader (lib/frontmatter.ts), so an
// authoring slip (unquoted ": ", tab indentation, duplicated key) fails `npm run test`, not the
// first visitor's call. A derived site gets the same check on its own capabilities/ for free.
import { parseAgent } from "@/lib/ai/parse-agent";
import { parseSkill } from "@/lib/ai/parse-skill";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(import.meta.dirname, "../../capabilities");
const AGENTS = path.join(ROOT, "agents");
const SKILLS = path.join(ROOT, "skills");

const agentFiles = existsSync(AGENTS) ? readdirSync(AGENTS).filter((f) => f.endsWith(".md")) : [];
const skillDirs = existsSync(SKILLS)
    ? readdirSync(SKILLS).filter((d) => existsSync(path.join(SKILLS, d, "SKILL.md")))
    : [];

describe("capabilities/agents/*.md", () => {
    it.skipIf(agentFiles.length === 0).each(agentFiles)("%s parses and its id is its file name", (file) => {
        const agent = parseAgent(readFileSync(path.join(AGENTS, file), "utf8"));
        expect(agent.id).toBe(file.replace(/\.md$/, ""));
    });
});

describe("capabilities/skills/*/SKILL.md", () => {
    it.skipIf(skillDirs.length === 0).each(skillDirs)("%s parses", (dir) => {
        expect(parseSkill(readFileSync(path.join(SKILLS, dir, "SKILL.md"), "utf8")).name).toBeTruthy();
    });
});
