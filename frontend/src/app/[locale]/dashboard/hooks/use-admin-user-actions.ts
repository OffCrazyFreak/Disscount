"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";

import { useLinkedAccounts } from "@/components/custom/settings/security/hooks/use-linked-accounts";
import { useReauth } from "@/components/custom/settings/security/hooks/use-reauth";
import { adminService } from "@/lib/api";
import { isReauthRequired } from "@/lib/api/problem-details";
import { AccountType, UserDto } from "@/lib/api/schemas/user/auth-user";

export function accountName(user: UserDto) {
  return user.username || user.email || "";
}

/** The server asks for a proof when the last one is over 15 minutes old; the action then runs again by itself. */
export function useAdminUserActions() {
  const t = useTranslations("dashboard");
  const updateAccountType = adminService.useUpdateUserAccountType();
  const deleteUser = adminService.useDeleteUser();
  const reauth = useReauth(useLinkedAccounts(true).reauthMethod);
  // The dialog holds one action, so a second refusal reports a failure instead of replacing the first unseen.
  const isProofPending = useRef(false);
  const [updatingIds, setUpdatingIds] = useState<ReadonlySet<string>>(
    new Set(),
  );
  const [deleteTarget, setDeleteTarget] = useState<UserDto | null>(null);

  useEffect(() => {
    if (!reauth.isOpen) isProofPending.current = false;
  }, [reauth.isOpen]);

  function claimProof(error: unknown) {
    if (!isReauthRequired(error) || isProofPending.current) return false;

    isProofPending.current = true;
    return true;
  }

  async function changeOnce(userId: string, accountType: AccountType) {
    setUpdatingIds((ids) => new Set(ids).add(userId));

    // mutateAsync, because mutate options fire only for the latest call, losing an earlier row's toast.
    try {
      await updateAccountType.mutateAsync({ userId, accountType });
      toast.success(t("users.accountTypeUpdated"));
    } catch (error) {
      if (claimProof(error)) return "needs-proof";
      toast.error(t("users.accountTypeError"));
    } finally {
      setUpdatingIds((ids) => {
        const next = new Set(ids);
        next.delete(userId);
        return next;
      });
    }

    return "done";
  }

  function handleChange(user: UserDto, accountType: AccountType) {
    void reauth.withFreshSession(() => changeOnce(user.id, accountType), {
      title: t("users.typeReauthTitle"),
      description: t("users.typeReauth", { name: accountName(user) }),
      confirmLabel: t("users.typeReauthConfirm"),
    });
  }

  async function deleteOnce(userId: string) {
    try {
      await deleteUser.mutateAsync(userId);
      toast.success(t("users.deleted"));
      setDeleteTarget(null);
    } catch (error) {
      if (claimProof(error)) {
        // One dialog at a time: the proof dialog names the account again.
        setDeleteTarget(null);
        return "needs-proof";
      }
      toast.error(t("users.deleteError"));
    }

    return "done";
  }

  function handleDelete() {
    if (!deleteTarget) return;

    void reauth.withFreshSession(() => deleteOnce(deleteTarget.id), {
      title: t("users.deleteTitle"),
      description: t("users.deleteReauth", { name: accountName(deleteTarget) }),
      confirmLabel: t("users.deleteConfirm"),
      isDestructive: true,
    });
  }

  return {
    reauth,
    updatingIds,
    deleteTarget,
    setDeleteTarget,
    isDeleting: deleteUser.isPending,
    changeAccountType: handleChange,
    confirmDelete: handleDelete,
  };
}
