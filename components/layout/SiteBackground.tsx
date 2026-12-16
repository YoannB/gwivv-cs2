import { ADVERTISING_LAYOUT, PAGE_WIDTH, SITE_BACKGROUND } from "@/constants/site";
import { cn } from "@/lib/cn";
import { isSiteBackgroundOn } from "@/lib/flags";
import type { CSSProperties } from "react";

// Fixed site background of the wide page mode (docs/seo-layout.md → Site background), rendered
// once by the segment layout so it covers every page. A decorative layer behind the content
// (position: fixed, z-index: -1; not background-attachment: fixed, which iOS Safari ignores).
// The paths reach CSS as custom properties; styles/base.css picks the variant with aspect-ratio
// media queries, so only the matching image is downloaded. Build-inlined constants only: the
// server and the client render the same markup (no hydration mismatch), and a fixed layer takes
// no room (no CLS). Without `light`, [data-theme="light"] hides it (set by the boot script before
// the first paint, so no flash).
export function SiteBackground() {
    if (!isSiteBackgroundOn(ADVERTISING_LAYOUT, PAGE_WIDTH, SITE_BACKGROUND)) return null;
    const bg = SITE_BACKGROUND;
    const style: Record<string, string> = { "--site-bg-default": `url("${bg.default}")` };
    if (bg.wide) style["--site-bg-wide"] = `url("${bg.wide}")`;
    if (bg.portrait) style["--site-bg-portrait"] = `url("${bg.portrait}")`;
    if (bg.portraitPosition) style["--site-bg-portrait-position"] = bg.portraitPosition;
    return (
        <div
            className={cn("site-bg", !bg.light && "site-bg--dark-only")}
            aria-hidden="true"
            style={style as CSSProperties}
        />
    );
}
