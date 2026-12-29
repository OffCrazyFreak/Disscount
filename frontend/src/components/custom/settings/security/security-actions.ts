"use client";

import { useRouter } from "@/i18n/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { useTranslations } from "next-intl";

import { forgetOtherPushDevices } from "@/lib/api/push/queries";
import { sessionTargetHeaders } from "@/lib/auth/account/session-target";
import { authClient } from "@/lib/auth/client";
import { useUser } from "@/context/user-context";
import {
  proofFailureFrom,
  type IProofFailure,
  type ReauthProof,
} from "@/components/custom/settings/security/reauth/reauth-requests";

async function stopsPushElsewhere() {
  try {
    await forgetOtherPushDevices();
    return true;
  } catch {
    return false;
  }
}

async function endsOtherSessions() {
  try {
    const { error } = await authClient.revokeOtherSessions();
    return !error;
  } catch {
    // With no connection the call throws, and the dialog that waits for it cannot be closed.
    return false;
  }
}

export function useSecurityActions() {
  const t = useTranslations("settings");
  const router = useRouter();
  const { logout, user, sessionId } = useUser();
  const [revoking, setRevoking] = useState(false);
  const [isPushLeftOn, setIsPushLeftOn] = useState(false);

  async function revokeOtherSessions() {
    setRevoking(true);
    const haveSessionsEnded = await endsOtherSessions();
    const isPushStopped = haveSessionsEnded && (await stopsPushElsewhere());
    setRevoking(false);
    setIsPushLeftOn(haveSessionsEnded && !isPushStopped);

    if (!isPushStopped) {
      toast.error(t("security.actions.revokeFailed"));
      return haveSessionsEnded;
    }
    toast.success(t("security.actions.revoked"));
    return true;
  }

  // The server checks the proof, then erases backend data, then the identity, so a refusal leaves the account whole.
  async function deleteAccount(
    proof: ReauthProof,
  ): Promise<IProofFailure | null> {
    const { error } = await authClient.$fetch("/delete-user", {
      method: "POST",
      body: proof,
      headers: sessionTargetHeaders({ userId: user?.id ?? "anon", sessionId }),
    });
    if (error) return proofFailureFrom(error);

    await logout();
    router.replace("/");
    toast.success(t("security.actions.deleted"));
    return null;
  }

  return { revokeOtherSessions, deleteAccount, revoking, isPushLeftOn };
}
