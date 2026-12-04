// components/ui/material/Breadcrumb.tsx
"use client";
import MuiBreadcrumb from "@mui/material/Breadcrumbs";
import Link from "next/link";
import type { AppBreadcrumbItem } from "../types";
// `ariaLabel`: the localized name of the breadcrumb landmark (the neutral wrapper reads it from messages).
export function Breadcrumb({ items, ariaLabel }: { items: AppBreadcrumbItem[]; ariaLabel: string }) {
    return (
        <MuiBreadcrumb separator="/" aria-label={ariaLabel}>
            {items.map((it, i) =>
                it.href && i < items.length - 1 ? (
                    <Link key={i} href={it.href} className="bc-link">
                        {it.label}
                    </Link>
                ) : (
                    <span key={i} aria-current={i === items.length - 1 ? "page" : undefined}>
                        {it.label}
                    </span>
                ),
            )}
        </MuiBreadcrumb>
    );
}
