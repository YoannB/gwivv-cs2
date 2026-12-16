import { Hero } from "@/components/home/Hero";
import { Highlights } from "@/components/home/Highlights";
import { LatestClips } from "@/components/home/LatestClips";
import { Loadout } from "@/components/home/Loadout";
import { PlayerStats } from "@/components/home/PlayerStats";
import { RangeTeaser } from "@/components/home/RangeTeaser";
import { PageShell } from "@/components/layout/PageShell";

// The home body, rendered by app/[locale]/page.tsx (which keeps the `meta.home` metadata).
// Static Server Component, inside PageShell (PAGE_WIDTH "wide": the 1280px column). The hero and
// the Sage Range teaser that closes the page are full-bleed Bands (their pictures span the
// viewport, their copy stays in the column); between them: statistics, then highlights and
// loadout side by side (as in the mockups), then the latest clips.
export function Home({ locale }: { locale: string }) {
    return (
        <PageShell>
            <Hero locale={locale} />
            <div className="home-sections">
                <PlayerStats locale={locale} />
                <div className="home-row">
                    <Highlights locale={locale} />
                    <Loadout locale={locale} />
                </div>
                <LatestClips locale={locale} />
            </div>
            <RangeTeaser locale={locale} />
        </PageShell>
    );
}
