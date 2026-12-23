// Neutral Dialog, default mode (docs/ui-material.md → Dialog sizes): named by its title, MUI's own focus
// restore. The "media" size, `ariaLabel` and `returnFocusRef` are covered by cover-zoom.test.tsx.
import { Dialog } from "@/components/ui/Dialog";
import messages from "@/messages/en.json";
import { NextIntlClientProvider } from "next-intl";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

it("the default dialog is named by its title, keeps its look and restores the focus", async () => {
    const opener = document.body.appendChild(document.createElement("button"));
    const root = createRoot(document.body.appendChild(document.createElement("div")));
    const render = (open: boolean) =>
        act(async () =>
            root.render(
                <NextIntlClientProvider locale="en" messages={messages}>
                    <Dialog open={open} onClose={() => undefined} title="Title" footer="Footer">
                        Body
                    </Dialog>
                </NextIntlClientProvider>,
            ),
        );
    opener.focus();
    await render(true);
    const dialog = document.querySelector('[role="dialog"]')!;
    expect(document.getElementById(dialog.getAttribute("aria-labelledby")!)?.textContent).toBe("Title");
    expect(dialog.hasAttribute("aria-label")).toBe(false);
    expect(dialog.classList).toContain("MuiDialog-paperFullWidth");
    expect(dialog.classList).not.toContain("dialog-media");
    expect(dialog.querySelector(".MuiDialogContent-dividers")?.textContent).toBe("Body");
    await render(false);
    await vi.waitFor(() => expect(document.querySelector('[role="dialog"]')).toBeNull());
    expect(document.activeElement).toBe(opener);
    act(() => root.unmount());
});
