import type { QueryClient } from "@tanstack/react-query";
import type { useTranslations } from "next-intl";
import { toast } from "sonner";

import { describeQueuedChange } from "@/components/custom/offline/describe-queued-change";
import {
  clearUsernameFix,
  requestUsernameFix,
} from "@/components/custom/settings/username-fix";
import { parseProblem } from "@/lib/api/problem-details";
import { isLimitReached } from "@/lib/limits/limit-reached";
import { openModalUrl } from "@/lib/modal/modal-navigation";
import type { IRefusedChange } from "@/lib/offline/queue/sending/drop-refused";

export type RefusedTranslator = ReturnType<
  typeof useTranslations<"common.offline.refusedChange">
>;

function unknownNameKey(action: string) {
  if (action.startsWith("list")) return "unknownList";
  if (action.startsWith("item")) return "unknownItem";
  if (action.startsWith("card")) return "unknownCard";
  return "unknownProduct";
}

/** The one thing the person can correct: a username taken while they were away. */
function usernameFix({ entry, error }: IRefusedChange, label: string) {
  const { change } = entry;
  if (change.kind !== "profilePatch" || !change.data.username) return;

  const problem = parseProblem(error);
  if (problem?.status !== 409) return;

  return {
    message: problem.detail,
    action: {
      label,
      onClick: () => {
        requestUsernameFix(change.data, problem.detail);
        openModalUrl({ name: "settings", tab: "profil" });
      },
    },
  };
}

const shown = new Set<string | number>();

/** Another account must not read the last one's names, or fix its username into their own. */
export function dismissRefusedChanges() {
  for (const id of shown) toast.dismiss(id);
  shown.clear();
  clearUsernameFix();
}

/** Says once what was not saved; it stays until closed, because nothing else on screen will say it. */
export function showRefusedChanges(
  queryClient: QueryClient,
  refused: IRefusedChange[],
  t: RefusedTranslator,
) {
  // The limit dialog explains those.
  const unsaved = refused.filter(({ error }) => !isLimitReached(error));
  const [first] = unsaved;
  if (!first) return;

  if (first.skipped) {
    const { itemName, fields } = first.skipped;
    const edits = fields.map((field) => t(`field.${field}`)).join(", ");
    shown.add(
      toast.error(t("title"), {
        description: t("skippedFields", { name: itemName, fields: edits }),
        duration: Infinity,
        closeButton: true,
      }),
    );
    return;
  }

  const { action, name, amount } = describeQueuedChange(
    queryClient,
    first.entry.change,
  );
  const what = t(`action.${action}`, {
    name: name ?? t(unknownNameKey(action)),
    amount: amount ?? 1,
  });
  const fix = unsaved
    .map((change) => usernameFix(change, t("fix")))
    .find(Boolean);
  const more = unsaved.length - 1;
  const lines = [
    fix?.message ?? what,
    more > 0 ? t("more", { count: more }) : "",
  ];

  const id = toast.error(t("title"), {
    description: lines.filter(Boolean).join(" "),
    action: fix?.action,
    duration: Infinity,
    closeButton: true,
  });
  shown.add(id);
}
