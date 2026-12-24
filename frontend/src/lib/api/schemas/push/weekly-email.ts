import { z } from "zod";

export const weeklyEmailSettingsSchema = z.object({
  /** Null until the person chooses. */
  isOn: z.boolean().nullable(),
  /** From 1 for Monday to 7 for Sunday. */
  day: z.number().int(),
});

export type EmailDto = z.infer<typeof weeklyEmailSettingsSchema>;

/** Where the person tapped. */
export type WeeklyEmailSource = "CARD" | "SETTINGS";
