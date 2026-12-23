// Pure module (no fs, no next-intl): parsing and indexing of the Markdown entries of a collection
// stored as content/<collection>/<id>/<locale>.md (the articles: content/articles/). The IO side lives in lib/articles/source.ts.
// Fail-fast: an invalid file throws at build time with its path, never a silently missing page.
import { readFrontMatter } from "../frontmatter";

export interface Article {
    id: string;
    locale: string;
    slug: string;
    title: string;
    description: string;
    // ISO calendar date (YYYY-MM-DD), kept as a string: formatting goes through next-intl.
    date: string;
    // Site-absolute public path (e.g. /articles/<id>/cover.svg), optional.
    image?: string;
    // Site-absolute path of the image the entry page's cover opens in a modal (any ratio, unlike the
    // cropped cover), optional. Only with `image`.
    imageFull?: string;
    // Front-matter `imageFrame` (only when set): false drops the border and rounded corners of the
    // entry page's cover. Absent = framed.
    imageFrame?: boolean;
    // Front-matter `archived` (only when set): true/false overrides the collection's archiveBefore
    // rule for this translation (lib/articles/status.ts).
    archived?: boolean;
    // Front-matter fields Axons does not know (anything but the RESERVED_FIELDS), copied as YAML
    // parsed them, not validated: narrowing them is the derived site's job. Absent when there is none.
    extra?: Readonly<Record<string, unknown>>;
    body: string;
}

// One article = its translations, keyed by locale.
export interface ArticleEntry {
    id: string;
    translations: Record<string, Article>;
}

export interface ArticleFile {
    id: string;
    locale: string;
    raw: string;
    // Collection folder (e.g. "articles"), only used to name the file in errors.
    collection?: string;
}

// A listed article in a given locale: `isFallback` = shown in another language because the
// visited locale has no translation (the link then points to the original's own URL).
export interface ListedArticle {
    article: Article;
    isFallback: boolean;
}

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
// Front-matter keys Axons reads itself; every other key lands in `Article.extra`.
const RESERVED_FIELDS: readonly string[] = [
    "title",
    "slug",
    "date",
    "description",
    "image",
    "imageFull",
    "imageFrame",
    "archived",
];

function fail(file: string, message: string): never {
    throw new Error(`Article ${file}: ${message}`);
}

function requiredString(data: Record<string, unknown>, key: string, file: string): string {
    const value = data[key];
    if (typeof value !== "string" || !value.trim()) fail(file, `field "${key}" required (non-empty text).`);
    return value.trim();
}

// Optional site-absolute path of a file in public/.
function optionalPath(data: Record<string, unknown>, key: string, file: string): string | undefined {
    if (data[key] === undefined) return undefined;
    const value = requiredString(data, key, file);
    if (!value.startsWith("/")) fail(file, `${key} "${value}" must be an absolute site path (/...).`);
    return value;
}

function optionalBoolean(data: Record<string, unknown>, key: string, file: string): boolean | undefined {
    const value = data[key];
    if (value !== undefined && typeof value !== "boolean")
        fail(file, `field "${key}" must be true or false (got ${JSON.stringify(value)}).`);
    return value;
}

export function isValidIsoDate(value: string): boolean {
    if (!ISO_DATE.test(value)) return false;
    const date = new Date(`${value}T00:00:00Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function parseArticleFile({ id, locale, raw, collection }: ArticleFile): Article {
    const file = collection ? `${collection}/${id}/${locale}.md` : `${id}/${locale}.md`;
    if (!SLUG.test(id)) fail(file, `invalid folder id (expected: ${SLUG.source}).`);
    const { data: fields, body } = readFrontMatter(raw, `Article ${file}`);

    const slug = requiredString(fields, "slug", file);
    if (!SLUG.test(slug)) fail(file, `invalid slug "${slug}" (expected: ${SLUG.source}).`);
    const date = requiredString(fields, "date", file);
    if (!isValidIsoDate(date)) fail(file, `invalid date "${date}" (expected: YYYY-MM-DD, quoted or not).`);

    const image = optionalPath(fields, "image", file);
    const imageFull = optionalPath(fields, "imageFull", file);
    if (imageFull && !image) fail(file, 'field "imageFull" requires "image" (the cover that opens it).');
    const imageFrame = optionalBoolean(fields, "imageFrame", file);
    const archived = optionalBoolean(fields, "archived", file);
    if (!body) fail(file, "empty Markdown body.");
    const extraEntries = Object.entries(fields).filter(([key]) => !RESERVED_FIELDS.includes(key));

    return {
        id,
        locale,
        slug,
        title: requiredString(fields, "title", file),
        description: requiredString(fields, "description", file),
        date,
        ...(image ? { image } : {}),
        ...(imageFull ? { imageFull } : {}),
        ...(imageFrame === undefined ? {} : { imageFrame }),
        ...(archived === undefined ? {} : { archived }),
        ...(extraEntries.length ? { extra: Object.fromEntries(extraEntries) } : {}),
        body,
    };
}

// Builds the catalog from every file. Files of a locale that is not served are ignored (a
// single-language site keeps the other translations in the repo without publishing them); an
// article with no served translation is dropped. A slug must be unique within a locale.
// Sorted newest first (latest translation date), then by id for a stable order.
export function buildCatalog(files: ArticleFile[], served: readonly string[]): ArticleEntry[] {
    const byId = new Map<string, ArticleEntry>();
    const slugOwners = new Map<string, string>();

    for (const file of files) {
        if (!served.includes(file.locale)) continue;
        const article = parseArticleFile(file);
        const key = `${article.locale}:${article.slug}`;
        const owner = slugOwners.get(key);
        if (owner) {
            const where = `${article.id}/${article.locale}.md`;
            fail(
                file.collection ? `${file.collection}/${where}` : where,
                `slug "${article.slug}" already used by "${owner}".`,
            );
        }
        slugOwners.set(key, article.id);
        const entry = byId.get(article.id) ?? { id: article.id, translations: {} };
        entry.translations[article.locale] = article;
        byId.set(article.id, entry);
    }

    // Latest date among the translations: independent of the file reading order.
    const dateOf = (entry: ArticleEntry) =>
        Object.values(entry.translations)
            .map((a) => a.date)
            .sort()
            .at(-1) as string;
    return [...byId.values()].sort((a, b) => dateOf(b).localeCompare(dateOf(a)) || a.id.localeCompare(b.id));
}

// The translation shown in `locale`: the locale itself, else the default locale, else the
// first served locale that has one. `served` order = display order (NEXT_PUBLIC_LOCALES).
export function resolveTranslation(
    entry: ArticleEntry,
    locale: string,
    defaultLocale: string,
    served: readonly string[],
): ListedArticle {
    const own = entry.translations[locale];
    if (own) return { article: own, isFallback: false };
    const fallbackLocale = [defaultLocale, ...served].find((l) => entry.translations[l]) as string;
    return { article: entry.translations[fallbackLocale], isFallback: true };
}

// Listing of `locale`, newest first; `limit` keeps the N most recent (the "latest" block).
export function listArticles(
    catalog: ArticleEntry[],
    locale: string,
    defaultLocale: string,
    served: readonly string[],
    limit?: number,
): ListedArticle[] {
    const listed = catalog.map((entry) => resolveTranslation(entry, locale, defaultLocale, served));
    return limit === undefined ? listed : listed.slice(0, limit);
}

export function findArticle(catalog: ArticleEntry[], locale: string, slug: string): ArticleEntry | undefined {
    return catalog.find((entry) => entry.translations[locale]?.slug === slug);
}
