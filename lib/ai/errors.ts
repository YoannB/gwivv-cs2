export type AiErrorCode = "rate" | "busy" | "timeout" | "provider" | "invalid" | "generic" | "nokey" | "unusable";
export class AiError extends Error {
    constructor(
        public code: AiErrorCode,
        message?: string,
        public status = 500,
    ) {
        super(message ?? code);
        this.name = "AiError";
    }
}
export function clientErrorPayload(e: unknown): {
    error: { code: AiErrorCode; message: string };
} {
    if (e instanceof AiError) return { error: { code: e.code, message: publicMessage(e.code) } };
    return { error: { code: "generic", message: publicMessage("generic") } };
}
export function statusFor(e: unknown): number {
    if (e instanceof AiError) return e.status;
    return 500;
}
// Technical message never returned raw to the user (no key, no prompt, no provider response).
function publicMessage(code: AiErrorCode): string {
    switch (code) {
        case "rate":
            return "quota";
        case "busy":
            return "busy";
        case "timeout":
            return "timeout";
        case "provider":
            return "provider";
        case "invalid":
            return "invalid";
        case "nokey":
            return "not configured";
        case "unusable":
            return "unusable output";
        default:
            return "failed";
    }
}

// HTTP status of a provider failure, read from the structured error, never from its message
// (a regex on the message also matched "generate" or "moderate"). The AI SDK throws an
// `APICallError` carrying `statusCode`; after its retries it wraps the failures in a
// `RetryError` whose `lastError` is the final one; other wrappers keep it in `cause`.
// Duck-typed on purpose: this module stays pure and free of the `ai` package.
export function providerStatus(e: unknown, depth = 0): number | undefined {
    if (!e || typeof e !== "object" || depth > 5) return undefined;
    const err = e as { statusCode?: unknown; lastError?: unknown; cause?: unknown };
    if (typeof err.statusCode === "number") return err.statusCode;
    return providerStatus(err.lastError, depth + 1) ?? providerStatus(err.cause, depth + 1);
}
