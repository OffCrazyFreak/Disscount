import type { UseFormReturn } from "react-hook-form";

import { fieldChanged } from "@/components/custom/settings/settings-dirty";
import type { SettingsFormValues } from "@/components/custom/settings/settings-schema";

/** Untouched fields take the newly saved values; react-hook-form's keepDirtyValues misses fields set by code. */
export function followSavedValues(
  form: UseFormReturn<SettingsFormValues>,
  saved: SettingsFormValues,
) {
  const typed = form.getValues();
  const before = form.formState.defaultValues as SettingsFormValues;
  const fields = Object.keys(saved) as (keyof SettingsFormValues)[];
  const changed = fields.filter((field) => fieldChanged(typed, before, field));

  form.reset(saved, { keepErrors: true });
  for (const field of changed) {
    form.setValue(field, typed[field], { shouldDirty: true });
  }
}
