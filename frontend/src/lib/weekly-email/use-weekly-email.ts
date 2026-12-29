import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocale } from "next-intl";

import { useFailedAccountData } from "@/hooks/runtime/use-failed-account-data";
import { useUser } from "@/context/user-context";
import type {
  EmailDto,
  WeeklyEmailSource,
} from "@/lib/api/schemas/push/weekly-email";
import {
  getWeeklyEmail,
  setWeeklyEmailDay,
  turnWeeklyEmail,
  WEEKLY_EMAIL_KEY,
} from "@/lib/api/weekly-email/queries";
import { sendSignal } from "@/lib/api/send-signal";
import { getCacheIdentity } from "@/lib/offline/cache/cache-identity";
import { withQueuedWeeklyEmail } from "@/lib/offline/queue/cache/queue-cache";
import { queueReady } from "@/lib/offline/queue/queue-state";
import { saveOrQueue } from "@/lib/offline/queue/sending/save-or-queue";
import { WEEKLY_EMAIL_TEXT_VERSION } from "@/lib/weekly-email/text-version";

/** Saturday (owner, 2026-12-23). */
const DEFAULT_DAY = 6;

/** The account's weekly email: on or off, and its day. */
export function useWeeklyEmail() {
  const locale = useLocale();
  const queryClient = useQueryClient();
  const { isAuthenticated } = useUser();
  const query = useQuery({
    queryKey: WEEKLY_EMAIL_KEY,
    queryFn: async () => {
      await queueReady();
      return withQueuedWeeklyEmail(await getWeeklyEmail());
    },
    enabled: isAuthenticated,
  });
  const { data } = query;
  const { hasFailed: hasLoadFailed, retry: retryLoad } =
    useFailedAccountData(query);

  /** Shown once the server has said yes; its own answer follows. */
  async function save(request: () => Promise<void>, change: Partial<EmailDto>) {
    const account = getCacheIdentity();
    await request();
    // A slow answer must not show in the settings of whoever signed in meanwhile.
    if (getCacheIdentity() !== account) return;

    queryClient.setQueryData<EmailDto>(
      WEEKLY_EMAIL_KEY,
      (email) => email && { ...email, ...change },
    );
    void queryClient.invalidateQueries({ queryKey: WEEKLY_EMAIL_KEY });
  }

  async function turn(isOn: boolean, source: WeeklyEmailSource) {
    const choice = { source, textVersion: WEEKLY_EMAIL_TEXT_VERSION };
    await save(() => turnWeeklyEmail({ isOn, locale, choice }), { isOn });
  }

  async function setDay(day: number) {
    await saveOrQueue(queryClient, { kind: "emailDayPut", day }, () =>
      save(() => setWeeklyEmailDay(day, sendSignal()), { day }),
    );
  }

  return {
    isLoaded: data !== undefined,
    hasLoadFailed,
    retryLoad,
    isOn: data?.isOn ?? null,
    day: data?.day ?? DEFAULT_DAY,
    turn,
    setDay,
  };
}
