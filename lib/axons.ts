// The Axons release this code runs, and where it comes from. Engine-owned: each Axons release
// updates AXONS_VERSION together with package.json, and a derived site receives it by merge. A
// site NEVER edits this file (its own version is its package.json `version`), so the merge never
// conflicts. Read by app/version.json, the root metadata (generator) and the footer credit.
// docs/architecture.md → Versions.
export const AXONS_VERSION = "0.31.0";
/** The Axons repository (a site's own repository is GITHUB_URL in constants/site.ts). */
export const AXONS_URL = "https://github.com/YoannB/axons";
