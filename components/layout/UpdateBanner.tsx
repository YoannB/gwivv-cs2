"use client";
import { Button, ConfirmDialog, Dialog } from "@/components/ui";
import { MODULES } from "@/constants/site";
import { useAiPending, useAppSelector } from "@/hooks/use-store";
import { useUpdateChecks } from "@/hooks/use-update-check";
import { Link } from "@/i18n/routing";
import { noticeView, reloadForUpdate, type UpdateNoticeMode } from "@/lib/update-check";
import { useTranslations } from "next-intl";
import { useState } from "react";

const noop = () => {};

// Release notes of a module, in a new tab: this one may hold unsaved input.
function NotesLink({ href }: { href: string }) {
    const t = useTranslations("update");
    const tc = useTranslations("common");
    const props = { className: "update-bar__link", target: "_blank", rel: "noopener noreferrer" };
    const label = (
        <>
            {t("notes")}
            <span className="sr-only"> {tc("newTab")}</span>
        </>
    );
    return href.startsWith("/") ? (
        <Link href={href as "/"} {...props}>
            {label}
        </Link>
    ) : (
        <a href={href} {...props}>
            {label}
        </a>
    );
}

// "A new version is available" (docs/architecture.md → Update notice). The server and the hydration
// render see no update (server snapshot), so the live region starts empty: no mismatch, and its
// content is announced when it appears, without taking the focus.
export function UpdateBanner({ mode }: { mode: UpdateNoticeMode }) {
    useUpdateChecks();
    const t = useTranslations("update");
    const update = useAppSelector((s) => s.availableUpdate);
    const holds = useAppSelector((s) => s.updateHolds);
    const dirtyInputs = useAppSelector((s) => s.dirtyInputs);
    const aiPending = useAiPending();
    const [confirming, setConfirming] = useState(false);

    const view = noticeView(mode, { update, holds, dirtyInputs, aiPending });
    const reload = () => {
        if (update) reloadForUpdate(update.deployId);
    };
    // A module without its own sentence (messages update.modules.<id>) gets the generic one.
    const changed = update?.module && t.has(`modules.${update.module.id}`) ? update.module : null;
    const message = changed ? t(`modules.${changed.id}`, { version: changed.version }) : t("message");
    const notesHref = changed ? MODULES.find((m) => m.id === changed.id)?.notesHref : null;
    const notes = notesHref ? <NotesLink href={notesHref} /> : null;

    return (
        <>
            <div className="update-bar-region" role="status">
                {view === "bar" ? (
                    <div className="update-bar">
                        <p className="update-bar__text">
                            {message} {notes}
                        </p>
                        <Button size="sm" onClick={dirtyInputs > 0 ? () => setConfirming(true) : reload}>
                            {t("reload")}
                        </Button>
                    </div>
                ) : null}
            </div>
            <Dialog
                open={view === "dialog"}
                onClose={noop}
                dismissible={false}
                title={t("title")}
                footer={<Button onClick={reload}>{t("reload")}</Button>}
            >
                {message} {notes}
            </Dialog>
            <ConfirmDialog
                open={confirming && view === "bar"}
                onClose={() => setConfirming(false)}
                onConfirm={reload}
                title={t("confirmTitle")}
                message={t("confirmMessage")}
                confirmLabel={t("reload")}
                cancelLabel={t("cancel")}
            />
        </>
    );
}
