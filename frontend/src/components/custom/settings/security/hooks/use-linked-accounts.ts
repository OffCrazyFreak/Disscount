"use client";

import { useQuery } from "@tanstack/react-query";

import { listLinkedAccounts } from "@/components/custom/settings/security/list-linked-accounts";
import { hasLoadFailed } from "@/lib/load-state/has-load-failed";
import type { ReauthMethod } from "@/components/custom/settings/security/reauth/reauth-requests";

export function useLinkedAccounts(active: boolean) {
  const query = useQuery({
    queryKey: ["linked-accounts"],
    enabled: active,
    queryFn: listLinkedAccounts,
  });

  const accounts = query.data ?? [];
  const hasPassword = accounts.some((a) => a.providerId === "credential");
  // A password is the proof when the account has one; otherwise a code mailed to it.
  const reauthMethod: ReauthMethod = hasPassword ? "password" : "code";

  return {
    query,
    haveAccountsFailed: hasLoadFailed(query),
    accounts,
    hasPassword,
    reauthMethod,
  };
}
