// components/content/CoverZoom.stories.tsx
import type { Meta, StoryObj } from "@storybook/react";
import { CoverZoom } from "./CoverZoom";

const cover = (className: string) => (
    // eslint-disable-next-line @next/next/no-img-element -- static Storybook asset
    <img src="/storybook-assets/story-cover.svg" alt="" className={className} />
);

const meta = {
    title: "Content/CoverZoom",
    component: CoverZoom,
    tags: ["autodocs"],
    parameters: {
        docs: {
            description: {
                component:
                    'Cover of an entry whose front matter has an `imageFull`: a real link to that image (no JS, Ctrl/Cmd/Shift or middle click: the browser opens the file). A plain click opens it in the neutral `Dialog` (`size="media"`), fitted to the screen; `Zoom in` (or a click on the image) shows it at its own size, scrolled inside the modal. The image is requested on opening. Close with the cross, Escape or a click outside: the focus returns to the cover without scrolling the page. Labels arrive translated (`entryCover` messages).',
            },
        },
    },
    args: {
        href: "/storybook-assets/story-cover-full.svg",
        alt: "Writing an article",
        labels: { open: "Enlarge the image", dialog: "Enlarged image", zoomIn: "Zoom in", zoomOut: "Fit to screen" },
        children: cover("article__cover"),
    },
} satisfies Meta<typeof CoverZoom>;

export default meta;
type Story = StoryObj<typeof meta>;

export const PortraitImage: Story = {};
/** Front matter `imageFrame: false`: no border, square corners. */
export const WithoutFrame: Story = { args: { children: cover("article__cover article__cover--bare") } };
/** Same ratio as the cover: the modal hugs a landscape image. */
export const LandscapeImage: Story = { args: { href: "/storybook-assets/story-cover.svg" } };
