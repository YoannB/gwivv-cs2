import { ArticleBody } from "@/components/content/ArticleBody";
import { ArticleFeed } from "@/components/content/ArticleFeed";
import { badgesFor, EntryBadges } from "@/components/content/EntryBadges";
import { EntryComments } from "@/components/content/EntryComments";
import { CoverZoom } from "@/components/content/CoverZoom";
import { StaticPage } from "@/components/content/StaticPage";
import { FeedPager } from "@/components/content/FeedPager";
import {
    collectionComments,
    collectionPageSize,
    collectionRules,
    COMMENTS,
    getCollection,
    SITE_NAME,
} from "@/constants/site";
import { getPathname } from "@/i18n/routing";
import { cn } from "@/lib/cn";
import { collectionToday, getEntries, getEntry } from "@/lib/articles/source";
import type { CollectionConfig } from "@/lib/articles/collections";
import { paginate, parsePageParam } from "@/lib/articles/pagination";
import { entryStatus } from "@/lib/articles/status";
import { disqusThreadConfig } from "@/lib/comments";
import { SERVER_ENV } from "@/lib/env-server";
import {
    articleJsonLd,
    articleMetadata,
    entryUrl,
    listingPageMetadata,
    listingPagePath,
    pageMetadata,
    type EntryHref,
    type LogicalHref,
    type PageHref,
} from "@/lib/seo";
import { getFormatter, getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";

// Page factories of a Markdown collection (the articles, "reminders"…). Next routes are
// files, so each collection keeps page files that only delegate here (see the articles ones):
//   app/[locale]/<route>/page.tsx          → collectionListing("<id>"): generateMetadata + Page
//   app/[locale]/<route>/page/[n]/page.tsx → collectionListingPage("<id>") (optional: pagination)
//   app/[locale]/<route>/[slug]/page.tsx   → collectionEntry("<id>"): generateMetadata + Page
// A disabled collection answers notFound() everywhere. docs/articles.md.
//
// No generateStaticParams on the entry route, on purpose: every route under [locale] renders on
// demand (the root layout resolves the locale per request), so it never prerendered anything, and
// when a served locale has no entry Next then classified the route as SSG and every entry page
// failed at run time (500, DYNAMIC_SERVER_USAGE). Unknown slugs hit notFound() in the page.

type LocaleParams = Promise<{ locale: string }>;
type EntryParams = Promise<{ locale: string; slug: string }>;
type PageParams = Promise<{ locale: string; n: string }>;

// Page `page` of a listing, or null when out of range. Without `pageHref` the collection is not
// paginated: page 1 holds every entry, as before. COLLECTION_PAGE_SIZE (tests only) wins.
function listingSlice(collection: CollectionConfig, locale: string, page: number) {
    const items = getEntries(collection.id, locale);
    const size = collection.pageHref
        ? (SERVER_ENV.collectionPageSize ?? collectionPageSize(collection))
        : Math.max(1, items.length);
    return paginate(items, page, size);
}

// Listing page factory shared by page 1 (the listing route) and page N >= 2 (its page route).
function listing(collection: CollectionConfig) {
    const href = collection.href as LogicalHref;
    const pageHref = collection.pageHref as PageHref | undefined;

    async function metadata(locale: string, page: number) {
        if (!collection.enabled) notFound();
        const t = await getTranslations({ locale, namespace: collection.namespace });
        if (page === 1) return pageMetadata({ title: t("title"), description: t("intro"), href, locale });
        const slice = pageHref ? listingSlice(collection, locale, page) : null;
        if (!pageHref || !slice) notFound();
        const tp = await getTranslations({ locale, namespace: "pagination" });
        return listingPageMetadata({
            title: tp("pageTitle", { title: t("title"), page }),
            listingTitle: t("title"),
            description: tp("pageDescription", { intro: t("intro"), page, total: slice.total }),
            href,
            pageHref,
            page,
            locale,
        });
    }

    // Entries missing in this locale are listed in their fallback language, linking to their own URL.
    async function render(locale: string, page: number) {
        if (!collection.enabled) notFound();
        const slice = listingSlice(collection, locale, page);
        if (!slice) notFound();
        const t = await getTranslations({ locale, namespace: collection.namespace });
        const ts = await getTranslations({ locale, namespace: "showcase" });
        const tp = await getTranslations({ locale, namespace: "pagination" });
        const path = (n: number) => listingPagePath(href, pageHref, locale, n);
        const listingCrumb = { label: t("title"), href: getPathname({ locale, href }) };
        const pageLabel = tp("status", { page: slice.page, total: slice.total });
        const pager =
            slice.total > 1 ? (
                <FeedPager
                    page={slice.page}
                    newerHref={slice.prev ? path(slice.prev) : null}
                    olderHref={slice.next ? path(slice.next) : null}
                    labels={{
                        nav: tp("nav"),
                        newer: tp("newer"),
                        more: tp("more"),
                        loading: tp("loading"),
                        status: pageLabel,
                        announce: [
                            tp("added", { count: slice.items.length, page: slice.page, total: slice.total }),
                            slice.next ? "" : tp("end"),
                        ]
                            .filter(Boolean)
                            .join(" "),
                    }}
                />
            ) : null;
        return (
            <StaticPage
                title={page === 1 ? t("title") : tp("pageTitle", { title: t("title"), page })}
                intro={t("intro")}
                crumbs={[
                    { label: ts("bcHome"), href: getPathname({ locale, href: "/" }) },
                    page === 1 ? { label: t("title") } : listingCrumb,
                    ...(page === 1 ? [] : [{ label: pageLabel }]),
                ]}
                body={
                    slice.items.length ? (
                        <>
                            <ArticleFeed items={slice.items} locale={locale} collection={collection.id} feedItems />
                            {pager}
                        </>
                    ) : (
                        <p>{t("empty")}</p>
                    )
                }
            />
        );
    }

    return { metadata, render };
}

// The listing route (page 1).
export function collectionListing(id: string) {
    const { metadata, render } = listing(getCollection(id));
    const generateMetadata = async ({ params }: { params: LocaleParams }) => metadata((await params).locale, 1);
    const Page = async ({ params }: { params: LocaleParams }) => render((await params).locale, 1);
    return { generateMetadata, Page };
}

// The listing's page route ("/<listing>/page/[n]", N >= 2). Rendered on demand like the listing (no
// generateStaticParams: the "New" badges are computed per request). A non-canonical number ("0",
// "02", "abc"), "1" (middleware.ts answers it with a 308) or a page past the last one hits
// notFound(): a real 404 (+ noindex), like every notFound() under [locale]: nothing streams before
// the page (no loading.tsx, no Suspense above it). docs/articles.md → Pagination.
export function collectionListingPage(id: string) {
    const { metadata, render } = listing(getCollection(id));
    async function pageOf(params: PageParams) {
        const { locale, n } = await params;
        const page = parsePageParam(n);
        if (page === null) notFound();
        return { locale, page };
    }
    async function generateMetadata({ params }: { params: PageParams }) {
        const { locale, page } = await pageOf(params);
        return metadata(locale, page);
    }
    async function Page({ params }: { params: PageParams }) {
        const { locale, page } = await pageOf(params);
        return render(locale, page);
    }
    return { generateMetadata, Page };
}

export function collectionEntry(id: string) {
    const collection = getCollection(id);
    const href = collection.href as LogicalHref;
    const itemHref = collection.itemHref as EntryHref;

    // One page per translation, under its locale's slug; any other slug hits notFound().
    async function generateMetadata({ params }: { params: EntryParams }) {
        const { locale, slug } = await params;
        const entry = collection.enabled ? getEntry(collection.id, locale, slug) : undefined;
        if (!entry) notFound();
        return articleMetadata(entry, locale, itemHref);
    }

    async function Page({ params }: { params: EntryParams }) {
        const { locale, slug } = await params;
        const entry = collection.enabled ? getEntry(collection.id, locale, slug) : undefined;
        if (!entry) notFound();
        const article = entry.translations[locale];
        const t = await getTranslations({ locale, namespace: collection.namespace });
        const ts = await getTranslations({ locale, namespace: "showcase" });
        const format = await getFormatter({ locale });
        const published = format.dateTime(new Date(`${article.date}T00:00:00Z`), {
            dateStyle: "long",
            timeZone: "UTC",
        });
        const tb = await getTranslations({ locale, namespace: "entryStatus" });
        const tc = await getTranslations({ locale, namespace: "entryCover" });
        const status = entryStatus(article, collectionRules(collection), await collectionToday(locale));
        const badges = badgesFor(status, { new: tb("new"), archive: tb("archive") });
        const jsonLd = articleJsonLd(entry, locale, SITE_NAME, { itemHref, schemaType: collection.schemaType });
        // Comments: only under a NON-archived entry of a collection that has them (docs/articles.md
        // → Comments). One thread per translation, keyed by collection/entry id/locale, not by URL.
        const comments =
            COMMENTS && collectionComments(collection) && !status.isArchived
                ? {
                      shortname: COMMENTS.shortname,
                      config: disqusThreadConfig({
                          collection: collection.id,
                          entryId: entry.id,
                          locale,
                          url: entryUrl(itemHref, locale, article.slug),
                          title: article.title,
                      }),
                  }
                : null;

        const cover = article.image ? (
            // eslint-disable-next-line @next/next/no-img-element -- static public asset of unknown size
            <img
                src={article.image}
                alt=""
                className={cn("article__cover", article.imageFrame === false && "article__cover--bare")}
            />
        ) : null;

        return (
            <>
                <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd }} />
                <StaticPage
                    title={article.title}
                    intro={article.description}
                    crumbs={[
                        { label: ts("bcHome"), href: getPathname({ locale, href: "/" }) },
                        { label: t("title"), href: getPathname({ locale, href }) },
                        { label: article.title },
                    ]}
                    body={
                        <>
                            <article className="article">
                                {/* The meta row: date + status badges (plain spans, EntryBadges). */}
                                <div className="article__meta muted">
                                    <time dateTime={article.date}>{t("publishedOn", { date: published })}</time>
                                    <EntryBadges badges={badges} />
                                </div>
                                {status.isArchived ? (
                                    <p className="article__archive-notice">{tb("archiveNotice")}</p>
                                ) : null}
                                {article.imageFull ? (
                                    <CoverZoom
                                        href={article.imageFull}
                                        alt={article.title}
                                        labels={{
                                            open: tc("open"),
                                            dialog: tc("dialog"),
                                            zoomIn: tc("zoomIn"),
                                            zoomOut: tc("zoomOut"),
                                        }}
                                    >
                                        {cover}
                                    </CoverZoom>
                                ) : (
                                    cover
                                )}
                                <ArticleBody markdown={article.body} />
                            </article>
                            {comments ? (
                                <EntryComments shortname={comments.shortname} config={comments.config} />
                            ) : null}
                        </>
                    }
                />
            </>
        );
    }

    return { generateMetadata, Page };
}
