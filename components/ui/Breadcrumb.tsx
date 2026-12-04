// components/ui/Breadcrumb.tsx
"use client";
import { Breadcrumb as MuiBreadcrumb } from "./material/Breadcrumb";
import type { AppBreadcrumbItem } from "./types";
import { useTranslations } from "next-intl";

export function Breadcrumb({ items }: { items: AppBreadcrumbItem[] }) {
    const t = useTranslations("nav");
    return <MuiBreadcrumb items={items} ariaLabel={t("breadcrumbLabel")} />;
}
