import type { Meta, StoryObj } from "@storybook/react";
import { NextIntlClientProvider } from "next-intl";
import { useState } from "react";
import { StoreContext } from "../../hooks/use-store";
import { createStore } from "../../lib/store";
import messages from "../../messages/en.json";
import { UpdateBanner } from "./UpdateBanner";

const meta = {
    title: "Layout/UpdateBanner",
    component: UpdateBanner,
    tags: ["autodocs"],
    parameters: {
        docs: {
            story: { inline: false, height: "320px" },
            description: {
                component:
                    "Notice shown in a tab left open when another deploy is published (`UPDATE_NOTICE` in `constants/site.ts`; docs/architecture.md, Update notice). `banner`: a bar that cannot be closed and does not block the page. `blocking`: a dialog only its button leaves, replaced by the bar while an input is dirty or an AI call runs. Nothing shows during a game (`useUpdateHold`).",
            },
        },
    },
    decorators: [
        (Story) => {
            const [store] = useState(() =>
                createStore({ availableUpdate: { deployId: "next", module: null, retried: false } }),
            );
            return (
                <NextIntlClientProvider locale="en" messages={messages} timeZone="UTC">
                    <StoreContext.Provider value={store}>
                        <Story />
                    </StoreContext.Provider>
                </NextIntlClientProvider>
            );
        },
    ],
} satisfies Meta<typeof UpdateBanner>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Banner: Story = { args: { mode: "banner" } };
export const Blocking: Story = { args: { mode: "blocking" } };
