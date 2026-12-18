// Sage Range's `renderFeedbackLink` prop and the score help, rendered in jsdom with a real React root
// and the real English labels: the game hands the host its context (screen, level, CS2 sensitivity),
// shows the link on the start screen and on the player's own results only, and fills the score help
// from the rules (SCORE_FACTS), closed by default.
import { SageRange, type SageRangeFeedbackContext, type SageRangeLabels } from "@/games/sage-range";
import { LEVEL_SCORE_FACTS, SCORE_FACTS } from "@/games/sage-range/core/config";
import { replay } from "@/games/sage-range/core/submission";
import { summarize } from "@/games/sage-range/core/summary";
import { ResultsScreen, type ResultsMode } from "@/games/sage-range/ui/screens";
import messages from "@/messages/en.json";
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

const labels = { ...messages.range.game, newTab: messages.common.newTab } as SageRangeLabels;

// The start screen's little canvases (target icons) draw nothing in jsdom: no canvas package.
beforeAll(() => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
});

let root: Root | null = null;
let container: HTMLDivElement;

function render(ui: ReactNode) {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => root!.render(ui));
    return container;
}

afterEach(() => {
    act(() => root?.unmount());
    root = null;
    container.remove();
});

// The host's link back to its profile (a plain span: no navigation in this test).
const renderReturnLink = ({ className, children }: { className: string; children: ReactNode }) => (
    <span className={className}>{children}</span>
);

type FeedbackProps = { className: string; children: ReactNode; context: SageRangeFeedbackContext };
const feedbackSpy = () =>
    vi.fn(({ className, children, context }: FeedbackProps) => (
        <button type="button" className={className} data-context={JSON.stringify(context)}>
            {children}
        </button>
    ));

describe("renderFeedbackLink on the start screen", () => {
    it("passes the selected level and the saved CS2 sensitivity", () => {
        const renderFeedbackLink = feedbackSpy();
        const storage = {
            load: () => ({ selected: "regular", cleared: ["recruit"], settings: { cs2Sensitivity: 1.25 } }),
            save: () => {},
        };
        const el = render(
            <SageRange
                labels={labels}
                locale="en"
                storage={storage}
                renderReturnLink={renderReturnLink}
                renderFeedbackLink={renderFeedbackLink}
            />,
        );
        const link = el.querySelector<HTMLButtonElement>(".sr-start .sr-feedback .sr-feedback__link");
        expect(link?.textContent).toBe(labels.feedback);
        expect(JSON.parse(link!.dataset.context!)).toEqual({
            screen: "start",
            difficulty: "regular",
            sensitivity: 1.25,
        });
    });

    it("defaults to the first level and sensitivity 1 without saved data", () => {
        const renderFeedbackLink = feedbackSpy();
        render(
            <SageRange
                labels={labels}
                locale="en"
                renderReturnLink={renderReturnLink}
                renderFeedbackLink={renderFeedbackLink}
            />,
        );
        expect(renderFeedbackLink).toHaveBeenLastCalledWith(
            expect.objectContaining({ context: { screen: "start", difficulty: "recruit", sensitivity: 1 } }),
        );
    });

    it("renders no feedback line when the host gives no renderer", () => {
        const el = render(<SageRange labels={labels} locale="en" renderReturnLink={renderReturnLink} />);
        expect(el.querySelector(".sr-start")).not.toBeNull();
        expect(el.querySelector(".sr-feedback")).toBeNull();
    });
});

describe("score help", () => {
    it("is closed by default and filled from the rules", () => {
        const el = render(<SageRange labels={labels} locale="en" renderReturnLink={renderReturnLink} />);
        const help = el.querySelector<HTMLDetailsElement>(".sr-score-help")!;
        expect(help.open).toBe(false);
        expect(help.querySelector("summary")!.textContent).toBe(labels.scoreHelpTitle);
        const text = help.querySelector("ul")!.textContent!;
        expect(text).not.toMatch(/\{\w+\}/);
        for (const value of [SCORE_FACTS.kill, SCORE_FACTS.speed, SCORE_FACTS.speedFloorMs, SCORE_FACTS.decoy]) {
            expect(text).toContain(String(value));
        }
        expect(help.querySelectorAll("ul:first-of-type > li")).toHaveLength(labels.scoreHelp.length);
    });

    it("adds one line per level, filled from that level's rules", () => {
        const el = render(<SageRange labels={labels} locale="en" renderReturnLink={renderReturnLink} />);
        const lines = el.querySelectorAll<HTMLLIElement>("[data-testid='sr-score-help-levels'] li");
        expect([...lines].map((li) => li.dataset.level)).toEqual(["recruit", "regular", "elite"]);
        for (const li of lines) {
            const level = li.dataset.level as keyof typeof LEVEL_SCORE_FACTS;
            expect(li.textContent).not.toMatch(/\{\w+\}/);
            expect(li.textContent).toContain(labels.difficulty[level]);
            expect(li.textContent).toContain(
                `${new Intl.NumberFormat("en").format(LEVEL_SCORE_FACTS[level].windowMs)} ms`,
            );
        }
    });
});

describe("renderFeedbackLink on the results", () => {
    const game = replay("elite", 5, []);
    const summary = summarize(game);
    const noop = () => {};
    const own: ResultsMode = {
        kind: "own",
        game,
        newBest: false,
        training: true,
        canSubmit: false,
        refused: false,
        onReplay: noop,
        onMenu: noop,
        onLevel: noop,
        onSubmitted: noop,
    };
    const results = (mode: ResultsMode) => (
        <ResultsScreen
            labels={labels}
            locale="en"
            summary={summary}
            mode={mode}
            saved={null}
            boards={null}
            onBoards={noop}
            onIdentity={noop}
            returnLink={null}
            feedbackLink={<button type="button" className="sr-feedback__link" />}
        />
    );

    it("shows the host's link on the player's own results", () => {
        const el = render(results(own));
        expect(el.querySelector(".sr-results .sr-feedback .sr-feedback__link")).not.toBeNull();
    });

    it("hides it on someone else's shared session", () => {
        const el = render(results({ kind: "shared", name: "", onBeat: noop, onMenu: noop }));
        expect(el.querySelector(".sr-feedback")).toBeNull();
    });
});
