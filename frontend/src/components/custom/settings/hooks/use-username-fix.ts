import { useEffect, useSyncExternalStore } from "react";
import type { UseFormReturn } from "react-hook-form";

import { USER_FIELDS } from "@/components/custom/settings/settings-save-jobs";
import type { SettingsFormValues } from "@/components/custom/settings/settings-schema";
import {
  clearUsernameFix,
  getNoUsernameFix,
  getUsernameFix,
  subscribeUsernameFix,
} from "@/components/custom/settings/username-fix";

/** Keeps the username field on the server's value, and puts a refused save back when asked to fix it. */
export function useUsernameFix(
  form: UseFormReturn<SettingsFormValues>,
  isReady: boolean,
  saved: SettingsFormValues,
) {
  const fix = useSyncExternalStore(
    subscribeUsernameFix,
    getUsernameFix,
    getNoUsernameFix,
  );

  // A queued name the server refused is otherwise left in the form as if saved.
  useEffect(() => {
    if (!isReady || form.getFieldState("username").isDirty) return;
    form.resetField("username", { defaultValue: saved.username });
  }, [isReady, saved.username, form]);

  useEffect(() => {
    // Until the refetch rolls the refused name back, the form would read it as already saved.
    if (!isReady || !fix || saved.username === fix.patch.username) return;

    // The whole save was refused, so everything sent with the name is unsaved again.
    for (const field of USER_FIELDS) {
      const value = fix.patch[field as keyof typeof fix.patch];
      if (value === undefined) continue;

      form.resetField(field, { defaultValue: saved[field] });
      form.setValue(field, value as SettingsFormValues[typeof field], {
        shouldDirty: true,
      });
    }
    if (fix.message) form.setError("username", { message: fix.message });
    clearUsernameFix();
  }, [isReady, fix, saved, form]);
}
