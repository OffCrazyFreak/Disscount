import { toast } from "sonner";

import { parseProblem } from "@/lib/api/problem-details";
import { isLimitReached } from "@/lib/limits/limit-reached";
import type { ChangeArea } from "@/lib/offline/queue/queued-change";

// So a caller can hand in a stable wrapper that always reads the current language.
export type OfflineToastTranslator = (
  key: "offline.writeFailed" | "offline.writeFailedLostAccess",
) => string;

/** One message for a refused change; on a list a 403 means the list owner took access away. */
export function listWriteFailed(
  error: Error,
  t: OfflineToastTranslator,
  area: ChangeArea = "lists",
) {
  // The limit dialog explains that one.
  if (isLimitReached(error)) return;

  const lostAccess = area === "lists" && parseProblem(error)?.status === 403;

  toast.error(
    lostAccess ? t("offline.writeFailedLostAccess") : t("offline.writeFailed"),
  );
}
