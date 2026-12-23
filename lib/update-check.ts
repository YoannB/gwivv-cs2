// Update detection (docs/architecture.md → Update notice): is the published deploy still the one
// this tab runs? No React here; hooks/use-update-check.ts wires it to the page.
// Relative imports only: constants/site.ts (read by next.config.ts) imports the types below.
import { LOCAL_DEPLOY_ID } from "./deploy-id";
import { readUpdateTarget, writeUpdateTarget } from "./storage";

/** `off`: no check, no notice. `banner`: a bar that never blocks. `blocking`: a dialog to click. */
export type UpdateNoticeMode = "off" | "banner" | "blocking";

/** A standalone module (e.g. a game) with its own version (constants/site.ts MODULES). */
export interface SiteModule {
    readonly id: string;
    readonly version: string;
    /** Its release notes: an internal route or an https URL; null = no link. */
    readonly notesHref: string | null;
}
export type ModuleVersions = Readonly<Record<string, string>>;
export const moduleVersions = (modules: readonly SiteModule[]): ModuleVersions =>
    Object.fromEntries(modules.map((m) => [m.id, m.version]));

export interface DeployInfo {
    readonly deployId: string;
    readonly modules: ModuleVersions;
}
export interface AvailableUpdate {
    readonly deployId: string;
    /** The first module this tab knows whose version changed; null = the generic message. */
    readonly module: { readonly id: string; readonly version: string } | null;
    /** This tab already reloaded for that deploy and still runs another one: never block again. */
    readonly retried: boolean;
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

/** Reads /version.json defensively: null when it is not a real deploy's answer. */
export function parseDeployInfo(data: unknown): DeployInfo | null {
    if (!isRecord(data) || typeof data.deployId !== "string") return null;
    if (data.deployId === "" || data.deployId === LOCAL_DEPLOY_ID) return null;
    const modules = isRecord(data.modules) ? Object.entries(data.modules) : [];
    return {
        deployId: data.deployId,
        modules: Object.fromEntries(modules.filter((e): e is [string, string] => typeof e[1] === "string")),
    };
}

/** Any other deploy id is an update, a rollback included. null = this tab is up to date. */
export function findUpdate(
    running: DeployInfo,
    latest: DeployInfo,
    retriedTarget: string | null,
): AvailableUpdate | null {
    if (latest.deployId === running.deployId) return null;
    const id = Object.keys(running.modules).find(
        (key) => latest.modules[key] !== undefined && latest.modules[key] !== running.modules[key],
    );
    return {
        deployId: latest.deployId,
        module: id === undefined ? null : { id, version: latest.modules[id] },
        retried: retriedTarget === latest.deployId,
    };
}

const REQUEST_TIMEOUT_MS = 10_000;

/** GET /version.json; null on any failure (offline, error, timeout): a check never throws. */
export async function fetchDeployInfo(): Promise<DeployInfo | null> {
    try {
        const res = await fetch("/version.json", {
            cache: "no-store",
            signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        });
        return res.ok ? parseDeployInfo(await res.json()) : null;
    } catch {
        return null;
    }
}

/** Clicks and key presses check at most once per interval. There is no timer. */
export const CHECK_INTERVAL_MS = 5 * 60_000;
/** A key action never waits longer than this for the answer. */
export const KEY_ACTION_WAIT_MS = 1500;

/** The update found, null = up to date, undefined = unknown (not checked, or failed): keep what is shown. */
export type CheckResult = AvailableUpdate | null | undefined;

export function createUpdateChecker(running: DeployInfo) {
    let lastCheckAt: number | null = null;
    let inFlight: Promise<CheckResult> | null = null;

    const request = async (): Promise<CheckResult> => {
        const latest = await fetchDeployInfo();
        inFlight = null;
        return latest === null ? undefined : findUpdate(running, latest, readUpdateTarget());
    };
    /** Checks now (tab return, key action). Simultaneous calls share one request. */
    const check = (): Promise<CheckResult> => {
        if (running.deployId === LOCAL_DEPLOY_ID) return Promise.resolve(undefined);
        if (inFlight === null) {
            lastCheckAt = Date.now();
            inFlight = request();
        }
        return inFlight;
    };
    /** Checks only when the last check is older than the interval (click, key press). */
    const checkIfDue = (): Promise<CheckResult> =>
        lastCheckAt !== null && Date.now() - lastCheckAt < CHECK_INTERVAL_MS ? Promise.resolve(undefined) : check();

    return { check, checkIfDue };
}

export interface NoticeContext {
    readonly update: AvailableUpdate | null;
    /** Active useUpdateHold (a game being played). */
    readonly holds: number;
    /** Dirty useDirtyGuard inputs on the page. */
    readonly dirtyInputs: number;
    readonly aiPending: boolean;
}

/** What the visitor sees now. */
export function noticeView(mode: UpdateNoticeMode, context: NoticeContext): "none" | "bar" | "dialog" {
    const { update, holds, dirtyInputs, aiPending } = context;
    if (mode === "off" || update === null || holds > 0) return "none";
    return mode === "blocking" && !update.retried && dirtyInputs === 0 && !aiPending ? "dialog" : "bar";
}

/** A normal reload, on the visitor's click only. Remembers its target, so it cannot loop. */
export function reloadForUpdate(deployId: string): void {
    writeUpdateTarget(deployId);
    window.location.reload();
}
