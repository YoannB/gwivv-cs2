import type { Preview } from "@storybook/react";
import { useEffect } from "react";
import "../app/globals.css";
import { StorybookProviders } from "../components/ui/material/StorybookProviders";
import { JS_CLASS } from "../lib/boot-script";

/**
 * Parity with the application: the theme lives on documentElement
 * (see docs/react-effects.md: "documentElement.dataset.theme"), not on an
 * inner <div>. Reason: MuiDialog / Snackbar / Menu / Tooltip render in a
 * portal attached to <body>, outside any <div> subtree: with data-theme on a
 * decorator div they would inherit :root = dark and stay dark in Light mode. With the attribute
 * on <html>, the [data-theme] tokens cascade to the whole tree, portals included.
 * The mutation is additive (setAttribute on one attribute), not destructive: it follows
 * the Effects discipline, no cleanup needed (idempotent, rewritten on every
 * globals.theme change).
 */
// The app's boot script marks <html> with `js` before the first paint (lib/boot-script.ts): the
// splash and the JS-only controls (theme toggle, language menu…) are shown only under it. Storybook
// always runs JS: same class, so the stories render what a JS visitor sees.
document.documentElement.classList.add(JS_CLASS);

function ThemedCanvas({ theme, children }: { theme: "dark" | "light"; children: React.ReactNode }) {
    useEffect(() => {
        document.documentElement.setAttribute("data-theme", theme);
    }, [theme]);
    // The tokens live on <html>; the div only adds the padding and the full-canvas background
    // (layout: "fullscreen"). var(--bg-0) resolves from <html>, so it follows the theme.
    return <div style={{ padding: 24, background: "var(--bg-0)", minHeight: "100vh" }}>{children}</div>;
}

const preview: Preview = {
    parameters: {
        controls: { matchers: { color: /(background|color)$/i, date: /Date$/i } },
        // 'fullscreen': the decorator fills the whole canvas (no white band).
        layout: "fullscreen",
    },
    globalTypes: {
        theme: {
            name: "Theme",
            description:
                "App theme (drives data-theme on the canvas <html> => CSS tokens AND MUI portals follow; does not change the fixed hex values of theme.ts) ",
            defaultValue: "dark",
            toolbar: {
                icon: "contrast",
                items: [
                    { title: "Dark", value: "dark" },
                    { title: "Light", value: "light" },
                ],
                dynamicTitle: true,
            },
        },
    },
    decorators: [
        (Story, context) => {
            const theme = (context.globals.theme as "dark" | "light") ?? "dark";
            return (
                <ThemedCanvas theme={theme}>
                    <StorybookProviders mode={theme}>
                        <Story />
                    </StorybookProviders>
                </ThemedCanvas>
            );
        },
    ],
};

export default preview;
