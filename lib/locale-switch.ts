// Pure: where the language switcher goes for a given logical pathname (next-intl `usePathname`).
// Static routes keep their logical key (routing translates it). A dynamic route ending with
// `/[param]` (e.g. "/articles/[slug]") has a different param per locale (translated slug): it is
// read from the page's own hreflang alternate for the target locale (`<link rel="alternate">`,
// emitted by generateMetadata, single source of truth). No alternate => the page does not
// exist in that locale: go to the parent route (e.g. the article listing) instead of a 404.
// Exception: a listing page route ending with `/[n]` (docs/articles.md → Pagination) keeps the page
// number of the current URL (`currentPath`): the number is the same in every locale, and after a
// "load more" the URL (replaceState) is ahead of the alternates written in <head> for the first page.
import { PAGE_PARAM } from "./articles/pagination";

export interface SwitchTarget {
    pathname: string;
    params?: Record<string, string>;
}

const TRAILING_PARAM = /^(.*)\/\[([^\]/]+)\]$/;

export function switchTarget(pathname: string, alternateHref: string | null, currentPath = ""): SwitchTarget {
    if (!pathname.includes("[")) return { pathname };
    const match = TRAILING_PARAM.exec(pathname);
    if (!match) return { pathname: "/" };
    const [, parent, param] = match;
    if (param === PAGE_PARAM) {
        const n = currentPath.split("/").filter(Boolean).pop();
        // No number (never expected): the listing itself, i.e. without the page segment.
        return n ? { pathname, params: { [param]: n } } : { pathname: parent.replace(/\/[^/]*$/, "") || "/" };
    }
    const segment = alternateHref ? new URL(alternateHref, "http://localhost").pathname.split("/").pop() : "";
    if (!segment) return { pathname: parent || "/" };
    return { pathname, params: { [param]: decodeURIComponent(segment) } };
}
