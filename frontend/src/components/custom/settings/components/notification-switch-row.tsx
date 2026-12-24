"use client";

import { useId } from "react";
import { useFormContext } from "react-hook-form";

import { Switch } from "@/components/ui/switch";
import { FormControl, FormField, FormItem } from "@/components/ui/form";
import { SettingsFormValues } from "@/components/custom/settings/settings-schema";
import SettingRow from "@/components/custom/settings/ui/setting-row";
import ComingSoonBadge from "@/components/custom/common/feedback/coming-soon-badge";

type SwitchFieldName = "notificationsEmail" | "newsletter" | "feedbackContact";

interface INotificationSwitchRowProps {
  name: SwitchFieldName;
  label: string;
  description: string;
  comingSoon?: boolean;
}

export default function NotificationSwitchRow({
  name,
  label,
  description,
  comingSoon = false,
}: INotificationSwitchRowProps) {
  const form = useFormContext<SettingsFormValues>();
  const id = useId();

  return (
    <FormField
      control={form.control}
      name={name}
      render={({ field }) => (
        <FormItem className="space-y-0 py-2">
          <SettingRow
            id={id}
            label={
              <span className="flex items-center gap-2">
                {label}
                {comingSoon && <ComingSoonBadge />}
              </span>
            }
            description={description}
            control={
              <FormControl>
                <Switch
                  checked={field.value}
                  onCheckedChange={field.onChange}
                  disabled={comingSoon}
                  aria-labelledby={`${id}-label`}
                  aria-describedby={`${id}-description`}
                />
              </FormControl>
            }
          />
        </FormItem>
      )}
    />
  );
}
