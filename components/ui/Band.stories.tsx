// components/ui/Band.stories.tsx
import type { Meta, StoryObj } from "@storybook/react";
import { Band } from "./Band";

const IMAGE = "/storybook-assets/band-demo.svg";

function Copy({ align = "start" }: { align?: "start" | "end" }) {
    return (
        <div style={{ padding: "72px 20px", maxWidth: 520, marginInline: align === "end" ? "auto 0" : undefined }}>
            <h2 style={{ margin: 0 }}>Band title</h2>
            <p style={{ color: "var(--text-2)" }}>
                The picture spans the viewport; every edge touching the page is masked to transparent.
            </p>
        </div>
    );
}

const meta = {
    title: "UI/Band",
    component: Band,
    tags: ["autodocs"],
    parameters: {
        layout: "fullscreen",
        docs: {
            description: {
                component:
                    "Full-bleed image band (neutral, no MUI; CSS in styles/layout/containers.css). The picture (::before) spans the viewport width while the children stay in the page column. `fade` lists the edges masked to transparent (top/bottom by default; left/right above 900px only), so the site background shows through: never a hard edge, never a flat --bg-0. `shade` lays a --bg-0 wash on the copy side for readability (follows the theme); below 900px `mobileShade` (bottom or full) takes over and `mobilePosition` moves the crop. Tuning: --band-fade, --band-fade-side, --band-image-opacity, --band-shade-strength. Rules: docs/seo-layout.md → Image-to-background fade.",
            },
        },
    },
    args: { image: IMAGE, children: <Copy /> },
} satisfies Meta<typeof Band>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Top and bottom faded, no shade. */
export const Default: Story = {};
/** Copy on the left: picture faded towards it (two intersected masks) and a left shade. */
export const CopyLeft: Story = {
    args: { fade: ["top", "bottom", "left"], shade: "left", position: "right center" },
};
/** Copy on the right: the mirror. */
export const CopyRight: Story = {
    args: { fade: ["top", "bottom", "right"], shade: "right", position: "left center", children: <Copy align="end" /> },
};
/** Hero-like: only the bottom fades into the page. */
export const BottomOnly: Story = { args: { fade: ["bottom"], shade: "left" } };
/** Below 900px (narrow the canvas): the copy sits on the picture, with a full radial shade. */
export const MobileFullShade: Story = {
    args: { fade: ["top", "bottom", "left"], shade: "left", mobileShade: "full", mobilePosition: "center" },
};
