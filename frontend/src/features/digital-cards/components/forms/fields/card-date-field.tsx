"use client";

import { useTranslations } from "next-intl";
import { useFormContext } from "react-hook-form";

import {
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import type { DigitalCardRequest } from "@/lib/api/types";

const LABEL_KEYS = {
  validFrom: "validFrom",
  expiresOn: "validUntil",
} as const;

interface ICardDateFieldProps {
  name: keyof typeof LABEL_KEYS;
  hint?: string;
}

export default function CardDateField({ name, hint }: ICardDateFieldProps) {
  const t = useTranslations("digitalCards.form");
  const form = useFormContext<DigitalCardRequest>();

  return (
    <FormField
      control={form.control}
      name={name}
      render={({ field }) => (
        <FormItem>
          <FormLabel>{t(LABEL_KEYS[name])}</FormLabel>
          <FormControl>
            <Input
              type="date"
              {...field}
              value={field.value ?? ""}
              onChange={(event) => field.onChange(event.target.value || null)}
            />
          </FormControl>
          {hint && <FormDescription>{hint}</FormDescription>}
          <FormMessage />
        </FormItem>
      )}
    />
  );
}
