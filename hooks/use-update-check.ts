"use client";
import { MODULES, UPDATE_NOTICE } from "@/constants/site";
import { DEPLOY_ID } from "@/lib/deploy-id";
import type { Store } from "@/lib/store";
import {
    createUpdateChecker,
    KEY_ACTION_WAIT_MS,
    moduleVersions,
    noticeView,
    type CheckResult,
} from "@/lib/update-check";
import { useCallback, useContext, useEffect } from "react";
import { StoreContext, useStore } from "./use-store";

// Update notice (docs/architecture.md → Update notice). One checker per document: what this tab
// runs is inlined in its bundle. It is only called from browser events, never while rendering.
const checker = createUpdateChecker({ deployId: DEPLOY_ID, modules: moduleVersions(MODULES) });

async function apply(store: Store, result: Promise<CheckResult>) {
    const update = await result;
    if (update !== undefined) store.setAvailableUpdate(update);
}

/** The page's own checks: return to the tab, and clicks or key presses (at most every 5 minutes). */
export function useUpdateChecks() {
    const store = useStore();
    useEffect(() => {
        const onInteraction = () => void apply(store, checker.checkIfDue());
        const onVisibility = () => {
            if (document.visibilityState === "visible") void apply(store, checker.check());
        };
        // Capture: a component that stops the propagation does not hide the interaction.
        document.addEventListener("click", onInteraction, true);
        document.addEventListener("keydown", onInteraction, true);
        document.addEventListener("visibilitychange", onVisibility);
        return () => {
            document.removeEventListener("click", onInteraction, true);
            document.removeEventListener("keydown", onInteraction, true);
            document.removeEventListener("visibilitychange", onVisibility);
        };
    }, [store]);
}

/**
 * Before a key action ("New game"): `if (!(await checkForUpdate())) return;`. Resolves to false only
 * when the blocking dialog is now shown. Never rejects; an answer slower than 1.5 s is not waited for.
 */
export function useCheckForUpdate(): () => Promise<boolean> {
    const store = useStore();
    return useCallback(async () => {
        if (UPDATE_NOTICE === "off") return true;
        let timer: number | undefined;
        const slow = new Promise<void>((resolve) => {
            timer = window.setTimeout(resolve, KEY_ACTION_WAIT_MS);
        });
        await Promise.race([apply(store, checker.check()), slow]);
        window.clearTimeout(timer);
        const { availableUpdate: update, updateHolds: holds, dirtyInputs, aiPending } = store.getState();
        return noticeView(UPDATE_NOTICE, { update, holds, dirtyInputs, aiPending }) !== "dialog";
    }, [store]);
}

/** While `active` (a game being played), no update notice shows; it appears when the hold ends. */
export function useUpdateHold(active: boolean) {
    const store = useStore();
    useEffect(() => (active ? store.holdUpdateNotice() : undefined), [store, active]);
}

/** Declares a dirty input to the update notice (useDirtyGuard does it for its callers). */
export function useDirtyInput(isDirty: boolean) {
    // No provider (an isolated test, a story): nothing to tell.
    const store = useContext(StoreContext);
    useEffect(() => (isDirty ? store?.addDirtyInput() : undefined), [store, isDirty]);
}
