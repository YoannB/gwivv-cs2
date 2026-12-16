// middleware.ts — next-intl locale routing, active in production.
// Next 16 recommends proxy.ts, but the Netlify adapter does not support that convention yet:
// middleware.ts is kept (the build-time deprecation warning is expected) and
// proxy.ts.disabled stays parked with the same matcher. Switch the day the adapter
// supports proxy: rename proxy.ts.disabled -> proxy.ts and delete this file.
// See docs/architecture.md (i18n/middleware/proxy divergence).
import createMiddleware from "next-intl/middleware";
import { NextResponse, type NextRequest } from "next/server";
import { PATHNAMES } from "./i18n/pathnames";
import { routing } from "./i18n/routing";
import { firstPageRedirect, pageSegments } from "./lib/articles/pagination";

const intl = createMiddleware(routing);
const PAGE_SEGMENTS = pageSegments(PATHNAMES);

// A listing's "/page/1" is its page 1: a real 308 to the listing, answered here because a
// redirect() in the page would only run once the page renders (and would degrade to a client-side
// redirect, HTTP 200, the day a loading.tsx or a Suspense boundary streams first).
// docs/articles.md → Pagination.
export default function middleware(request: NextRequest) {
    const target = firstPageRedirect(request.nextUrl.pathname, PAGE_SEGMENTS);
    if (target === null) return intl(request);
    const url = request.nextUrl.clone();
    url.pathname = target;
    return NextResponse.redirect(url, 308);
}

export const config = {
    // Same matcher as proxy.ts: excludes API, tRPC, _next, _vercel and
    // paths containing a dot (assets, the app/icon.svg favicon). Adapt it if the app has routes
    // with a dot. The social images (/og/<locale>/….png, app/og/) rely on the dot rule to stay
    // unlocalized.
    matcher: "/((?!api|trpc|_next|_vercel|.*\\..*).*)",
};
