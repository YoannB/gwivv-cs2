"use client";
import type { AppState, Store } from "@/lib/store";
import { createContext, useContext, useSyncExternalStore } from "react";

export const StoreContext = createContext<Store | null>(null);

export function useStore(): Store {
    const s = useContext(StoreContext);
    if (!s) throw new Error("useStore must be used inside <AppStateProvider>.");
    return s;
}

// Selector subscription: the component re-renders only when the selected value changes
// (Object.is), not on every store update (a toast, the pending flag...). The store replaces only
// the fields it patches, so selecting a field (`s => s.toasts`) keeps its reference until that
// field changes. The selector must return a stored value or a primitive, never a new object or
// array built on each call (useSyncExternalStore would loop): select fields one by one instead.
// getServerState guarantees no hydration mismatch for client-only data (usage, consent)
// without effect or setState.
export function useAppSelector<T>(selector: (state: AppState) => T): T {
    const s = useStore();
    return useSyncExternalStore(
        s.subscribe,
        () => selector(s.getState()),
        () => selector(s.getServerState()),
    );
}

// Full snapshot: re-renders on every store change. Kept for compatibility; prefer
// useAppSelector or the field hooks below.
export function useAppState(): AppState {
    return useAppSelector((state) => state);
}
export function useThemeMode() {
    return useAppSelector((state) => state.themeMode);
}
export function useConsent() {
    return useAppSelector((state) => state.consent);
}
export function useConsentPromptOpen() {
    return useAppSelector((state) => state.consentPromptOpen);
}
export function useUsage() {
    return useAppSelector((state) => state.usage);
}
export function useAiPending() {
    return useAppSelector((state) => state.aiPending);
}
export function useAiPendingSince() {
    return useAppSelector((state) => state.aiPendingSince);
}
export function useToasts() {
    return useAppSelector((state) => state.toasts);
}
export function useVideoDismissed() {
    return useAppSelector((state) => state.videoDismissed);
}
