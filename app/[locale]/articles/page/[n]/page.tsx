import { collectionListingPage } from "@/components/content/CollectionPages";

// Page N >= 2 of the articles listing (components/content/CollectionPages.tsx, docs/articles.md →
// Pagination). Page 1 is app/[locale]/articles/page.tsx; "/page/1" is a 308 (middleware.ts).
const page = collectionListingPage("articles");

export const generateMetadata = page.generateMetadata;
export default page.Page;
