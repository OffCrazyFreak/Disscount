import { useEffect, useSyncExternalStore } from "react";
import type { UseFormReturn } from "react-hook-form";

import type { SettingsFormValues } from "@/components/custom/settings/settings-schema";
import {
  clearUsernameFix,
  getNoUsernameFix,
  getUsernameFix,
  subscribeUsernameFix,
} from "@/components/custom/settings/username-fix";

/** Keeps the username field on the server's value, and puts a refused one back when asked to fix it. */
export function useUsernameFix(
  form: UseFormReturn<SettingsFormValues>,
  isReady: boolean,
  saved: string | null | undefined,
) {
  const fix = useSyncExternalStore(
    subscribeUsernameFix,
    getUsernameFix,
    getNoUsernameFix,
  );

  // A queued name the server refused is otherwise left in the form as if saved.
  useEffect(() => {
    if (!isReady || form.getFieldState("username").isDirty) return;
    form.resetField("username", { defaultValue: saved ?? "" });
  }, [isReady, saved, form]);

  useEffect(() => {
    if (!isReady || !fix) return;

    form.setValue("username", fix.username, { shouldDirty: true });
    if (fix.message) form.setError("username", { message: fix.message });
    clearUsernameFix();
  }, [isReady, fix, form]);
}
