import { MODULES, SITE_VERSION } from "@/constants/site";
import { AXONS_VERSION } from "@/lib/axons";
import { DEPLOY_ID } from "@/lib/deploy-id";
import { moduleVersions } from "@/lib/update-check";
import { NextResponse } from "next/server";

// GET /version.json: what the published deploy runs. Every value is inlined at build time
// (next.config.ts), so it describes the build that answers. Never cached, neither by the browser
// nor by the CDN: a new deploy or a rollback shows at once (docs/architecture.md → Versions).
export const dynamic = "force-dynamic";

export function GET() {
    return NextResponse.json(
        { deployId: DEPLOY_ID, site: SITE_VERSION, axons: AXONS_VERSION, modules: moduleVersions(MODULES) },
        { headers: { "Cache-Control": "no-store" } },
    );
}
