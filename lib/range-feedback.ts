// Sage Range feedback (app/[locale]/range/FeedbackForm.tsx): anonymous form sent to Netlify Forms.
// Netlify only detects forms in static HTML, so `public/__forms.html` declares the same form (name and
// field names must match FEEDBACK_FIELDS); the React form posts to that file as
// application/x-www-form-urlencoded (Netlify Forms does not read JSON). No e-mail, no name: the
// fields describe the game only.

/** The form's name in Netlify (the `name` of the form in public/__forms.html). */
export const FEEDBACK_FORM_NAME = "range-feedback";
/** The static file Netlify Forms answers on (never localized: the middleware skips paths with a dot). */
export const FEEDBACK_ENDPOINT = "/__forms.html";
/** Honeypot field: hidden from people, filled by bots, and Netlify drops the submission. */
export const FEEDBACK_HONEYPOT = "bot-field";
/** Field names, in public/__forms.html order. */
export const FEEDBACK_FIELDS = ["feel", "sensitivity", "level", "message", "screen", "locale"] as const;
export const FEEDBACK_MESSAGE_MAX = 1000;
/** A typed sensitivity is kept short: "1.25", "0.8", never a paragraph. */
export const FEEDBACK_SENSITIVITY_MAX = 12;

/** How the speed of the game felt. */
export const FEEDBACK_FEELS = ["slow", "right", "fast"] as const;
export type FeedbackFeel = (typeof FEEDBACK_FEELS)[number];

export interface FeedbackValues {
    feel: FeedbackFeel | null;
    sensitivity: string;
    level: string;
    message: string;
    /** Where the form was opened: the start screen or the results. */
    screen: "start" | "results";
    locale: string;
    /** The honeypot's value (empty for a person). */
    botField: string;
}

/** What the game tells about the player: the level and the CS2 sensitivity. */
export interface FeedbackContext {
    screen: "start" | "results";
    difficulty: string;
    sensitivity: number;
}

/** A CS2 sensitivity as players write it: two decimals, three when the third one is set ("1.00", "1.125"). */
export function formatSensitivity(value: number): string {
    const three = value.toFixed(3);
    return three.endsWith("0") ? value.toFixed(2) : three;
}

/** The form's starting values, prefilled from the game. */
export function feedbackPrefill(context: FeedbackContext, locale: string): FeedbackValues {
    return {
        feel: null,
        sensitivity: formatSensitivity(context.sensitivity),
        level: context.difficulty,
        message: "",
        screen: context.screen,
        locale,
        botField: "",
    };
}

/** Something worth sending: a felt speed or a message. */
export function canSendFeedback(values: FeedbackValues): boolean {
    return values.feel !== null || values.message.trim() !== "";
}

/** The urlencoded body Netlify Forms expects: form-name, honeypot, then the fields (trimmed, capped). */
export function feedbackBody(values: FeedbackValues): URLSearchParams {
    const fields: Record<(typeof FEEDBACK_FIELDS)[number], string> = {
        feel: values.feel ?? "",
        sensitivity: values.sensitivity.trim().slice(0, FEEDBACK_SENSITIVITY_MAX),
        level: values.level,
        message: values.message.trim().slice(0, FEEDBACK_MESSAGE_MAX),
        screen: values.screen,
        locale: values.locale,
    };
    return new URLSearchParams([
        ["form-name", FEEDBACK_FORM_NAME],
        [FEEDBACK_HONEYPOT, values.botField],
        ...FEEDBACK_FIELDS.map((name) => [name, fields[name]] as [string, string]),
    ]);
}

/** Posts the feedback; true when Netlify accepted it. A network failure is false, never a throw. */
export async function sendFeedback(values: FeedbackValues, fetchImpl: typeof fetch = fetch): Promise<boolean> {
    try {
        const res = await fetchImpl(FEEDBACK_ENDPOINT, {
            method: "POST",
            headers: { "Content-Type": "application/x-www-form-urlencoded" },
            body: feedbackBody(values).toString(),
        });
        return res.ok;
    } catch {
        return false;
    }
}
