"use client";
import { LOCALES, type LocaleCode } from "@/constants/site";
import { routing, usePathname, useRouter } from "@/i18n/routing";
import { cn } from "@/lib/cn";
import { switchTarget } from "@/lib/locale-switch";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";

// Type derived from routing: matches exactly what `replace` expects as its `locale` option,
// whether or not next-intl preserves the `routing.locales` literals. Single source of truth.
type ActiveLocale = (typeof routing.locales)[number];

// Locale switch: `pathname` (logical key, from next-intl's usePathname) as
// 1st argument; `locale` + `scroll` as 2nd argument (options). Never put `locale`
// in the `to` object: its type only includes { pathname, query? } (see TS error 2353).
//
// Keyboard: a disclosure (button + list of buttons), not an ARIA listbox/menu: Tab / Shift+Tab move
// through the languages, Enter/Space pick one (native buttons), Escape closes and gives focus back to
// the toggle. Listbox roles would promise arrow-key navigation the widget does not have.
export function LanguageSwitcher() {
    const locale = useLocale();
    const t = useTranslations("showcase");
    const router = useRouter();
    const pathname = usePathname();
    const [open, setOpen] = useState(false);
    const ref = useRef<HTMLDivElement>(null);
    const btnRef = useRef<HTMLButtonElement>(null);
    const menuId = useId();
    // Only the served locales (NEXT_PUBLIC_LOCALES) are offered.
    const served = LOCALES.filter((l) => l.active);
    const current = served.find((l) => l.code === locale) ?? served[0];

    // Close on outside click: DOM subscription (external system) => legitimate effect.
    useEffect(() => {
        if (!open) return;
        const onDoc = (e: MouseEvent) => {
            if (!ref.current?.contains(e.target as Node)) setOpen(false);
        };
        document.addEventListener("mousedown", onDoc);
        return () => document.removeEventListener("mousedown", onDoc);
    }, [open]);

    const switchTo = (code: LocaleCode) => {
        setOpen(false);
        // Runtime guard: only served locales are listed, this also protects against a future change.
        if (!(routing.locales as readonly string[]).includes(code)) return;
        // A dynamic route (translated article slug) takes its param from the page's hreflang
        // alternate for `code`, read at click time from <head> (lib/locale-switch.ts).
        const alternate = document.querySelector<HTMLLinkElement>(`link[rel="alternate"][hreflang="${code}"]`);
        // A listing page route keeps the number of the current URL (lib/locale-switch.ts).
        const target = switchTarget(pathname, alternate?.href ?? null, window.location.pathname);
        router.replace(target as Parameters<typeof router.replace>[0], { locale: code as ActiveLocale, scroll: false });
    };

    const onKeyDown = (e: KeyboardEvent) => {
        if (e.key !== "Escape" || !open) return;
        e.preventDefault();
        setOpen(false);
        btnRef.current?.focus();
    };

    return (
        <div className="lang" ref={ref} onKeyDown={onKeyDown}>
            <button
                ref={btnRef}
                type="button"
                className="lang__btn"
                aria-expanded={open}
                aria-controls={open ? menuId : undefined}
                onClick={() => setOpen((o) => !o)}
            >
                {/* Accessible name = "<label> <CODE>": it CONTAINS the visible text (WCAG 2.5.3, axe
                    label-content-name-mismatch), which an aria-label replacing "FR" did not. */}
                <span className="sr-only">{t("langLabel")}</span>
                <span className="lang__flag" aria-hidden="true">
                    {current.flag}
                </span>
                <span>{current.code.toUpperCase()}</span>
                <span className="lang__caret" aria-hidden="true">
                    ▾
                </span>
            </button>
            {open && (
                <ul id={menuId} className="lang__menu">
                    {served.map((l) => (
                        <li key={l.code}>
                            <button
                                type="button"
                                aria-current={l.code === locale ? "true" : undefined}
                                className={cn("lang__opt", l.code === locale && "is-active")}
                                onClick={() => switchTo(l.code)}
                            >
                                <span aria-hidden="true">{l.flag}</span>
                                <span>{l.native}</span>
                            </button>
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
}
