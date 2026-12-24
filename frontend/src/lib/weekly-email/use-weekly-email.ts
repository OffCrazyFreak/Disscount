import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocale } from "next-intl";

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
import { WEEKLY_EMAIL_TEXT_VERSION } from "@/lib/weekly-email/text-version";

/** Saturday (owner, 2026-12-23). */
const DEFAULT_DAY = 6;

/** The account's weekly email: on or off, and its day. */
export function useWeeklyEmail() {
  const locale = useLocale();
  const queryClient = useQueryClient();
  const { isAuthenticated } = useUser();
  const { data, isError } = useQuery({
    queryKey: WEEKLY_EMAIL_KEY,
    queryFn: getWeeklyEmail,
    enabled: isAuthenticated,
  });

  /** Shown at once, because the server has said yes; its own answer follows. */
  function keep(change: Partial<EmailDto>) {
    queryClient.setQueryData<EmailDto>(
      WEEKLY_EMAIL_KEY,
      (email) => email && { ...email, ...change },
    );
    void queryClient.invalidateQueries({ queryKey: WEEKLY_EMAIL_KEY });
  }

  async function turn(isOn: boolean, source: WeeklyEmailSource) {
    await turnWeeklyEmail({
      isOn,
      locale,
      choice: { source, textVersion: WEEKLY_EMAIL_TEXT_VERSION },
    });
    keep({ isOn });
  }

  async function setDay(day: number) {
    await setWeeklyEmailDay(day);
    keep({ day });
  }

  return {
    isLoaded: data !== undefined,
    hasLoadFailed: isError && data === undefined,
    isOn: data?.isOn ?? null,
    day: data?.day ?? DEFAULT_DAY,
    turn,
    setDay,
  };
}
