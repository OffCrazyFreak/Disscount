"use client";

import { Languages, Store, MapPin, WifiOff } from "lucide-react";
import { useTranslations } from "next-intl";

import { StaggerChildren } from "@/components/custom/animation/stagger-children";
import SettingsSection from "@/components/custom/settings/ui/settings-section";
import PinnedStoresGrid from "@/components/custom/settings/components/pinned-stores-grid";
import PinnedPlacesSelect from "@/components/custom/settings/components/pinned-places-select";
import OfflinePricesSettings from "@/components/custom/settings/components/offline-prices-settings";
import LanguageSelect from "@/components/custom/settings/components/language-select";
import { HAS_PRICE_API } from "@/lib/cijene-api/price-api/read-prices";

interface IPreferencesTabProps {
  // Onboarding reuses this tab outside the security provider the picker reads.
  showLanguage?: boolean;
}

export default function PreferencesTab({
  showLanguage = false,
}: IPreferencesTabProps) {
  const t = useTranslations("settings");

  return (
    <StaggerChildren className="space-y-8">
      <SettingsSection
        icon={Store}
        label={t("preferences.stores.label")}
        hint={t("preferences.stores.hint")}
      >
        <PinnedStoresGrid />
      </SettingsSection>

      <SettingsSection
        icon={MapPin}
        label={t("preferences.places.label")}
        hint={t("preferences.places.hint")}
      >
        <PinnedPlacesSelect />
      </SettingsSection>

      {/* Kept on this device at once, not with the form, so onboarding leaves it out as well. */}
      {showLanguage && HAS_PRICE_API && (
        <SettingsSection
          icon={WifiOff}
          label={t("preferences.offlinePrices.label")}
          hint={t("preferences.offlinePrices.hint")}
        >
          <OfflinePricesSettings />
        </SettingsSection>
      )}

      {showLanguage && (
        <SettingsSection
          icon={Languages}
          label={t("preferences.language.label")}
          hint={t("preferences.language.hint")}
        >
          <LanguageSelect />
        </SettingsSection>
      )}
    </StaggerChildren>
  );
}
