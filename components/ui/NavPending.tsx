"use client";
import { cn } from "@/lib/cn";
import { useLinkStatus } from "next/link";

// Client navigation feedback (docs/seo-layout.md → Pre-hydration splash → Navigation). Place it inside
// a link (next/link or the next-intl Link, which renders one): while that link's navigation is
// pending, a thin bar shows under the sticky header (`.nav-pending`, styles/ui/loader.css). Pages
// under [locale] have no loading.tsx (it would turn every 404 into a 200): the current page stays
// on screen until the next one is ready, and this bar is the only loading signal. Decorative
// (aria-hidden): the page change itself is what assistive tech reports.
export function NavPending() {
    const { pending } = useLinkStatus();
    return <span aria-hidden="true" className={cn("nav-pending", pending && "is-pending")} />;
}
