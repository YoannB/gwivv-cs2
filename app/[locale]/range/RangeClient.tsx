"use client";
import {
    SageRange,
    parseBoards,
    type SageRangeLabels,
    type SageRangeLeaderboard,
    type SageRangeStorage,
    type SubmissionPayload,
    type SubmitResult,
} from "@/games/sage-range";
import { useCheckForUpdate, useUpdateHold } from "@/hooks/use-update-check";
import { Link } from "@/i18n/routing";
import { LS_SAGE_RANGE, readLS, writeLS } from "@/lib/storage";
import { useState } from "react";
import { FeedbackLink, type FeedbackLabels } from "./FeedbackForm";

// What the site plugs into the game: its storage key, its leaderboard API, its backdrop picture,
// its own localized link back to the profile and its anonymous feedback form (Netlify Forms).
const storage: SageRangeStorage = {
    load: () => readLS<unknown>(LS_SAGE_RANGE, null),
    save: (value) => writeLS(LS_SAGE_RANGE, value),
};

const API = "/api/range/scores";
const SUBMIT_ERRORS = ["identity", "steam", "name", "rejected", "duplicate", "rate", "unavailable"] as const;

const leaderboard: SageRangeLeaderboard = {
    async load() {
        const res = await fetch(API, { cache: "no-store" });
        if (!res.ok) return null;
        const body = (await res.json()) as { boards?: unknown };
        return parseBoards(body.boards);
    },
    async submit(payload: SubmissionPayload): Promise<SubmitResult> {
        const res = await fetch(API, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
        });
        const body = (await res.json().catch(() => ({}))) as {
            status?: string;
            error?: string;
            rank?: number | null;
            score?: number;
            name?: string;
            boards?: unknown;
        };
        if (res.ok && body.status === "ok") {
            return {
                ok: true,
                rank: body.rank ?? null,
                score: body.score ?? 0,
                name: body.name ?? "",
                boards: parseBoards(body.boards),
            };
        }
        const error = SUBMIT_ERRORS.find((e) => e === body.error) ?? "unavailable";
        return { ok: false, error };
    },
};

export function RangeClient({
    labels,
    feedbackLabels,
    locale,
}: {
    labels: SageRangeLabels;
    feedbackLabels: FeedbackLabels;
    locale: string;
}) {
    // Update notice (docs/architecture.md → Update notice): checked before a session, hidden during it.
    const checkForUpdate = useCheckForUpdate();
    const [playing, setPlaying] = useState(false);
    useUpdateHold(playing);
    return (
        <SageRange
            labels={labels}
            locale={locale}
            storage={storage}
            leaderboard={leaderboard}
            backdropSrc="/images/range-band.webp"
            beforeStart={checkForUpdate}
            onPlayingChange={setPlaying}
            renderReturnLink={({ className, children }) => (
                <Link href="/" className={className}>
                    {children}
                </Link>
            )}
            renderFeedbackLink={({ className, children, context }) => (
                <FeedbackLink
                    className={className}
                    context={context}
                    labels={feedbackLabels}
                    levels={labels.difficulty}
                    locale={locale}
                >
                    {children}
                </FeedbackLink>
            )}
        />
    );
}
