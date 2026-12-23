import type { Link } from "@/i18n/routing";
import type { DiffOp } from "@/lib/text/diff";
import type { ComponentProps, ReactNode, RefObject } from "react";
// Clean application types: no sx, classes or MUI types cross this API.
export type ButtonVariant = "primary" | "secondary" | "ghost";
export type ButtonSize = "sm" | "md" | "lg";
/** Internal route: a typed pathname of `i18n/routing` (localized by next-intl's Link). */
export type AppInternalHref = ComponentProps<typeof Link>["href"];
/** External URL: rendered as a plain <a>, never localized. */
export type AppExternalHref = `https://${string}` | `http://${string}` | `mailto:${string}`;
export type AppHref = AppInternalHref | AppExternalHref;
interface AppButtonBaseProps {
    variant?: ButtonVariant;
    size?: ButtonSize;
    disabled?: boolean;
    loading?: boolean;
    fullWidth?: boolean;
    /** Ignored when `href` is set (a link has no form type). */
    type?: "button" | "submit" | "reset";
    onClick?: () => void;
    iconLeft?: ReactNode;
    iconRight?: ReactNode;
    ariaLabel?: string;
    children?: ReactNode;
    className?: string;
    id?: string;
}
/** Link mode: `external` is only accepted here (a type error without `href`). */
interface AppButtonLinkProps extends AppButtonBaseProps {
    /**
     * Renders a real link styled as the button (never a <button> inside an <a>, which HTML
     * forbids). An internal pathname goes through `Link` from `@/i18n/routing` (localized
     * URL, client navigation); an external URL is a plain <a>.
     */
    href: AppHref;
    /**
     * Opens the link in a new tab: `target="_blank"` + `rel="noopener noreferrer"` and a visually
     * hidden, localized "(new tab)" (`common.newTab`) appended to the accessible name.
     */
    external?: boolean;
    busy?: never;
}
/** Action mode (a <button>): `busy` is only accepted here (a link navigates, it has no long action). */
interface AppButtonActionProps extends AppButtonBaseProps {
    href?: undefined;
    external?: never;
    /**
     * Long action in progress: same spinner and look as `loading`, but without the native
     * `disabled` attribute (`aria-disabled` + `aria-busy`), so the button keeps the focus; clicks
     * and Enter/Space are ignored (`onClick` is not called, a submit does not submit).
     */
    busy?: boolean;
}
export type AppButtonProps = AppButtonLinkProps | AppButtonActionProps;
export interface AppFieldProps {
    label?: string;
    /** Accessible name when there is no visible `label` (a placeholder is not a name). */
    ariaLabel?: string;
    value: string;
    onChange: (v: string) => void;
    placeholder?: string;
    disabled?: boolean;
    error?: string;
    helperText?: string;
    id?: string;
    name?: string;
    required?: boolean;
}
export interface AppInputProps extends AppFieldProps {
    type?: string;
}
export interface AppTextareaProps extends AppFieldProps {
    /** Visible lines. The height is fixed (no auto-grow), so two areas with the same `rows` align. */
    rows?: number;
    /** Hard cap on the number of characters (native maxlength). */
    maxLength?: number;
    /** Shows a "n / maxLength" counter under the field (requires `maxLength`). */
    showCount?: boolean;
    /** Focusable and selectable but not editable (unlike `disabled`). */
    readOnly?: boolean;
}
export interface AppDialogProps {
    open: boolean;
    onClose: () => void;
    title?: ReactNode;
    /** Accessible name when there is no visible `title`. */
    ariaLabel?: string;
    /**
     * `sm` (default): the usual text dialog. `media`: hugs its content up to the viewport minus a
     * margin, without padding (an image). The content bounds itself with the CSS variables
     * `--dialog-max-w` / `--dialog-max-h` and handles its own scrolling.
     */
    size?: "sm" | "media";
    /**
     * Gets the focus back on close, without scrolling the page to it. Default: the element focused
     * before opening (the browser may then scroll it fully into view).
     */
    returnFocusRef?: RefObject<HTMLElement | null>;
    /** Default true. false = no close button, Escape and outside clicks do nothing: `footer` must act. */
    dismissible?: boolean;
    children?: ReactNode;
    footer?: ReactNode;
}
export interface AppConfirmProps {
    open: boolean;
    onClose: () => void;
    onConfirm: () => void;
    title?: ReactNode;
    message?: ReactNode;
    confirmLabel?: string;
    cancelLabel?: string;
    tone?: "primary" | "danger";
}
export interface AppToastView {
    id: string;
    severity: "success" | "info" | "warning" | "error";
    message: string;
    duration?: number;
    showProgress?: boolean;
    onDismiss: (id: string) => void;
}
export interface AppBreadcrumbItem {
    label: string;
    href?: string;
}
export interface AppChipProps {
    label: ReactNode;
    color?: "default" | "success" | "info" | "warning" | "error";
    icon?: ReactNode;
    onDelete?: () => void;
}
export type AppTone = "default" | "success" | "info" | "warning" | "error";
export interface AppGaugeProps {
    value: number;
    max?: number;
    label?: string;
    size?: number;
    /** Arc color. `default` keeps the accent gradient; the others map to a status color. */
    tone?: AppTone;
}
export interface AppDiffLabels {
    insert: string;
    delete: string;
    replace: string;
}
export interface AppDiffViewProps {
    /** Ops from lib/text/diff (diffWords). Empty => the placeholder is shown. */
    ops: DiffOp[];
    /** Accessible name of the read-only region. */
    ariaLabel: string;
    /** Shown when `ops` is empty (e.g. "Run the tool to see the result"). */
    placeholder?: ReactNode;
    /** Hide deleted text (show the "after" text only, insertions/replacements highlighted). */
    hideDeletions?: boolean;
    /** Tooltip prefixes; a replace tooltip reads "<replace>: <old text>". */
    labels?: AppDiffLabels;
    /** Visible lines, aligned with a Textarea of the same `rows` (fixed height, scrolls). */
    rows?: number;
    id?: string;
    className?: string;
}
export interface AppDiffLegendProps {
    labels: AppDiffLabels;
    className?: string;
}
export interface AppChoiceOption<V extends string = string> {
    value: V;
    label: ReactNode;
}
export interface AppChoiceChipsProps<V extends string = string> {
    options: readonly AppChoiceOption<V>[];
    /** Selected value, or null for none. */
    value: V | null;
    onChange: (value: V) => void;
    /** Accessible name of the radio group. */
    ariaLabel: string;
    disabled?: boolean;
    className?: string;
}
export interface AppEditorPairProps {
    /** Source side (usually a Textarea). */
    start: ReactNode;
    /** Result side (usually a DiffView or a read-only Textarea). */
    end: ReactNode;
    /** Optional toolbar above each side (example chips, copy button...). */
    startToolbar?: ReactNode;
    endToolbar?: ReactNode;
    /** Optional action rendered between the sides (stacked: under `start`). */
    action?: ReactNode;
    /** id of the result column, the scroll target after a call on small screens. */
    endId?: string;
    className?: string;
}
export interface AppAiNoticeProps {
    /** One line each (already translated): provider disclosure, quality caveat, wait time... */
    items: ReactNode[];
    className?: string;
}
export type IconName =
    | "star"
    | "bolt"
    | "heart"
    | "shield"
    | "clock"
    | "globe"
    | "palette"
    | "cookie"
    | "box"
    | "sparkles"
    | "check"
    | "rocket"
    | "link"
    | "code"
    | "expand";
export interface AppIconProps {
    name: IconName;
    size?: number;
    animated?: boolean;
    className?: string;
}

export interface AppTabItem {
    id: string;
    label: string;
    /** Already-localized URL: the tab is a real link (direct URL, back/forward work). Omit for a panel switch. */
    href?: string;
    icon?: ReactNode;
    /** Shows a close button (calls `onClose`). Keep the home tab pinned by leaving it false. */
    closable?: boolean;
}
export interface AppTabsProps {
    items: readonly AppTabItem[];
    activeId: string;
    /** Accessible name of the tab strip (a <nav> for links, a group for panel switches). */
    ariaLabel: string;
    /** Called for tabs without href. */
    onSelect?: (id: string) => void;
    onClose?: (id: string) => void;
    /** Accessible label of the close buttons, e.g. (label) => `Close ${label}`. */
    closeLabel?: (label: string) => string;
    className?: string;
}
export type AppTerminalLineKind = "command" | "output" | "success" | "error" | "link";
export interface AppTerminalLine {
    id: string;
    text: string;
    kind?: AppTerminalLineKind;
    /** For kind "link": opened in a new tab (rel noopener). */
    href?: string;
}
export interface AppTerminalProps {
    lines: readonly AppTerminalLine[];
    /** Accessible name of the log region. */
    ariaLabel: string;
    title?: ReactNode;
    /** Shows a blinking cursor after the last line (a sequence is still running). */
    running?: boolean;
    /** Toolbar on the right of the title bar (run / reset buttons...). */
    actions?: ReactNode;
    /** Max visible lines before the body scrolls (default 12). */
    rows?: number;
    /**
     * Live log (default true): role="log" + aria-live="polite", new lines are announced. Set false
     * for static content (a code sample, a file listing): a plain named, focusable region.
     */
    live?: boolean;
    className?: string;
}
/** An edge of a Band image that touches the page (masked to transparent). */
export type AppBandEdge = "top" | "bottom" | "left" | "right";
/** Side of the copy, where a Band lays its readability shade (built from --bg-0). */
export type AppBandShade = "none" | "left" | "right" | "bottom";
/** Band shade below the mobile breakpoint (900px), where the copy sits under the picture or on it. */
export type AppBandMobileShade = "none" | "bottom" | "full";
export interface AppBandProps {
    /** Root-relative image path under public/ (e.g. "/images/band.webp"); fails the build otherwise. */
    image: string;
    /** CSS background-position of the picture (default "center"). */
    position?: string;
    /** Below 900px (default: `position`). */
    mobilePosition?: string;
    /** Edges masked to transparent (default top + bottom). Left/right fades apply above 900px only. */
    fade?: readonly AppBandEdge[];
    /** Readability shade on the copy side (default "none"). */
    shade?: AppBandShade;
    /** Shade below 900px (default "bottom" when `shade` is set, else "none"). */
    mobileShade?: AppBandMobileShade;
    id?: string;
    className?: string;
    ariaLabelledby?: string;
    children: ReactNode;
}
