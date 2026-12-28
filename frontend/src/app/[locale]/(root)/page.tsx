import { Metadata } from "next";
import { pageMetadata } from "@/i18n/alternates";
import LandingJsonLd from "@/app/[locale]/(root)/components/json-ld";
import SavedLocaleRedirect from "@/app/[locale]/(root)/components/saved-locale-redirect";
import BelowTheFold from "@/app/[locale]/(root)/components/sections/below-the-fold";
import HeroSection from "@/app/[locale]/(root)/components/sections/hero/hero-section";
import StatsBand from "@/app/[locale]/(root)/components/sections/stats-band";
import HowItWorksSection from "@/app/[locale]/(root)/components/sections/how-it-works-section";
import FeaturesSection from "@/app/[locale]/(root)/components/sections/feature-cards/features-section";
import PriceHistorySection from "@/app/[locale]/(root)/components/sections/price-history-section";
import StoresSection from "@/app/[locale]/(root)/components/sections/stores/stores-section";
import PwaSection from "@/app/[locale]/(root)/components/sections/pwa-section";
import PricingSection from "@/app/[locale]/(root)/components/sections/pricing/pricing-section";
import FaqSection from "@/app/[locale]/(root)/components/sections/faq-section";
import FinalCtaSection from "@/app/[locale]/(root)/components/sections/final-cta-section";
import ScrollCue from "@/components/custom/fab/scroll-cue";

export function generateMetadata(): Promise<Metadata> {
  return pageMetadata("landing", "/");
}

export default function Home() {
  return (
    <div className="space-y-14 pb-10">
      <LandingJsonLd />
      <SavedLocaleRedirect />

      <HeroSection />
      <StatsBand />
      <BelowTheFold phoneHeight={800} wideHeight={325}>
        <HowItWorksSection />
      </BelowTheFold>
      <BelowTheFold phoneHeight={1570} wideHeight={630}>
        <FeaturesSection />
      </BelowTheFold>
      <BelowTheFold phoneHeight={376} wideHeight={332}>
        <PriceHistorySection />
      </BelowTheFold>
      <BelowTheFold phoneHeight={250} wideHeight={206}>
        <StoresSection />
      </BelowTheFold>
      <BelowTheFold phoneHeight={690} wideHeight={434}>
        <PwaSection />
      </BelowTheFold>
      <BelowTheFold phoneHeight={730} wideHeight={456}>
        <PricingSection />
      </BelowTheFold>
      {/* TODO: Add the "Zajedno gradimo PingAI" contributor and opted-in supporter section here. */}
      <BelowTheFold phoneHeight={522} wideHeight={502}>
        <FaqSection />
      </BelowTheFold>
      <BelowTheFold phoneHeight={320} wideHeight={272}>
        <FinalCtaSection />
      </BelowTheFold>

      <ScrollCue />
    </div>
  );
}
