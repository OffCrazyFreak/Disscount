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
      <BelowTheFold className="[--skipped-height:800px] md:[--skipped-height:325px]">
        <HowItWorksSection />
      </BelowTheFold>
      <BelowTheFold className="[--skipped-height:1570px] sm:[--skipped-height:900px] lg:[--skipped-height:630px]">
        <FeaturesSection />
      </BelowTheFold>
      <BelowTheFold className="[--skipped-height:376px] sm:[--skipped-height:725px] md:[--skipped-height:332px]">
        <PriceHistorySection />
      </BelowTheFold>
      <BelowTheFold className="[--skipped-height:250px] sm:[--skipped-height:206px]">
        <StoresSection />
      </BelowTheFold>
      <BelowTheFold className="[--skipped-height:690px] md:[--skipped-height:434px]">
        <PwaSection />
      </BelowTheFold>
      <BelowTheFold className="[--skipped-height:730px] md:[--skipped-height:456px]">
        <PricingSection />
      </BelowTheFold>
      {/* TODO: Add the "Zajedno gradimo PingAI" contributor and opted-in supporter section here. */}
      <BelowTheFold className="[--skipped-height:522px] sm:[--skipped-height:502px]">
        <FaqSection />
      </BelowTheFold>
      <BelowTheFold className="[--skipped-height:320px] sm:[--skipped-height:272px]">
        <FinalCtaSection />
      </BelowTheFold>

      <ScrollCue />
    </div>
  );
}
