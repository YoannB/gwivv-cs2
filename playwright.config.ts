import nextEnv from "@next/env";
import { defineConfig, devices } from "@playwright/test";
import { MOCK_OPENROUTER_PORT } from "./tests/e2e/support/mock-openrouter";
import { E2E_PAGE_SIZE } from "./tests/e2e/support/pagination";

// Same .env* resolution as `next` (process env wins over files), so specs see the same
// NEXT_PUBLIC_* as the server under test (e.g. the default locale, tests/e2e/support/locale-path.ts).
nextEnv.loadEnvConfig(process.cwd());

export default defineConfig({
    testDir: "./tests/e2e",
    testMatch: "**/*.spec.ts", // Vitest unit tests (*.test.*) are not here
    fullyParallel: true,
    forbidOnly: !!process.env.CI,
    retries: process.env.CI ? 2 : 0,
    workers: process.env.CI ? 1 : undefined,
    reporter: [["html", { open: "never" }], ["list"]],
    use: {
        baseURL: "http://localhost:3000",
        trace: "on-first-retry",
        screenshot: "only-on-failure",
        video: "retain-on-failure",
    },
    // CI serves the production build made by the previous step (`next start`): no on-demand
    // compilation, so pages answer in milliseconds instead of timing out under load, and the
    // tested bundle is the deployed one. Locally `next dev` keeps the edit loop fast.
    //
    // The fake OpenRouter (tests/e2e/support/mock-openrouter.ts) runs next to it; the app reaches
    // it through OPENROUTER_BASE_URL (server-only, tests only), so the output-contract specs
    // decide the model reply without ever calling the real provider. A dev server you started
    // yourself (reuseExistingServer) needs the same variable, or those specs fail loudly.
    webServer: [
        {
            command: "node tests/e2e/support/mock-openrouter.ts",
            url: `http://127.0.0.1:${MOCK_OPENROUTER_PORT}/health`,
            reuseExistingServer: !process.env.CI,
            timeout: 30_000,
        },
        {
            command: process.env.CI ? "npm run start" : "npm run dev",
            url: "http://localhost:3000",
            reuseExistingServer: !process.env.CI,
            timeout: 120_000,
            // COLLECTION_PAGE_SIZE (tests only): a 2-page article listing out of the 2 demo articles.
            env: {
                OPENROUTER_BASE_URL: `http://127.0.0.1:${MOCK_OPENROUTER_PORT}/api/v1`,
                COLLECTION_PAGE_SIZE: String(E2E_PAGE_SIZE),
                // Under `next dev` only (CI inlines it at build): turns the update checks on.
                DEPLOY_ID: "e2e-deploy",
            },
        },
    ],
    projects: [
        { name: "chromium", use: { ...devices["Desktop Chrome"] } },
        { name: "mobile", use: { ...devices["Pixel 7"] } },
    ],
});
