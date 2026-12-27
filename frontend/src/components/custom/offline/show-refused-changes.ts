import type { QueryClient } from "@tanstack/react-query";
import type { useTranslations } from "next-intl";
import { toast } from "sonner";

import { describeQueuedChange } from "@/components/custom/offline/describe-queued-change";
import { requestUsernameFix } from "@/components/custom/settings/username-fix";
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

  const username = change.data.username;
  const problem = parseProblem(error);
  if (problem?.status !== 409) return;

  return {
    message: problem.detail,
    action: {
      label,
      onClick: () => {
        requestUsernameFix(username, problem.detail);
        openModalUrl({ name: "settings", tab: "profil" });
      },
    },
  };
}

/** Says once what was not saved; it stays until closed, because nothing else on screen will say it. */
export function showRefusedChanges(
  queryClient: QueryClient,
  refused: IRefusedChange[],
  t: RefusedTranslator,
) {
  // The limit dialog explains those.
  const [first, ...rest] = refused.filter(
    ({ error }) => !isLimitReached(error),
  );
  if (!first) return;

  const { action, name, amount } = describeQueuedChange(
    queryClient,
    first.entry.change,
  );
  const what = t(`action.${action}`, {
    name: name ?? t(unknownNameKey(action)),
    amount: amount ?? 1,
  });
  const fix = usernameFix(first, t("fix"));
  const lines = [
    fix?.message ?? what,
    rest.length > 0 ? t("more", { count: rest.length }) : "",
  ];

  toast.error(t("title"), {
    description: lines.filter(Boolean).join(" "),
    action: fix?.action,
    duration: Infinity,
    closeButton: true,
  });
}
