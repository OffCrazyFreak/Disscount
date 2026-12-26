import { z } from "zod";

export const pushSchema = z.object({
  /** Null where this site sends no push. */
  publicKey: z.string().nullable(),
  /** The account's switch; null until the person chooses. */
  isOn: z.boolean().nullable(),
  isDeviceSaved: z.boolean(),
  hour: z.number().int(),
  /** The day of the last message that reached one of the person's browsers, which is also its tag. */
  lastSentOn: z.string().nullable(),
});

export type PushDto = z.infer<typeof pushSchema>;

/** Where the person tapped. */
export type PushChoiceSource = "CARD" | "SETTINGS" | "WATCH_WINDOW";

export interface IPushChoice {
  source: PushChoiceSource;
  /** The day the text they saw was written. */
  textVersion: string;
}
