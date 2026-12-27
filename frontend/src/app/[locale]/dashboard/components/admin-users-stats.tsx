"use client";

import { useTranslations } from "next-intl";

import AdminActivityCard from "@/app/[locale]/dashboard/components/admin-activity-card";
import {
  MONTHLY_WINDOW_DAYS,
  WEEKLY_WINDOW_DAYS,
} from "@/app/[locale]/dashboard/utils/user-activity";
import { hasLoadFailed } from "@/lib/load-state/has-load-failed";
import { adminService } from "@/lib/api";

export default function AdminUsersStats() {
  const t = useTranslations("dashboard");
  const query = adminService.useGetAllUsers();
  const { data: users, isLoading } = query;
  const hasFailed = hasLoadFailed(query);

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <AdminActivityCard
        title={t("stats.weekly")}
        abbreviation="WAU"
        defaultWindowDays={WEEKLY_WINDOW_DAYS}
        users={users}
        isLoading={isLoading}
        hasFailed={hasFailed}
      />

      <AdminActivityCard
        title={t("stats.monthly")}
        abbreviation="MAU"
        defaultWindowDays={MONTHLY_WINDOW_DAYS}
        users={users}
        isLoading={isLoading}
        hasFailed={hasFailed}
      />
    </div>
  );
}
