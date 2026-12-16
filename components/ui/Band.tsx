// components/ui/Band.tsx — full-bleed image band (docs/seo-layout.md → Image-to-background fade)
import { cn } from "@/lib/cn";
import { validateBackgroundPosition, validateImagePath } from "@/lib/flags";
import type { CSSProperties } from "react";
import type { AppBandProps } from "./types";

// A <section> whose picture (::before) spans the whole viewport width while its children stay in
// the page column. The picture never ends on a hard edge: every edge in `fade` is masked to
// transparent, so the fixed site background shows through (never faded into a flat --bg-0). The
// optional shade (::after, from --bg-0, so it follows the theme) keeps the copy readable. Below
// 900px the horizontal fades are dropped and the shade becomes vertical. Plain CSS in
// styles/layout/containers.css, tuned by custom properties (--band-fade, --band-fade-side,
// --band-image-opacity, --band-shade-strength, --band-shade-mid). Server-safe: no state, no effect.
export function Band({
    image,
    position = "center",
    mobilePosition,
    fade = ["top", "bottom"],
    shade = "none",
    mobileShade,
    id,
    className,
    ariaLabelledby,
    children,
}: AppBandProps) {
    const src = validateImagePath(image, "Band image");
    const mobile = mobileShade ?? (shade === "none" ? "none" : "bottom");
    const style = {
        "--band-image": `url("${src}")`,
        "--band-position": validateBackgroundPosition(position, "Band position"),
        "--band-position-mobile": validateBackgroundPosition(mobilePosition ?? position, "Band mobilePosition"),
    } as CSSProperties;
    return (
        <section
            id={id}
            aria-labelledby={ariaLabelledby}
            className={cn(
                "band",
                ...fade.map((edge) => `band--fade-${edge}`),
                `band--shade-${shade}`,
                `band--mobile-shade-${mobile}`,
                className,
            )}
            style={style}
        >
            {children}
        </section>
    );
}
