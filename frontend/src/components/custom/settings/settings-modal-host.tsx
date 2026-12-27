"use client";

import { useEffect, useRef } from "react";
import { FormProvider, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";

import { useModalUrl } from "@/lib/modal/use-modal-url";
import { useUser } from "@/context/user-context";
import { useFormDraft } from "@/hooks/state/use-form-draft";
import {
  SETTINGS_DRAFT_KEY,
  SettingsFormValues,
  settingsFormSchema,
} from "@/components/custom/settings/settings-schema";
import { useSettingsDefaults } from "@/components/custom/settings/hooks/use-settings-defaults";
import { useLastSettingsTarget } from "@/components/custom/settings/hooks/use-last-settings-target";
import { useSettingsSave } from "@/components/custom/settings/hooks/use-settings-save";
import { followSavedValues } from "@/components/custom/settings/hooks/follow-saved-values";
import { useUsernameFix } from "@/components/custom/settings/hooks/use-username-fix";
import { useAvatarDraft } from "@/components/custom/settings/hooks/use-avatar-draft";
import SettingsUiProvider from "@/components/custom/settings/settings-context";
import SettingsModal from "@/components/custom/settings/settings-modal";
import OnboardingWizard from "@/components/custom/settings/onboarding/onboarding-wizard";
import { useSecuritySettings } from "@/components/custom/settings/security/hooks/use-security-settings";
import SecurityProvider from "@/components/custom/settings/security/security-context";

/** Always mounted so optimistic saves keep running and a failed section reopens with its state. */
export default function SettingsModalHost() {
  const { target } = useModalUrl();
  const { user, accountUser } = useUser();
  const { defaults, isReady, hasFailed, retry } = useSettingsDefaults();

  const form = useForm<SettingsFormValues>({
    resolver: zodResolver(settingsFormSchema),
    defaultValues: defaults,
  });

  const avatar = useAvatarDraft(isReady, accountUser?.image ?? null);

  const open = target?.name === "settings";

  const initializedRef = useRef(false);
  useEffect(() => {
    if (!isReady) return;

    if (!initializedRef.current) form.reset(defaults);
    // While closed, untouched fields follow the profile, or a save would undo another device's change.
    else if (!open) followSavedValues(form, defaults);
    initializedRef.current = true;
  }, [isReady, defaults, form, open]);

  const { restored, clearDraft, flushDraft } = useFormDraft({
    draftKey: SETTINGS_DRAFT_KEY,
    form,
    enabled: isReady,
  });

  // After the draft, or restoring one would overwrite the name being fixed.
  useUsernameFix(form, isReady, defaults);

  const { saveSettings, saveOnboarding, saving } = useSettingsSave({
    form,
    avatar: avatar.change,
    onSaved: avatar.markSaved,
    clearDraft,
    flushDraft,
  });

  function resetToDefaults() {
    clearDraft();
    form.reset(defaults);
    avatar.reset();
  }

  const { lastTab, lastOnboardingMode } = useLastSettingsTarget(target);

  // The security tab's form/data lives here so the shared footer can drive it.
  const security = useSecuritySettings(
    open && !!user && lastTab === "sigurnost",
  );

  return (
    <FormProvider {...form}>
      <SettingsUiProvider
        value={{
          isReady,
          hasFailed,
          retry,
          saving,
          restored,
          avatarPreview: avatar.preview,
          avatarTouched: avatar.touched,
          updateAvatar: avatar.select,
          save: () => {
            void saveSettings();
          },
          resetToDefaults,
        }}
      >
        <SecurityProvider value={security}>
          <SettingsModal
            open={open}
            tab={!user && lastTab === "sigurnost" ? "profil" : lastTab}
          />
        </SecurityProvider>

        <OnboardingWizard
          open={!!user && target?.name === "onboarding"}
          mode={lastOnboardingMode}
          save={saveOnboarding}
          saving={saving}
        />
      </SettingsUiProvider>
    </FormProvider>
  );
}
