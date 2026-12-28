"use client";

import { useFormState, type UseFormReturn } from "react-hook-form";
import { toast } from "sonner";
import { useTranslations } from "next-intl";

import { getCacheIdentity } from "@/lib/offline/cache/cache-identity";
import { isCurrentQueueOwner } from "@/lib/offline/queue/sending/unverified-session";
import { SettingsSaveCanceled } from "@/lib/offline/queue/sending/save-or-queue";
import { closeModalUrl, openModalUrl } from "@/lib/modal/modal-navigation";
import { SettingsFormValues } from "@/components/custom/settings/settings-schema";
import { dirtySections } from "@/components/custom/settings/settings-dirty";
import {
  buildModeUserPatch,
  buildSaveJobs,
  type IAvatarChange,
  type SaveMode,
} from "@/components/custom/settings/settings-save-jobs";
import {
  applySaveErrors,
  failedSaveTab,
  rebaselineKeepingEdits,
  rebaselineSavedSections,
} from "@/components/custom/settings/settings-save-recovery";
import { useSettingsSaveRunners } from "@/components/custom/settings/hooks/use-settings-save-runners";

interface IUseSettingsSaveProps {
  form: UseFormReturn<SettingsFormValues>;
  avatar: IAvatarChange;
  onSaved: (sent: IAvatarChange) => void;
  clearDraft: () => void;
  flushDraft: (baseline: Partial<SettingsFormValues>) => void;
}

export function useSettingsSave({
  form,
  avatar,
  onSaved,
  clearDraft,
  flushDraft,
}: IUseSettingsSaveProps) {
  const t = useTranslations("settings");
  const { runners, saving } = useSettingsSaveRunners();
  const { defaultValues } = useFormState({ control: form.control });

  async function save(mode: SaveMode): Promise<boolean> {
    const identity = getCacheIdentity();
    const values = form.getValues();
    const defaults = (defaultValues ?? {}) as Partial<SettingsFormValues>;
    const dirty = dirtySections(values, defaults, avatar.touched);

    if (mode === "settings") closeModalUrl();
    if (mode === "settings" && dirty.size === 0) return true;

    const jobs = buildSaveJobs(
      values,
      defaults,
      buildModeUserPatch(mode, values, defaults),
      avatar,
      runners,
    );

    const results = await Promise.allSettled(jobs.map((job) => job.run()));
    if (!isCurrentQueueOwner(identity)) return false;
    const failed = jobs.filter((_, index) => {
      const result = results[index];
      return (
        result.status === "rejected" &&
        !(result.reason instanceof SettingsSaveCanceled)
      );
    });

    if (results.some((result) => result.status === "rejected")) {
      rebaselineSavedSections(
        form,
        jobs,
        results,
        values,
        () => onSaved(avatar),
        flushDraft,
      );
      if (!failed.length) return false;
      if (mode === "settings") {
        openModalUrl({
          name: "settings",
          tab: failedSaveTab(failed[0].key, dirty),
        });
      }
      applySaveErrors(form, jobs, results, t);

      return false;
    }

    if (fieldsDiffer(form.getValues(), values)) {
      rebaselineKeepingEdits(form, values, flushDraft);
    } else {
      clearDraft();
      form.reset(values);
    }
    onSaved(avatar);
    // Onboarding always runs a job to stamp its outcome, so only a settings save can reach here with nothing written.
    if (mode === "onboarding") {
      toast.success(t("save.onboardingDone"));
      closeModalUrl();
    } else {
      toast.success(t("save.settingsSaved"));
    }

    return true;
  }

  function saveSettings(): Promise<boolean> {
    return save("settings");
  }

  function saveOnboarding(): Promise<boolean> {
    return save("onboarding");
  }

  return { saveSettings, saveOnboarding, saving };
}

function fieldsDiffer(current: SettingsFormValues, saved: SettingsFormValues) {
  return JSON.stringify(current) !== JSON.stringify(saved);
}
