import { CookieBanner } from "@/components/layout/CookieBanner";
import { Footer } from "@/components/layout/Footer";
import { GtmScript } from "@/components/layout/GtmScript";
import { Header } from "@/components/layout/Header";
import { SiteBackground } from "@/components/layout/SiteBackground";
import { UpdateBanner } from "@/components/layout/UpdateBanner";
import { SplashLoader } from "@/components/ui";
import { UPDATE_NOTICE } from "@/constants/site";
import { CLIENT_MESSAGES } from "@/i18n/client-messages";
import { routing } from "@/i18n/routing";
import { pickMessages, type Messages } from "@/lib/client-messages";
import { AppProviders } from "@/providers/AppProviders";
import { hasLocale } from "next-intl";
import { getMessages, getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";

// Target of the skip link (and of any "back to content" anchor).
const MAIN_ID = "main";

// Segment layout: validates the locale, loads messages, sets up the providers and the chrome.
// <html>/<body> and the inline boot script live in app/layout.tsx (root).
export function generateStaticParams() {
    return routing.locales.map((locale) => ({ locale }));
}

export default async function LocaleLayout({
    children,
    params,
}: {
    children: ReactNode;
    params: Promise<{ locale: string }>;
}) {
    const { locale } = await params;
    if (!hasLocale(routing.locales, locale)) notFound();
    // Client Components only get the namespaces they read (i18n/client-messages.ts); Server
    // Components keep the full catalogue through getTranslations.
    const messages = pickMessages((await getMessages({ locale })) as Messages, CLIENT_MESSAGES);
    const t = await getTranslations({ locale, namespace: "common" });

    return (
        <AppProviders locale={locale} messages={messages} initialThemeMode="system" initialConsent={null}>
            {/* Skip link: the FIRST focusable element of every page, visually hidden until focused
          (styles/a11y.css). A plain <a> (no client routing): the browser moves focus to the target,
          which takes it because <main> has tabIndex={-1} (focusable by script/fragment only). */}
            <a href={`#${MAIN_ID}`} className="skip-link">
                {t("skipToContent")}
            </a>
            {/* Fixed site background of the wide page mode (null unless SITE_BACKGROUND is set). */}
            <SiteBackground />
            <Header />
            {UPDATE_NOTICE === "off" ? null : <UpdateBanner mode={UPDATE_NOTICE} />}
            <main id={MAIN_ID} tabIndex={-1}>
                {children}
            </main>
            <Footer />
            <CookieBanner />
            <GtmScript />
            {/* SplashLoader hides #app-splash (rendered by the root) via .is-leaving: non-destructive
          CSS mutation, never el.remove() (which would corrupt hydration). */}
            <SplashLoader />
        </AppProviders>
    );
}
