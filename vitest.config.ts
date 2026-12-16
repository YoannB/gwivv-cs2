import react from "@vitejs/plugin-react";
import path from "node:path";
import { defineConfig } from "vitest/config";

// Tests see the NEXT_PUBLIC_* variables only (never OPENROUTER_API_KEY). Client code reads them as
// literal process.env.NEXT_PUBLIC_* accesses (inlined by Next at build time), so process.env is
// enough here: nothing is injected into import.meta.env.
const publicEnv = Object.fromEntries(Object.entries(process.env).filter(([k]) => k.startsWith("NEXT_PUBLIC_")));

// 100% on all four metrics (docs/testing.md → Coverage thresholds).
const FULL = { statements: 100, branches: 100, functions: 100, lines: 100 };

export default defineConfig({
    plugins: [react()],
    resolve: { alias: { "@": path.resolve(import.meta.dirname, ".") } },
    test: {
        environment: "jsdom",
        globals: false,
        setupFiles: ["./vitest.setup.ts"],
        // Playwright specs (tests/e2e/) are not collected by Vitest.
        include: [
            "tests/**/*.{test,spec}.{ts,tsx}",
            "lib/**/*.{test,spec}.{ts,tsx}",
            "hooks/**/*.{test,spec}.{ts,tsx}",
            "games/**/*.{test,spec}.{ts,tsx}",
        ],
        exclude: [
            "tests/e2e/**",
            "node_modules/**",
            ".next/**",
            "storybook-static/**",
            "**/*.stories.{ts,tsx}",
            // Claude Code session worktrees (full checkouts): never collect their tests.
            ".claude/**",
        ],
        env: publicEnv,
        coverage: {
            provider: "v8",
            reporter: [["text", { skipFull: true }], "text-summary", "html"],
            // Listed folders count even when no test imports a file: a new untested file shows at 0%.
            include: ["lib/**", "hooks/**", "i18n/**", "components/**", "constants/**", "providers/**"],
            exclude: [
                "**/*.stories.{ts,tsx}",
                "**/*.{test,spec}.{ts,tsx}",
                // IO modules, covered by Playwright (docs/testing.md → IO & network).
                "lib/ai/agent.ts",
                "lib/ai/quota.ts",
                "lib/ai/skill-io.ts",
                "lib/articles/source.ts",
                "lib/og/assets.ts",
                "lib/og/render.tsx",
                // Site IO module (Netlify Blobs / memory store of the Sage Range boards), covered by the
                // /api/range/scores e2e specs.
                "lib/range-scores.ts",
                "i18n/request.ts",
            ],
            thresholds: {
                // Global floor over the included folders (UI components included): catches a real drop.
                statements: 60,
                branches: 60,
                functions: 55,
                lines: 60,
                // Pure logic: every branch is tested.
                "lib/**": FULL,
                "hooks/{use-ai-call,use-daily-limiter,use-store}.ts": FULL,
                "i18n/{locales,pathnames,client-messages}.ts": FULL,
            },
        },
    },
});
