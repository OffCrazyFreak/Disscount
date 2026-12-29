import { z } from "zod";

/** What the price worker hands over; contracts/weekly-email.json holds an example both sides check. */
export const weeklyEmailSchema = z.object({
  userId: z.uuid(),
  /** The Monday that names the week. */
  weekStart: z.iso.date(),
  offers: z.array(
    z.object({
      productKey: z.string(),
      name: z.string(),
      sizeAmount: z.number().nullable(),
      sizeUnit: z.string().nullable(),
      usualCents: z.int(),
      priceDate: z.iso.date(),
      shops: z
        .array(
          z.object({
            chain: z.string(),
            avgCents: z.int(),
            lowestCents: z.int(),
          }),
        )
        .min(1),
    }),
  ),
  cards: z.array(z.object({ cardName: z.string(), expiresOn: z.iso.date() })),
});

export type WeeklyEmail = z.infer<typeof weeklyEmailSchema>;
export type WeeklyOffer = WeeklyEmail["offers"][number];

/** The worker keeps or gives back the person's week by it (worker/src/weekly-email/hand-over.ts). */
export type WeeklyEmailOutcome =
  "sent" | "skipped" | "later" | "full" | "failed" | "refused";
