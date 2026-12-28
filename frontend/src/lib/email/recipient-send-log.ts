import "server-only";

import { createHash } from "node:crypto";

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

/** The same key always names the same row. */
function slotId(sendKey: string): string {
  return createHash("sha256")
    .update(sendKey)
    .digest("hex")
    .slice(0, 32)
    .replace(/^(.{8})(.{4})(.{4})(.{4})/, "$1-$2-$3-$4-");
}

// Postgres-backed so the cap holds across deploys and every route bundle.
export const recipientSendLog: IRecipientSendGate = {
  async tryReserve(recipient, dailyCap, sendKey) {
    const recipientHash = hashRecipient(recipient);
    const dayAgo = sql`now() - interval '1 day'`;

    const id = sendKey === undefined ? undefined : slotId(sendKey);

    const outcome = await db.transaction(
      async (tx): Promise<ReserveOutcome> => {
        // An earlier try's slot under another address moves here, and still counts as that try's.
        let isMoving = false;

        if (id !== undefined) {
          await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${id}))`);

          const [held] = await tx
            .select({ recipientHash: emailSend.recipientHash })
            .from(emailSend)
            .where(and(eq(emailSend.id, id), gt(emailSend.sentAt, dayAgo)));

          // Ahead of the limits: they already count it.
          if (held?.recipientHash === recipientHash) return "held";
          isMoving = held !== undefined;
        }

        if (dailyCap !== undefined && !isMoving) {
          // Only capped mail takes it, before the address lock: links cannot share the last slot, notices never wait.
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

        await tx
          .insert(emailSend)
          .values({ id, recipientHash })
          .onConflictDoUpdate({
            target: emailSend.id,
            set: { recipientHash, sentAt: sql`now()` },
          });
        return isMoving ? "held" : "reserved";
      },
    );

    // Outside the per-recipient lock so other addresses never queue; a failed prune is harmless.
    await db
      .delete(emailSend)
      .where(lt(emailSend.sentAt, dayAgo))
      .catch(() => {});

    return outcome;
  },

  async release(recipient, sendKey) {
    if (sendKey !== undefined) {
      await db.delete(emailSend).where(eq(emailSend.id, slotId(sendKey)));
      return;
    }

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
