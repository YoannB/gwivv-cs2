import { Band, BrandIcon } from "@/components/ui";
import { BRAND_ACCENT_FROM, SITE_NAME, SOCIAL_LINKS } from "@/constants/site";
import { getTranslations } from "next-intl/server";
import Image from "next/image";

const HERO_SCENE = "/images/hero-scene.webp";

// Player identity: eyebrow, brand word, signature, short intro and the platform links, over the
// scene (a full-bleed Band: picture faded at its bottom, --bg-0 shade on the copy side; tuning in
// styles/home/hero.css) with the player illustration on the right (public/images/).
// Server Component: static, no interaction.
export async function Hero({ locale }: { locale: string }) {
    const t = await getTranslations({ locale, namespace: "hero" });
    const tc = await getTranslations({ locale, namespace: "common" });
    return (
        <Band
            image={HERO_SCENE}
            position="right center"
            mobilePosition="70% center"
            fade={["bottom"]}
            shade="left"
            id="profile"
            ariaLabelledby="hero-title"
            className="hero"
        >
            {/* The scene is the page's Largest Contentful Paint (PageSpeed, mobile and desktop), but a
                CSS background is only found once the stylesheet applies: this preload, which React
                hoists into <head>, starts it with the document. A rendered element, not
                ReactDOM.preload(): from this async Server Component that call only reached the RSC
                payload, applied after hydration. */}
            <link rel="preload" as="image" href={HERO_SCENE} fetchPriority="high" />
            <div className="hero__inner">
                <div className="hero__copy">
                    <p className="hero__eyebrow">{t("eyebrow")}</p>
                    <h1 id="hero-title" className="hero__title">
                        {SITE_NAME.slice(0, BRAND_ACCENT_FROM)}
                        <span className="hero__title-accent">{SITE_NAME.slice(BRAND_ACCENT_FROM)}</span>
                    </h1>
                    {/* The signature is the same French line in every locale. */}
                    <p className="hero__motto" lang="fr">
                        {t("motto")}
                    </p>
                    <p className="hero__intro">{t("intro")}</p>
                    <ul className="hero__social" aria-label={t("socialLabel")}>
                        {SOCIAL_LINKS.map((link) => (
                            <li key={link.id}>
                                <a
                                    className={`hero__social-link hero__social-link--${link.id}`}
                                    href={link.href}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                >
                                    <BrandIcon id={link.id} />
                                    <span>{link.label}</span>
                                    <span className="sr-only"> {tc("newTab")}</span>
                                </a>
                            </li>
                        ))}
                    </ul>
                </div>
                <div className="hero__figure">
                    {/* Above the fold, so eager, but not preloaded: a preload would take bandwidth
                        from the scene, which is the LCP. */}
                    <Image
                        className="hero__character"
                        src="/images/hero-character.webp"
                        alt={t("illustrationAlt")}
                        width={1536}
                        height={1024}
                        sizes="(max-width: 900px) 100vw, 60vw"
                        loading="eager"
                    />
                </div>
            </div>
        </Band>
    );
}
