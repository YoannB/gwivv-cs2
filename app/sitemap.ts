import { COLLECTIONS, HIDDEN_HREFS, SITE_URL } from "@/constants/site";
import { staticHrefs } from "@/i18n/pathnames";
import { getPathname, routing } from "@/i18n/routing";
import { getCollectionCatalog } from "@/lib/articles/source";
import { entryPath, newestEntryDate, type EntryHref, type LogicalHref } from "@/lib/seo";
import type { MetadataRoute } from "next";

// Every static route of routing.pathnames, minus the routes of disabled collections.
const HREFS: LogicalHref[] = staticHrefs(routing.pathnames).filter((href) => !HIDDEN_HREFS.includes(href));
const ENABLED = COLLECTIONS.filter((c) => c.enabled);

const toDate = (iso: string) => new Date(`${iso}T00:00:00Z`);

export default function sitemap(): MetadataRoute.Sitemap {
    const catalogs = ENABLED.map((collection) => ({ collection, catalog: getCollectionCatalog(collection.id) }));
    // The home and each listing change when an entry is published: they carry their newest entry's
    // date. Other static pages carry no lastModified (no reliable date beats a false one; the build
    // date would change on every deploy).
    const changed = new Map<string, string | undefined>([
        ["/", newestEntryDate(catalogs.flatMap((c) => c.catalog))],
        ...catalogs.map(({ collection, catalog }) => [collection.href, newestEntryDate(catalog)] as const),
    ]);
    const pages = HREFS.flatMap((href) => {
        const date = changed.get(href);
        return routing.locales.map((locale) => ({
            url: new URL(getPathname({ locale, href }), SITE_URL).toString(),
            ...(date ? { lastModified: toDate(date) } : {}),
            changeFrequency: changed.has(href) ? ("weekly" as const) : ("monthly" as const),
            priority: href === "/" ? 1 : 0.6,
        }));
    });
    // One entry per translation of every enabled collection (served locales only), dated by its
    // front matter. The articles come first (declaration order).
    const entries = catalogs.flatMap(({ collection, catalog }) =>
        catalog.flatMap((entry) =>
            Object.values(entry.translations).map((article) => ({
                url: new URL(
                    entryPath(collection.itemHref as EntryHref, article.locale, article.slug),
                    SITE_URL,
                ).toString(),
                lastModified: toDate(article.date),
                changeFrequency: "yearly" as const,
                priority: 0.7,
            })),
        ),
    );
    return [...pages, ...entries];
}
