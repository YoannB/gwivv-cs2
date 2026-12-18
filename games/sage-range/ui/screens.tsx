"use client";
// The start screen, the results screen and the small-touch-screen notice.
import { useEffect, useId, useState, type FormEvent, type ReactNode } from "react";
import { DIFFICULTIES, LEVEL_SCORE_FACTS, SCORE_FACTS, type Difficulty } from "../core/config";
import type { GameState } from "../core/engine";
import { fill, formatNumber, formatPercent } from "../core/format";
import { qualifies, type Boards } from "../core/leaderboard";
import {
    EMPTY_SAVED,
    IDENTITY_MAX,
    UNLOCK_GRADE,
    bestScore,
    isRanked,
    isUnlocked,
    levelGuide,
    type Mode,
    type SavedData,
} from "../core/saved";
import { decodeRun, payloadFromRun } from "../core/share";
import { toPayload, type SubmissionPayload } from "../core/submission";
import type { Summary } from "../core/summary";
import { DEFAULT_SETTINGS, type Settings } from "../core/settings";
import { Board, DifficultyPicker, ModePicker, ShareButton, TargetIcon } from "./parts";
import { SettingsPanel } from "./SettingsPanel";
import type { SageRangeLabels, SageRangeLeaderboard } from "./types";

type BoardsState = Boards | null | undefined;

export function StartScreen({
    labels,
    locale,
    difficulty,
    onDifficulty,
    mode,
    onMode,
    onStart,
    saved,
    boards,
    leaderboard,
    onBoards,
    onIdentity,
    onShowRun,
    onBestSubmitted,
    onSettings,
    feedbackLink,
}: {
    labels: SageRangeLabels;
    locale: string;
    difficulty: Difficulty;
    onDifficulty: (d: Difficulty) => void;
    mode: Mode;
    onMode: (m: Mode) => void;
    onStart: () => void;
    saved: SavedData | null;
    boards: BoardsState;
    leaderboard?: SageRangeLeaderboard;
    onBoards: (b: Boards) => void;
    onIdentity: (identity: string) => void;
    /** Opens a stored run (its replayed results). */
    onShowRun: (code: string) => void;
    onBestSubmitted: (difficulty: Difficulty, code: string) => void;
    onSettings: (update: (current: Settings) => Settings) => void;
    /** The host's feedback link, if any. */
    feedbackLink?: ReactNode;
}) {
    const best = saved?.best[difficulty];
    // The stored best can be sent to the leaderboard at any time, after as many tries as wanted.
    const bestRun = best ? decodeRun(best.code) : null;
    const [sendingCode, setSendingCode] = useState<string | null>(null);
    return (
        <div className="sr-screen sr-start">
            <div className="sr-start__main">
                <h1 className="sr-title">{labels.title}</h1>
                <p className="sr-motto">{labels.motto}</p>
                <p className="sr-lead">{labels.intro}</p>

                <h2 className="sr-heading">{labels.modeTitle}</h2>
                <ModePicker value={mode} onChange={onMode} labels={labels} />

                <h2 className="sr-heading">{labels.difficultyTitle}</h2>
                <DifficultyPicker
                    value={difficulty}
                    onChange={onDifficulty}
                    labels={labels}
                    isLocked={(d) => !isUnlocked(saved ?? EMPTY_SAVED, d)}
                />

                <button type="button" className="sr-btn sr-btn--primary sr-start__go" onClick={onStart}>
                    {labels.start[mode]}
                </button>

                <h2 className="sr-heading">{labels.rulesTitle}</h2>
                <ul className="sr-rules">
                    <li>
                        <TargetIcon kind="valid" />
                        <span>{labels.ruleValid}</span>
                    </li>
                    <li>
                        <TargetIcon kind="decoy" />
                        <span>{labels.ruleDecoy}</span>
                    </li>
                    <li>
                        <span className="sr-rules__mark" aria-hidden="true">
                            ◔
                        </span>
                        <span>{labels.ruleWait}</span>
                    </li>
                    <li>
                        <span className="sr-rules__mark" aria-hidden="true">
                            ◆
                        </span>
                        <span>{labels.ruleHead}</span>
                    </li>
                </ul>
                <ScoreHelp labels={labels} locale={locale} />

                <SettingsPanel labels={labels} settings={saved?.settings ?? DEFAULT_SETTINGS} onChange={onSettings} />
            </div>

            <aside className="sr-start__side">
                <section className="sr-panel">
                    <h2 className="sr-heading">{labels.bestTitle}</h2>
                    <p className={best ? "sr-best" : "sr-best sr-best--none"} data-testid="sr-best">
                        {best ? formatNumber(best.score, locale) : labels.bestNone}
                    </p>
                    {best ? (
                        <>
                            <p className="sr-muted">
                                {best.submitted ? labels.bestSubmitted : labels.bestNotSubmitted}
                            </p>
                            <div className="sr-best__actions">
                                <button
                                    type="button"
                                    className="sr-btn sr-btn--ghost sr-btn--small"
                                    onClick={() => onShowRun(best.code)}
                                >
                                    {labels.bestShow}
                                </button>
                                {leaderboard && bestRun && !best.submitted && sendingCode !== best.code ? (
                                    <button
                                        type="button"
                                        className="sr-btn sr-btn--primary sr-btn--small"
                                        onClick={() => setSendingCode(best.code)}
                                    >
                                        {labels.bestSend}
                                    </button>
                                ) : null}
                            </div>
                        </>
                    ) : null}
                    {leaderboard && best && bestRun && sendingCode === best.code ? (
                        <SubmitScore
                            key={best.code}
                            labels={labels}
                            locale={locale}
                            title={labels.bestSend}
                            difficulty={difficulty}
                            makePayload={(identity) => payloadFromRun(bestRun, identity)}
                            initialIdentity={saved?.identity ?? ""}
                            leaderboard={leaderboard}
                            onBoards={onBoards}
                            onIdentity={onIdentity}
                            onSubmitted={() => onBestSubmitted(difficulty, best.code)}
                        />
                    ) : null}
                </section>
                {leaderboard ? (
                    <section className="sr-panel">
                        <h2 className="sr-heading">
                            {labels.boardTitle} | {labels.difficulty[difficulty]}
                        </h2>
                        <Board
                            entries={boards === undefined || boards === null ? boards : boards[difficulty]}
                            labels={labels}
                            locale={locale}
                        />
                    </section>
                ) : null}
                <section className="sr-panel">
                    <h2 className="sr-heading">{labels.controlsTitle}</h2>
                    <dl className="sr-controls">
                        <dt>
                            <kbd>⌖</kbd>
                        </dt>
                        <dd>{labels.controlAim}</dd>
                        <dt>
                            <kbd>{labels.controlShootKey}</kbd>
                        </dt>
                        <dd>{labels.controlShoot}</dd>
                        <dt>
                            <kbd>{labels.controlPauseKey}</kbd>
                        </dt>
                        <dd>{isRanked(mode) ? labels.controlAbandon : labels.controlPause}</dd>
                    </dl>
                </section>
                {feedbackLink ? <p className="sr-feedback">{feedbackLink}</p> : null}
            </aside>
        </div>
    );
}

/**
 * "How does the score work?": closed by default. The general sentences hold on every level (same
 * points everywhere); one line per level says what changes (armour, window, decoys). Every value is
 * filled from the rules (SCORE_FACTS, LEVEL_SCORE_FACTS).
 */
function ScoreHelp({ labels, locale }: { labels: SageRangeLabels; locale: string }) {
    const facts = Object.fromEntries(
        Object.entries(SCORE_FACTS).map(([key, value]) => [key, formatNumber(value, locale)]),
    );
    return (
        <details className="sr-score-help" data-testid="sr-score-help">
            <summary>{labels.scoreHelpTitle}</summary>
            <ul>
                {labels.scoreHelp.map((sentence) => (
                    <li key={sentence}>{fill(sentence, facts)}</li>
                ))}
            </ul>
            <p className="sr-score-help__levels">{labels.scoreHelpLevelsTitle}</p>
            <ul data-testid="sr-score-help-levels">
                {DIFFICULTIES.map((level) => {
                    const f = LEVEL_SCORE_FACTS[level];
                    return (
                        <li key={level} data-level={level}>
                            {fill(labels.scoreHelpLevel[level], {
                                level: labels.difficulty[level],
                                bodyHits: formatNumber(f.bodyHits, locale),
                                headHits: formatNumber(f.headHits, locale),
                                window: formatNumber(f.windowMs, locale),
                                decoyPercent: formatNumber(f.decoyPercent, locale),
                                mimicPercent: formatNumber(f.mimicPercent, locale),
                                maxOpen: formatNumber(f.maxOpen, locale),
                            })}
                        </li>
                    );
                })}
            </ul>
        </details>
    );
}

function Stat({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
    return (
        <div className={strong ? "sr-stat sr-stat--key" : "sr-stat"}>
            <span className="sr-stat__value">{value}</span>
            <span className="sr-stat__label">{label}</span>
        </div>
    );
}

/** Buttons stay inert for a moment after the results appear: a late in-game click must not skip them. */
const ARM_DELAY_MS = 900;

function useArmed(): boolean {
    const [armed, setArmed] = useState(false);
    useEffect(() => {
        const id = window.setTimeout(() => setArmed(true), ARM_DELAY_MS);
        return () => window.clearTimeout(id);
    }, []);
    return armed;
}

/** Own session just played, or a session opened from a shared link (replayed, read-only). */
export type ResultsMode =
    | {
          kind: "own";
          game: GameState;
          newBest: boolean;
          /** A training session: never a best, never sent. */
          training: boolean;
          canSubmit: boolean;
          /** The server would refuse this session (inhuman reactions): it is neither a best nor sendable. */
          refused: boolean;
          onReplay: () => void;
          onMenu: () => void;
          /** Back to the start screen with this level selected (next level, or the one below). */
          onLevel: (level: Difficulty) => void;
          onSubmitted: (name: string) => void;
      }
    | { kind: "shared"; name: string; onBeat: () => void; onMenu: () => void };

export function ResultsScreen({
    labels,
    locale,
    summary,
    mode,
    saved,
    boards,
    leaderboard,
    onBoards,
    onIdentity,
    returnLink,
    feedbackLink,
}: {
    labels: SageRangeLabels;
    locale: string;
    summary: Summary;
    mode: ResultsMode;
    saved: SavedData | null;
    boards: BoardsState;
    leaderboard?: SageRangeLeaderboard;
    onBoards: (b: Boards) => void;
    onIdentity: (identity: string) => void;
    returnLink: ReactNode;
    /** The host's feedback link, shown on the player's own results only. */
    feedbackLink?: ReactNode;
}) {
    const armed = useArmed();
    const ms = (v: number | null) => (v === null ? "-" : fill(labels.ms, { value: formatNumber(v, locale) }));
    const own = mode.kind === "own";
    // The best shown is the competitive one: a training score never counts as a best.
    const best = Math.max(saved ? bestScore(saved, summary.difficulty) : 0, own && !mode.training ? summary.score : 0);
    // Someone else's session is shared in neutral words, never as "my score".
    const shareText = fill(own ? labels.shareText : labels.shareSessionText, {
        score: formatNumber(summary.score, locale),
        difficulty: labels.difficulty[summary.difficulty],
    });
    const board = boards ? boards[summary.difficulty] : null;
    const eligible = Boolean(own && mode.canSubmit && leaderboard && board && qualifies(board, summary.score));
    const guide = levelGuide(saved ?? EMPTY_SAVED, summary.difficulty, summary.grade, own && mode.canSubmit);

    return (
        <div className="sr-screen sr-results">
            <header className="sr-results__head">
                <p className="sr-eyebrow">
                    {labels.title} | {labels.difficulty[summary.difficulty]}
                </p>
                <h1 className="sr-heading sr-heading--xl">{own ? labels.resultsTitle : labels.sharedTitle}</h1>
                {mode.kind === "shared" ? (
                    <p className="sr-muted sr-results__by">
                        {mode.name ? fill(labels.sharedBy, { name: mode.name }) : null} {labels.sharedVerified}
                    </p>
                ) : null}
            </header>

            <div className="sr-results__score">
                <div
                    className={`sr-grade sr-grade--${summary.grade}`}
                    role="img"
                    aria-label={`${labels.grade} ${summary.grade}`}
                >
                    {summary.grade}
                </div>
                <div>
                    <p className="sr-score" data-testid="sr-final-score">
                        {formatNumber(summary.score, locale)}
                    </p>
                    <p className="sr-muted">
                        {fill(labels.bonus, { value: formatNumber(summary.bonus, locale) })} | {labels.bestTitle}{" "}
                        {best > 0 ? formatNumber(best, locale) : labels.bestNone}
                    </p>
                    {own && mode.newBest ? <p className="sr-badge">{labels.newBest}</p> : null}
                    {own && mode.training ? <p className="sr-muted">{labels.trainingUnranked}</p> : null}
                    {own && guide.hint ? (
                        <p className="sr-muted" data-testid="sr-level-hint">
                            {guide.hint === "locked"
                                ? fill(labels.difficultyLocked, {
                                      level: labels.difficulty[summary.difficulty],
                                      grade: UNLOCK_GRADE,
                                  })
                                : guide.hint === "top"
                                  ? labels.topLevelGoal
                                  : fill(labels.topLevelStepDown, {
                                        level: labels.difficulty[guide.lower as Difficulty],
                                    })}
                        </p>
                    ) : null}
                    {own && mode.refused ? <p className="sr-error">{labels.sessionRefused}</p> : null}
                </div>
            </div>

            <div className="sr-stats sr-stats--key">
                <Stat label={labels.statTimeToDamage} value={ms(summary.timeToDamageMs)} strong />
                <Stat label={labels.statHeadshot} value={formatPercent(summary.headshotRate, locale)} strong />
            </div>
            <div className="sr-stats">
                <Stat label={labels.statAccuracy} value={formatPercent(summary.accuracy, locale)} />
                <Stat label={labels.statKills} value={formatNumber(summary.kills, locale)} />
                <Stat label={labels.statDecisionRate} value={formatPercent(summary.decisionRate, locale)} />
                <Stat label={labels.statIdentified} value={formatNumber(summary.identified, locale)} />
                <Stat label={labels.statErrors} value={formatNumber(summary.errors, locale)} />
                <Stat label={labels.statBestStreak} value={`×${summary.bestStreak}`} />
            </div>
            <p className="sr-errors">
                {labels.statDecoys} {summary.decoyHits} | {labels.statEarly} {summary.early} | {labels.statEscaped}{" "}
                {summary.escaped} | {labels.statWasted} {summary.wasted}
            </p>

            {eligible && own && leaderboard ? (
                <SubmitScore
                    labels={labels}
                    locale={locale}
                    title={labels.submitTitle}
                    difficulty={summary.difficulty}
                    makePayload={(identity) => toPayload(mode.game, identity)}
                    initialIdentity={saved?.identity ?? ""}
                    leaderboard={leaderboard}
                    onBoards={onBoards}
                    onIdentity={onIdentity}
                    onSubmitted={mode.onSubmitted}
                />
            ) : null}

            <div className="sr-actions" data-armed={armed}>
                {mode.kind === "own" ? (
                    <>
                        {guide.next && guide.cleared ? (
                            <button
                                type="button"
                                className="sr-btn sr-btn--primary"
                                onClick={() => mode.onLevel(guide.next as Difficulty)}
                                disabled={!armed}
                                data-testid="sr-next-level"
                            >
                                {fill(labels.nextLevel, { level: labels.difficulty[guide.next] })}
                            </button>
                        ) : null}
                        <button
                            type="button"
                            className={guide.next && guide.cleared ? "sr-btn sr-btn--ghost" : "sr-btn sr-btn--primary"}
                            onClick={mode.onReplay}
                            disabled={!armed}
                        >
                            {labels.replay}
                        </button>
                        <button type="button" className="sr-btn sr-btn--ghost" onClick={mode.onMenu} disabled={!armed}>
                            {labels.backToRange}
                        </button>
                        {guide.lower ? (
                            <button
                                type="button"
                                className="sr-btn sr-btn--ghost"
                                onClick={() => mode.onLevel(guide.lower as Difficulty)}
                                disabled={!armed}
                            >
                                {fill(labels.stepDown, { level: labels.difficulty[guide.lower] })}
                            </button>
                        ) : null}
                    </>
                ) : (
                    <>
                        <button type="button" className="sr-btn sr-btn--primary" onClick={mode.onBeat}>
                            {labels.beatIt}
                        </button>
                        <button type="button" className="sr-btn sr-btn--ghost" onClick={mode.onMenu}>
                            {labels.backToRange}
                        </button>
                    </>
                )}
                <ShareButton
                    text={shareText}
                    label={own ? labels.share : labels.shareSession}
                    copied={labels.shareCopied}
                />
                {returnLink}
            </div>
            {own && feedbackLink ? <p className="sr-feedback">{feedbackLink}</p> : null}
        </div>
    );
}

/** A `#r=` link that does not hold a legal session (truncated, or made under older rules). */
export function InvalidRun({ labels, onMenu }: { labels: SageRangeLabels; onMenu: () => void }) {
    return (
        <div className="sr-screen sr-results">
            <h1 className="sr-heading sr-heading--xl">{labels.sharedTitle}</h1>
            <p className="sr-lead">{labels.sharedInvalid}</p>
            <div className="sr-actions">
                <button type="button" className="sr-btn sr-btn--primary" onClick={onMenu}>
                    {labels.backToRange}
                </button>
            </div>
        </div>
    );
}

/** Sends one session (live, or the stored personal best) to the leaderboard under a Steam profile. */
function SubmitScore({
    labels,
    locale,
    title,
    difficulty,
    makePayload,
    initialIdentity,
    leaderboard,
    onBoards,
    onIdentity,
    onSubmitted,
}: {
    labels: SageRangeLabels;
    locale: string;
    title: string;
    difficulty: Difficulty;
    makePayload: (identity: string) => SubmissionPayload;
    initialIdentity: string;
    leaderboard: SageRangeLeaderboard;
    onBoards: (b: Boards) => void;
    onIdentity: (identity: string) => void;
    onSubmitted: (name: string) => void;
}) {
    const [identity, setIdentity] = useState(initialIdentity);
    const [status, setStatus] = useState<
        { kind: "idle" | "sending" } | { kind: "error"; message: string } | { kind: "done"; rank: number | null }
    >({ kind: "idle" });
    const [entries, setEntries] = useState<Boards | null>(null);
    const hintId = useId();
    const errorId = useId();

    const submit = async (e: FormEvent) => {
        e.preventDefault();
        const value = identity.trim();
        if (value.length === 0 || value.length > IDENTITY_MAX) {
            setStatus({ kind: "error", message: labels.profileInvalid });
            return;
        }
        setStatus({ kind: "sending" });
        onIdentity(value);
        const result = await leaderboard.submit(makePayload(value)).catch(() => null);
        if (!result || !result.ok) {
            const messages: Record<string, string> = {
                identity: labels.profileInvalid,
                name: labels.nameBlocked,
                steam: labels.steamUnavailable,
                rejected: labels.submitRejected,
                duplicate: labels.submitDuplicate,
            };
            setStatus({ kind: "error", message: (result && messages[result.error]) || labels.submitError });
            return;
        }
        setEntries(result.boards);
        onBoards(result.boards);
        setStatus({ kind: "done", rank: result.rank });
        onSubmitted(result.name);
    };

    if (status.kind === "done") {
        return (
            <section className="sr-panel sr-submit">
                <p className="sr-badge">
                    {status.rank === null ? labels.submitNotRanked : fill(labels.submitted, { rank: status.rank })}
                </p>
                <Board
                    entries={entries ? entries[difficulty] : []}
                    labels={labels}
                    locale={locale}
                    highlight={status.rank}
                />
            </section>
        );
    }
    return (
        <form className="sr-panel sr-submit" onSubmit={submit}>
            <h2 className="sr-heading">{title}</h2>
            <label className="sr-field">
                <span>{labels.profileLabel}</span>
                <input
                    type="url"
                    inputMode="url"
                    value={identity}
                    onChange={(e) => setIdentity(e.target.value)}
                    maxLength={IDENTITY_MAX}
                    placeholder={labels.profilePlaceholder}
                    autoComplete="url"
                    spellCheck={false}
                    aria-describedby={status.kind === "error" ? `${errorId} ${hintId}` : hintId}
                    aria-invalid={status.kind === "error" || undefined}
                />
            </label>
            <p id={hintId} className="sr-muted">
                {labels.profileHint}
            </p>
            {status.kind === "error" ? (
                <p id={errorId} className="sr-error" role="alert">
                    {status.message}
                </p>
            ) : null}
            <button type="submit" className="sr-btn sr-btn--primary" disabled={status.kind === "sending"}>
                {status.kind === "sending" ? labels.submitting : labels.submit}
            </button>
        </form>
    );
}

export function MobileNotice({ labels }: { labels: SageRangeLabels }) {
    return (
        <div className="sr-screen sr-mobile">
            <TargetIcon kind="valid" />
            <h1 className="sr-title">{labels.title}</h1>
            <p className="sr-motto">{labels.motto}</p>
            <h2 className="sr-heading">{labels.mobileTitle}</h2>
            <p className="sr-lead">{labels.mobileText}</p>
            <ShareButton text={labels.title} label={labels.mobileCopy} copied={labels.shareCopied} />
        </div>
    );
}
