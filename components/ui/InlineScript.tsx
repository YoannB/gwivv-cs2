"use client";

// An inline script the browser runs synchronously while parsing the server HTML (before the first
// paint), as Next 16 documents it (node_modules/next/dist/docs/01-app/02-guides/
// preventing-flash-before-hydration.md → Extracting a reusable component). next/script
// `beforeInteractive` is not that: in the App Router its inline code is queued in `self.__next_s`
// and runs only once the Next runtime has loaded, i.e. after the first paint and never when the
// bundles are slow. The type is `text/javascript` in the server HTML and `text/plain` on the
// client (suppressHydrationWarning accepts the difference), so React never renders an executable
// <script> (dev warning "Encountered a script tag"), and the script never runs twice.
export function InlineScript({ id, html }: { id: string; html: string }) {
    return (
        <script
            id={id}
            type={typeof window === "undefined" ? "text/javascript" : "text/plain"}
            suppressHydrationWarning
            dangerouslySetInnerHTML={{ __html: html }}
        />
    );
}
