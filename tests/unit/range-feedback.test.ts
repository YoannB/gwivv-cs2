// Sage Range feedback (lib/range-feedback.ts): prefill from the game, the urlencoded body Netlify
// Forms reads, and the POST (fetch stubbed). The static twin public/__forms.html must declare the
// same form name and field names, checked here too.
import {
    FEEDBACK_ENDPOINT,
    FEEDBACK_FIELDS,
    FEEDBACK_FORM_NAME,
    FEEDBACK_HONEYPOT,
    FEEDBACK_MESSAGE_MAX,
    FEEDBACK_SENSITIVITY_MAX,
    canSendFeedback,
    feedbackBody,
    feedbackPrefill,
    formatSensitivity,
    sendFeedback,
    type FeedbackValues,
} from "@/lib/range-feedback";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";

const values = (over: Partial<FeedbackValues> = {}): FeedbackValues => ({
    ...feedbackPrefill({ screen: "results", difficulty: "elite", sensitivity: 1.25 }, "fr"),
    ...over,
});

describe("formatSensitivity", () => {
    it("writes two decimals, three when the third one is set", () => {
        expect(formatSensitivity(1)).toBe("1.00");
        expect(formatSensitivity(0.8)).toBe("0.80");
        expect(formatSensitivity(1.125)).toBe("1.125");
    });
});

describe("feedbackPrefill", () => {
    it("takes the level, the sensitivity and the screen from the game, the locale from the page", () => {
        expect(feedbackPrefill({ screen: "start", difficulty: "regular", sensitivity: 2.5 }, "de")).toEqual({
            feel: null,
            sensitivity: "2.50",
            level: "regular",
            message: "",
            screen: "start",
            locale: "de",
            botField: "",
        });
    });
});

describe("canSendFeedback", () => {
    it("needs a felt sensitivity or a message", () => {
        expect(canSendFeedback(values())).toBe(false);
        expect(canSendFeedback(values({ message: "   " }))).toBe(false);
        expect(canSendFeedback(values({ feel: "fast" }))).toBe(true);
        expect(canSendFeedback(values({ message: "Great game" }))).toBe(true);
    });
});

describe("feedbackBody", () => {
    it("starts with form-name and the honeypot, then every field in order", () => {
        const body = feedbackBody(values({ feel: "slow", message: "  Too fast on Elite  " }));
        expect([...body.keys()]).toEqual(["form-name", FEEDBACK_HONEYPOT, ...FEEDBACK_FIELDS]);
        expect(Object.fromEntries(body)).toEqual({
            "form-name": FEEDBACK_FORM_NAME,
            "bot-field": "",
            feel: "slow",
            sensitivity: "1.25",
            level: "elite",
            message: "Too fast on Elite",
            screen: "results",
            locale: "fr",
        });
    });

    it("sends an empty feel, caps the message and the sensitivity, and keeps a bot's honeypot", () => {
        const body = feedbackBody(
            values({ message: "x".repeat(FEEDBACK_MESSAGE_MAX + 50), sensitivity: "1".repeat(40), botField: "spam" }),
        );
        expect(body.get("feel")).toBe("");
        expect(body.get("message")).toHaveLength(FEEDBACK_MESSAGE_MAX);
        expect(body.get("sensitivity")).toHaveLength(FEEDBACK_SENSITIVITY_MAX);
        expect(body.get(FEEDBACK_HONEYPOT)).toBe("spam");
    });

    it("is urlencoded (spaces, accents and & survive)", () => {
        const text = feedbackBody(values({ message: "Trop rapide & précis" })).toString();
        expect(text).toContain("message=Trop+rapide+%26+pr%C3%A9cis");
        expect(new URLSearchParams(text).get("message")).toBe("Trop rapide & précis");
    });
});

describe("sendFeedback", () => {
    it("POSTs the urlencoded body to the static form file", async () => {
        const fetchImpl = vi.fn(async () => new Response("", { status: 200 }));
        expect(await sendFeedback(values({ feel: "right" }), fetchImpl)).toBe(true);
        expect(fetchImpl).toHaveBeenCalledWith(FEEDBACK_ENDPOINT, {
            method: "POST",
            headers: { "Content-Type": "application/x-www-form-urlencoded" },
            body: feedbackBody(values({ feel: "right" })).toString(),
        });
    });

    it("is false when Netlify refuses it (form not detected yet: 404)", async () => {
        expect(await sendFeedback(values(), async () => new Response("", { status: 404 }))).toBe(false);
    });

    it("is false on a network failure, never a throw", async () => {
        const failing = async (): Promise<Response> => {
            throw new TypeError("offline");
        };
        expect(await sendFeedback(values(), failing)).toBe(false);
    });

    it("uses the global fetch by default", async () => {
        const spy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("", { status: 200 }));
        expect(await sendFeedback(values())).toBe(true);
        expect(spy).toHaveBeenCalledOnce();
        spy.mockRestore();
    });
});

describe("public/__forms.html (the form Netlify detects)", () => {
    const html = readFileSync(path.resolve(import.meta.dirname, "../../public/__forms.html"), "utf8");
    const doc = new DOMParser().parseFromString(html, "text/html");
    const form = doc.querySelector(`form[name="${FEEDBACK_FORM_NAME}"]`);

    it("declares the form with Netlify's attributes and the honeypot", () => {
        expect(form).not.toBeNull();
        expect(form!.getAttribute("data-netlify")).toBe("true");
        expect(form!.getAttribute("netlify-honeypot")).toBe(FEEDBACK_HONEYPOT);
        expect(form!.querySelector('input[name="form-name"]')!.getAttribute("value")).toBe(FEEDBACK_FORM_NAME);
    });

    it("has exactly the fields the React form sends", () => {
        const names = [...form!.querySelectorAll("[name]")].map((el) => el.getAttribute("name"));
        expect(names).toEqual(["form-name", FEEDBACK_HONEYPOT, ...FEEDBACK_FIELDS]);
    });
});
