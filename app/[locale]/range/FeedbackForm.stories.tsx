import { Button } from "@/components/ui";
import { feedbackPrefill, type FeedbackValues } from "@/lib/range-feedback";
import messages from "@/messages/en.json";
import type { Meta, StoryObj } from "@storybook/react";
import { NextIntlClientProvider } from "next-intl";
import { useState, type ComponentProps, type ComponentType } from "react";
import { FeedbackForm, type FeedbackLabels } from "./FeedbackForm";

// The Sage Range feedback form (host side of /range), in each of its states. The transport is
// stubbed: nothing is posted from Storybook.
const labels = messages.range.feedback as FeedbackLabels;
const levels = messages.range.game.difficulty;
const initial: FeedbackValues = feedbackPrefill({ screen: "results", difficulty: "regular", sensitivity: 1.25 }, "en");

const withIntl = (Story: ComponentType) => (
    <NextIntlClientProvider locale="en" messages={messages}>
        <Story />
    </NextIntlClientProvider>
);

/** Opens on click, so the Docs page never stacks several dialogs. */
function Demo(props: Omit<ComponentProps<typeof FeedbackForm>, "open" | "onClose">) {
    const [open, setOpen] = useState(false);
    return (
        <>
            <Button variant="secondary" onClick={() => setOpen(true)}>
                Open the feedback form
            </Button>
            <FeedbackForm {...props} open={open} onClose={() => setOpen(false)} />
        </>
    );
}

const meta = {
    title: "Range/FeedbackForm",
    component: Demo,
    tags: ["autodocs"],
    decorators: [withIntl],
    parameters: {
        docs: {
            description: {
                component:
                    "Anonymous Sage Range feedback (Netlify Forms). Prefilled from the game: level and CS2 sensitivity. Felt sensitivity or a message enables Send; the honeypot is off-screen and out of the accessibility tree.",
            },
        },
    },
    args: { labels, levels, initial, send: async (): Promise<boolean> => true },
} satisfies Meta<typeof Demo>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Prefilled, nothing chosen yet: Send is disabled. */
export const Prefilled: Story = {};

/** Filled in: Send is enabled; the stub accepts the feedback (thank-you state). */
export const Filled: Story = {
    args: { initial: { ...initial, feel: "fast", message: "Flicks feel a little fast on Elite." } },
};

/** While the POST is on its way: Send is busy and keeps the focus. */
export const Sending: Story = {
    args: { initial: { ...initial, feel: "right" }, initialStatus: "sending", send: () => new Promise(() => {}) },
};

/** Thank-you state after a successful send. */
export const Sent: Story = { args: { initialStatus: "sent" } };

/** Netlify refused the POST or the network failed: the error shows and the form can be sent again. */
export const SendError: Story = {
    args: { initial: { ...initial, feel: "slow" }, initialStatus: "error", send: async () => false },
};
