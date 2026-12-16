import { PATHNAMES } from "../../../i18n/pathnames";
import { lp } from "./locale-path";

/** Served URL of a static logical route in `locale` (`localized("fr", "/sitemap")` -> "/plan-du-site"). */
export function localized(locale: string, href: string): string {
    const entry = (PATHNAMES as Record<string, string | Record<string, string>>)[href];
    if (entry === undefined) throw new Error(`Unknown logical route: ${href}`);
    return lp(locale, typeof entry === "string" ? entry : entry[locale]);
}

/** Served URL of page `n` of a listing page route (`pagePath("es", "/articles/page/[n]", 2)`). */
export function pagePath(locale: string, href: string, n: number): string {
    return localized(locale, href).replace("[n]", String(n));
}
