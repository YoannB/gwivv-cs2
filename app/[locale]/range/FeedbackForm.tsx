"use client";
// Anonymous Sage Range feedback, sent to Netlify Forms (lib/range-feedback.ts, public/__forms.html).
// The game renders the link through its `renderFeedbackLink` prop with what the player plays with,
// so the level and the CS2 sensitivity come prefilled. No e-mail, no name: nothing about the player.
// Never add Netlify's form attributes here: the OpenNext adapter fails the build on them.
import { Button, ChoiceChips, Dialog, Input, Textarea } from "@/components/ui";
import { Link } from "@/i18n/routing";
import {
    FEEDBACK_FEELS,
    FEEDBACK_HONEYPOT,
    FEEDBACK_MESSAGE_MAX,
    canSendFeedback,
    feedbackPrefill,
    sendFeedback,
    type FeedbackContext,
    type FeedbackFeel,
    type FeedbackValues,
} from "@/lib/range-feedback";
import { useState, type FormEvent, type ReactNode } from "react";

/** The form's copy (`range.feedback` in messages/<locale>.json), read by the page and passed down. */
export interface FeedbackLabels {
    title: string;
    intro: string;
    feelLabel: string;
    feel: Record<FeedbackFeel, string>;
    sensitivityLabel: string;
    levelLabel: string;
    messageLabel: string;
    messageHint: string;
    honeypot: string;
    anonymous: string;
    privacyLink: string;
    send: string;
    cancel: string;
    sentTitle: string;
    sentText: string;
    close: string;
    error: string;
}

export type FeedbackStatus = "idle" | "sending" | "sent" | "error";

// Off-screen, not display:none (some bots skip hidden fields); out of the tab order and of the
// accessibility tree, so a person never meets it.
const HONEYPOT_STYLE = { position: "absolute", left: "-10000px", width: 1, height: 1, overflow: "hidden" } as const;

export interface FeedbackFormProps {
    open: boolean;
    onClose: () => void;
    labels: FeedbackLabels;
    /** Level names by id, in the game's order (the game's own labels). */
    levels: Record<string, string>;
    initial: FeedbackValues;
    /** Transport, injectable for stories and tests. */
    send?: (values: FeedbackValues) => Promise<boolean>;
    /** Starting state, for stories (thank-you and error states). */
    initialStatus?: FeedbackStatus;
}

export function FeedbackForm({
    open,
    onClose,
    labels,
    levels,
    initial,
    send = sendFeedback,
    initialStatus = "idle",
}: FeedbackFormProps) {
    const [values, setValues] = useState(initial);
    const [status, setStatus] = useState<FeedbackStatus>(initialStatus);
    const set = <K extends keyof FeedbackValues>(key: K, value: FeedbackValues[K]) =>
        setValues((v) => ({ ...v, [key]: value }));

    const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        if (status === "sending" || !canSendFeedback(values)) return;
        setStatus("sending");
        setStatus((await send(values)) ? "sent" : "error");
    };

    if (status === "sent") {
        return (
            <Dialog
                open={open}
                onClose={onClose}
                title={labels.sentTitle}
                footer={<Button onClick={onClose}>{labels.close}</Button>}
            >
                <p className="range-feedback__sent" role="status" data-testid="range-feedback-sent">
                    {labels.sentText}
                </p>
            </Dialog>
        );
    }

    return (
        <Dialog open={open} onClose={onClose} title={labels.title}>
            <form className="range-feedback" onSubmit={onSubmit} noValidate data-testid="range-feedback">
                <p className="range-feedback__intro">{labels.intro}</p>

                <div className="range-feedback__group">
                    <p className="range-feedback__label">{labels.feelLabel}</p>
                    <ChoiceChips
                        ariaLabel={labels.feelLabel}
                        value={values.feel}
                        onChange={(feel) => set("feel", feel)}
                        options={FEEDBACK_FEELS.map((feel) => ({ value: feel, label: labels.feel[feel] }))}
                    />
                </div>

                <div className="range-feedback__group">
                    <p className="range-feedback__label">{labels.levelLabel}</p>
                    <ChoiceChips
                        ariaLabel={labels.levelLabel}
                        value={values.level}
                        onChange={(level) => set("level", level)}
                        options={Object.entries(levels).map(([value, label]) => ({ value, label }))}
                    />
                </div>

                <Input
                    label={labels.sensitivityLabel}
                    name="sensitivity"
                    value={values.sensitivity}
                    onChange={(sensitivity) => set("sensitivity", sensitivity)}
                />

                <Textarea
                    label={labels.messageLabel}
                    helperText={labels.messageHint}
                    name="message"
                    rows={4}
                    maxLength={FEEDBACK_MESSAGE_MAX}
                    showCount
                    value={values.message}
                    onChange={(message) => set("message", message)}
                />

                <div style={HONEYPOT_STYLE} aria-hidden="true">
                    <label>
                        {labels.honeypot}
                        <input
                            name={FEEDBACK_HONEYPOT}
                            tabIndex={-1}
                            autoComplete="off"
                            value={values.botField}
                            onChange={(e) => set("botField", e.target.value)}
                        />
                    </label>
                </div>

                <p className="range-feedback__note">
                    {labels.anonymous}{" "}
                    <Link href="/privacy" className="range-feedback__privacy">
                        {labels.privacyLink}
                    </Link>
                </p>

                {status === "error" ? (
                    <p className="range-feedback__error" role="alert" data-testid="range-feedback-error">
                        {labels.error}
                    </p>
                ) : null}

                <div className="range-feedback__actions">
                    <Button variant="ghost" onClick={onClose}>
                        {labels.cancel}
                    </Button>
                    <Button type="submit" busy={status === "sending"} disabled={!canSendFeedback(values)}>
                        {labels.send}
                    </Button>
                </div>
            </form>
        </Dialog>
    );
}

/**
 * The discreet "Feedback?" link the game renders (start screen, own results). Every opening starts
 * a fresh form prefilled from the current context.
 */
export function FeedbackLink({
    className,
    children,
    context,
    labels,
    levels,
    locale,
}: {
    className: string;
    children: ReactNode;
    context: FeedbackContext;
    labels: FeedbackLabels;
    levels: Record<string, string>;
    locale: string;
}) {
    const [open, setOpen] = useState(false);
    const [opens, setOpens] = useState(0);
    return (
        <>
            <button
                type="button"
                className={className}
                aria-haspopup="dialog"
                data-testid={`range-feedback-open-${context.screen}`}
                onClick={() => {
                    setOpens((n) => n + 1);
                    setOpen(true);
                }}
            >
                {children}
            </button>
            {opens > 0 ? (
                <FeedbackForm
                    key={opens}
                    open={open}
                    onClose={() => setOpen(false)}
                    labels={labels}
                    levels={levels}
                    initial={feedbackPrefill(context, locale)}
                />
            ) : null}
        </>
    );
}
