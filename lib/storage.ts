// Defensive localStorage access (SSR / private mode).
export function readLS<T>(key: string, fallback: T): T {
    if (typeof window === "undefined") return fallback;
    try {
        const v = window.localStorage.getItem(key);
        return v ? (JSON.parse(v) as T) : fallback;
    } catch {
        return fallback;
    }
}
export function writeLS(key: string, value: unknown) {
    if (typeof window === "undefined") return;
    try {
        window.localStorage.setItem(key, JSON.stringify(value));
    } catch {
        /* quota / private mode */
    }
}
// Every localStorage key of the app, declared here only (docs/react-effects.md → Theme persistence).
// Code reads them from here, never from a string literal; two features never share a key.
export const LS_USAGE = "usage";
export const LS_THEME_MODE = "theme-mode";
// SAGE RANGE: personal bests and the last leaderboard tag (games/sage-range/core/saved.ts).
export const LS_SAGE_RANGE = "sage-range";
// sessionStorage (one tab, survives a reload): the deploy the visitor last reloaded for, so an old
// version coming back is never blocking twice (docs/architecture.md → Update notice).
const SS_UPDATE_TARGET = "update-target";
export function readUpdateTarget(): string | null {
    try {
        return window.sessionStorage.getItem(SS_UPDATE_TARGET);
    } catch {
        return null;
    }
}
export function writeUpdateTarget(deployId: string) {
    try {
        window.sessionStorage.setItem(SS_UPDATE_TARGET, deployId);
    } catch {
        /* private mode */
    }
}
