import { AdSlot, Container } from "@/components/ui";
import { AD_SIZES, ADVERTISING_LAYOUT, PAGE_WIDTH } from "@/constants/site";
import type { ReactNode } from "react";

// Page wrapper: left ad rail (160x600) + content (<=1280px) + right ad rail (160x600).
// AdSlot is a Client Component; only primitives are passed here (w, h, label),
// so it is serializable. In production, AdSlot renders null until real tags exist.
// Single decision point of the page column, on build-inlined constants only (server and client
// agree). Without ADVERTISING_LAYOUT there are no rails and no reserved width, and PAGE_WIDTH
// picks the column: page-shell--default (exactly the rails layout's center column: 912px, centered, above 1280px) or
// page-shell--wide (1280px; scopes the wide-only centering fixes). Derived sites choose with these
// settings, never by bypassing PageShell in their pages (docs/seo-layout.md → Container & rails
// discipline).
export function PageShell({ children }: { children: ReactNode }) {
    if (!ADVERTISING_LAYOUT) {
        const width = PAGE_WIDTH === "wide" ? "page-shell--wide" : "page-shell--default";
        return <Container className={width}>{children}</Container>;
    }
    const { verticalLeft: vl, verticalRight: vr } = AD_SIZES;
    return (
        <div className="page-shell">
            <aside className="page-shell__rail page-shell__rail--left">
                <AdSlot w={vl.w} h={vl.h} label="rail-left" />
            </aside>
            <Container>{children}</Container>
            <aside className="page-shell__rail page-shell__rail--right">
                <AdSlot w={vr.w} h={vr.h} label="rail-right" />
            </aside>
        </div>
    );
}
