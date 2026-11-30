import "server-only";

import { and, count, desc, eq, gt, lt, sql } from "drizzle-orm";

import { db } from "@/db";
import { emailSend } from "@/db/email-send-schema";
import { hashRecipient } from "@/lib/email/recipient-hash";
import {
  hasRecipientBudget,
  IRecipientSendGate,
  type ReserveOutcome,
} from "@/lib/email/recipient-send-cap";

const DAILY_CAP_LOCK = "email-send-daily-cap";

// Postgres-backed so the cap holds across deploys and every route bundle.
export const recipientSendLog: IRecipientSendGate = {
  async tryReserve(recipient, dailyCap) {
    const recipientHash = hashRecipient(recipient);
    const dayAgo = sql`now() - interval '1 day'`;

    const outcome = await db.transaction(
      async (tx): Promise<ReserveOutcome> => {
        if (dailyCap !== undefined) {
          // Taken before the address lock and only by capped mail, so two links cannot share the last slot and notices never wait.
          await tx.execute(
            sql`select pg_advisory_xact_lock(hashtext(${DAILY_CAP_LOCK}))`,
          );

          // Every send reserves a row and rows older than a day are pruned, so this is the day's send count.
          const [day] = await tx
            .select({ sent: count() })
            .from(emailSend)
            .where(gt(emailSend.sentAt, dayAgo));

          if (day.sent >= dailyCap) return "day_full";
        }

        // Serialises concurrent sends to one address, so two requests cannot both read the last free slot.
        await tx.execute(
          sql`select pg_advisory_xact_lock(hashtext(${recipientHash}))`,
        );

        const [counts] = await tx
          .select({
            lastHour: count(
              sql`case when ${emailSend.sentAt} > now() - interval '1 hour' then 1 end`,
            ),
            lastDay: count(),
          })
          .from(emailSend)
          .where(
            and(
              eq(emailSend.recipientHash, recipientHash),
              gt(emailSend.sentAt, dayAgo),
            ),
          );

        if (!hasRecipientBudget(counts)) return "recipient_full";

        await tx.insert(emailSend).values({ recipientHash });
        return "reserved";
      },
    );

    // Outside the per-recipient lock so other addresses never queue; a failed prune is harmless.
    await db
      .delete(emailSend)
      .where(lt(emailSend.sentAt, dayAgo))
      .catch(() => {});

    return outcome;
  },

  async release(recipient) {
    const latest = db
      .select({ id: emailSend.id })
      .from(emailSend)
      .where(eq(emailSend.recipientHash, hashRecipient(recipient)))
      .orderBy(desc(emailSend.sentAt))
      .limit(1)
      // Two overlapping releases would otherwise pick the same row, and one slot stays spent.
      .for("update", { skipLocked: true });

    await db.delete(emailSend).where(eq(emailSend.id, sql`(${latest})`));
  },
};
