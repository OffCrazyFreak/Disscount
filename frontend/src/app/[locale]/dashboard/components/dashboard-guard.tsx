"use client";

import { useRouter } from "@/i18n/navigation";
import { useEffect, ReactNode } from "react";

import BlockLoadingSpinner from "@/components/custom/common/feedback/block-loading-spinner";
import LoadFailed from "@/components/custom/common/feedback/load-failed";
import { useUser } from "@/context/user-context";
import { canAccessDashboard } from "@/lib/api/schemas/user/auth-user";

interface IDashboardGuardProps {
  children: ReactNode;
}

export default function DashboardGuard({ children }: IDashboardGuardProps) {
  const router = useRouter();
  const { user, accountUser, isLoading, hasUnverifiedAccount, recheckAccount } =
    useUser();

  const allowed = canAccessDashboard(user?.accountType);

  // Without a profile nobody knows whether this account may be here, so it is not sent away.
  const hasAccountFailed = hasUnverifiedAccount && accountUser === null;

  useEffect(() => {
    if (!isLoading && !allowed && !hasAccountFailed) {
      router.replace("/");
    }
  }, [isLoading, allowed, hasAccountFailed, router]);

  if (hasAccountFailed && !isLoading) {
    return <LoadFailed onRetry={() => void recheckAccount()} />;
  }

  if (isLoading || !allowed) {
    return (
      <div className="flex justify-center py-24">
        <BlockLoadingSpinner size={24} />
      </div>
    );
  }

  return <>{children}</>;
}
