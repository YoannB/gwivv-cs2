"use client";
import MuiDialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import { useTranslations } from "next-intl";
import { useEffect } from "react";
import type { AppDialogProps } from "../types";

// Animated close button (drawn on mount + rotation on hover, see material/index.css).
// ConfirmDialog composes Dialog => inherits the close button with no extra code.
// `size="media"` and its CSS variables: `.dialog-media` in material/index.css.
export function Dialog({
    open,
    onClose,
    title,
    ariaLabel,
    size = "sm",
    returnFocusRef,
    dismissible = true,
    children,
    footer,
}: AppDialogProps) {
    const tc = useTranslations("showcase");
    const media = size === "media";

    // MUI's own restore calls focus() without preventScroll (a partly visible opener makes the page
    // jump), and finds <body> when the opener never took the focus (Safari does not focus a clicked
    // link). This cleanup runs after the focus trap's, which is released by then.
    useEffect(() => {
        const target = open ? returnFocusRef?.current : null;
        if (!target) return;
        return () => target.focus({ preventScroll: true });
    }, [open, returnFocusRef]);

    return (
        <MuiDialog
            open={open}
            onClose={dismissible ? onClose : undefined}
            maxWidth={media ? false : "sm"}
            fullWidth={!media}
            disableRestoreFocus={!!returnFocusRef}
            slotProps={{
                paper: {
                    ...(media ? { className: "dialog-media" } : {}),
                    ...(ariaLabel ? { "aria-label": ariaLabel, "aria-labelledby": undefined } : {}),
                },
            }}
        >
            {dismissible ? (
                <button type="button" className="dialog-close" onClick={onClose} aria-label={tc("dialogClose")}>
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                        <path d="M6 6l12 12M18 6L6 18" pathLength={1} />
                    </svg>
                </button>
            ) : null}
            {title && <DialogTitle>{title}</DialogTitle>}
            <DialogContent dividers={!media}>{children}</DialogContent>
            {footer && <DialogActions>{footer}</DialogActions>}
        </MuiDialog>
    );
}
