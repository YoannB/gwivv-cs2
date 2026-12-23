"use client";
import { Logo, NavPending } from "@/components/ui";
import {
    BASE_APP_URL,
    BRAND_ACCENT_FROM,
    CONSENT_REQUIRED,
    GITHUB_LINK_ENABLED,
    GITHUB_URL,
    MADE_WITH_AXONS,
    NAV,
    SITE_NAME,
    SITE_VERSION,
    SITE_VERSION_DISPLAY,
} from "@/constants/site";
import { useCookieConsent } from "@/hooks/use-consent";
import { Link } from "@/i18n/routing";
import { AXONS_URL } from "@/lib/axons";
import { useTranslations } from "next-intl";

// Site version, discreet: a link when SITE_VERSION_DISPLAY.href is set, else plain text.
function SiteVersion() {
    const t = useTranslations("footer");
    const { enabled, href } = SITE_VERSION_DISPLAY;
    if (!enabled || SITE_VERSION === "") return null;
    const label = t("version", { version: SITE_VERSION });
    return href === null ? (
        <span className="muted">{label}</span>
    ) : (
        <a href={href} target="_blank" rel="noopener noreferrer">
            {label}
        </a>
    );
}

// `footer.poweredBy` (optional message, rich tags <next> and <netlify>) adds a credits line.
export function Footer() {
    const t = useTranslations("footer");
    const tn = useTranslations("nav");
    const tc = useTranslations("cookie");
    const { reopen } = useCookieConsent();
    return (
        <footer className="site-footer">
            <div className="container site-footer__grid">
                <div>
                    <Link href="/" className="brand">
                        <Logo size={26} />
                        <span>
                            {SITE_NAME.slice(0, BRAND_ACCENT_FROM)}
                            <b>{SITE_NAME.slice(BRAND_ACCENT_FROM)}</b>
                        </span>
                        <NavPending />
                    </Link>
                    <p className="muted">{t("tagline")}</p>
                </div>
                <nav className="site-footer__nav" aria-label={tn("footerLabel")}>
                    {NAV.map((n) => (
                        <Link key={n.href} href={n.href as "/"}>
                            {tn(n.key.split(".")[1] as "home")}
                            <NavPending />
                        </Link>
                    ))}
                </nav>
                <div className="site-footer__meta">
                    {/* CNIL: the choice stays revocable from every page. */}
                    {CONSENT_REQUIRED ? (
                        <button type="button" className="site-footer__link-btn" onClick={reopen}>
                            {tc("manage")}
                        </button>
                    ) : null}
                    {GITHUB_LINK_ENABLED ? (
                        <a href={GITHUB_URL} target="_blank" rel="noopener noreferrer">
                            GitHub
                        </a>
                    ) : null}
                    {t.has("poweredBy") ? (
                        <span className="muted">
                            {t.rich("poweredBy", {
                                next: (c) => <b>{c}</b>,
                                netlify: (c) => <b>{c}</b>,
                            })}
                        </span>
                    ) : null}
                    {MADE_WITH_AXONS ? (
                        <span className="muted">
                            {t.rich("madeWith", {
                                axons: (c) => (
                                    <a href={AXONS_URL} target="_blank" rel="noopener noreferrer">
                                        {c}
                                    </a>
                                ),
                            })}
                        </span>
                    ) : null}
                    <SiteVersion />
                    <span className="muted">{t("rights", { year: new Date().getFullYear(), site: SITE_NAME })}</span>
                </div>
            </div>
            {/* `footer.notice` (optional message, rich tag <axons>): the fan-site / demo notice. */}
            {t.has("notice") ? (
                <p className="container site-footer__notice muted">
                    {t.rich("notice", {
                        axons: (c) => (
                            <a href={BASE_APP_URL} target="_blank" rel="noopener noreferrer">
                                {c}
                            </a>
                        ),
                    })}
                </p>
            ) : null}
        </footer>
    );
}
