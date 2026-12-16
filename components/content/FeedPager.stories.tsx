// components/content/FeedPager.stories.tsx
import type { Meta, StoryObj } from "@storybook/react";
import { userEvent, within } from "storybook/test";
import { FeedPager, type FeedPagerProps } from "./FeedPager";

const labels = (page: number, total: number): FeedPagerProps["labels"] => ({
    nav: "Pagination",
    newer: "Newer",
    more: "Load more",
    loading: "Loading...",
    status: `Page ${page} of ${total}`,
    announce: `1 item added, page ${page} of ${total}.${page === total ? " End of the list." : ""}`,
});

// The HTML of a listing page, as FeedPager fetches it (its cards + its own pager).
const nextPageHtml = `<!doctype html><html><body>
<div class="article-feed" data-feed-items="">
  <article class="article-card article-teaser"><div class="article-card__body">
    <h2 class="article-teaser__title"><a href="#older">An older entry, appended in place</a></h2>
    <p class="muted">Its card comes from page 3's own HTML.</p>
  </div></article>
</div>
<nav data-feed-page="3" data-feed-announce="1 item added, page 3 of 3. End of the list.">
  <p data-feed-status="">Page 3 of 3</p>
</nav></body></html>`;

// Replaces fetch for one story (restored afterwards): the real network is never used.
const stubFetch = (reply: () => Promise<Response>) => () => {
    const original = globalThis.fetch;
    globalThis.fetch = reply;
    return () => {
        globalThis.fetch = original;
    };
};

const clickLoadMore = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await userEvent.click(within(canvasElement).getByRole("link", { name: "Load more" }));
};

const meta = {
    title: "Content/FeedPager",
    component: FeedPager,
    tags: ["autodocs"],
    parameters: {
        docs: {
            description: {
                component:
                    "Pager of a paginated collection listing (docs/articles.md → Pagination). Server-rendered as REAL links (`rel=prev` / `rel=next`): without JS, `Load more` opens the next page. With JS, a plain click fetches that page's HTML, appends its cards below, replaces the URL, focuses the first new card and announces it (`role=status`). Labels arrive translated (`pagination` messages).",
            },
        },
    },
    args: { page: 1, newerHref: null, olderHref: "/articles/page/2", labels: labels(1, 3) },
} satisfies Meta<typeof FeedPager>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Page 1: only "Load more". */
export const FirstPage: Story = {};

/** A middle page: both links. */
export const MiddlePage: Story = {
    args: { page: 2, newerHref: "/articles", olderHref: "/articles/page/3", labels: labels(2, 3) },
};

/** The last page: only the newer link. */
export const LastPage: Story = {
    args: { page: 3, newerHref: "/articles/page/2", olderHref: null, labels: labels(3, 3) },
};

/** Loading: the link is busy (`aria-busy`) until the next page answers (here: never). */
export const Busy: Story = {
    args: MiddlePage.args,
    beforeEach: stubFetch(() => new Promise<Response>(() => undefined)),
    play: clickLoadMore,
};

/** After a load more: page 3's card appended, the end reached (no more link). */
export const Appended: Story = {
    // A hash href: the replaceState that follows must not move Storybook's iframe off its URL.
    args: { ...MiddlePage.args, olderHref: "#page-3" },
    beforeEach: stubFetch(() => Promise.resolve(new Response(nextPageHtml, { status: 200 }))),
    play: clickLoadMore,
};
