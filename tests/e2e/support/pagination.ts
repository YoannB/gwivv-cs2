// Page size of every collection listing while the E2E server runs (COLLECTION_PAGE_SIZE, server-only,
// tests only: lib/env-server.ts). The demo ships 2 articles, so 1 entry per page gives a real
// 2-page listing (docs/articles.md → Pagination). playwright.config.ts passes it to the server.
export const E2E_PAGE_SIZE = 1;
