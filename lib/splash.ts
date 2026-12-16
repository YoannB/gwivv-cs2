// Settings of the pre-hydration splash (SPLASH in constants/site.ts, docs/seo-layout.md →
// Pre-hydration splash). Pure: validated at module load, so a bad value fails the build.

export interface SplashConfig {
    /** false = no splash at all (no node rendered, no timer). */
    readonly enabled: boolean;
    /** The logo (class `.splash-logo`, animated by CSS) above the bar. */
    readonly logo: boolean;
    /** The animated progress bar. */
    readonly bar: boolean;
    /**
     * Safety net, in ms: the splash fades out after this delay even if hydration has not happened
     * (slow or blocked JS). It still leaves on hydration when that comes first.
     */
    readonly maxMs: number;
}

/** Smallest accepted maxMs: below it the splash would cut any logo animation short. */
export const SPLASH_MIN_MS = 500;

/** Throws when `maxMs` is not an integer >= SPLASH_MIN_MS; returns the config unchanged. */
export function validateSplash<T extends SplashConfig>(splash: T): T {
    if (!Number.isInteger(splash.maxMs) || splash.maxMs < SPLASH_MIN_MS) {
        throw new Error(`SPLASH.maxMs must be an integer >= ${SPLASH_MIN_MS} (got ${String(splash.maxMs)})`);
    }
    return splash;
}
