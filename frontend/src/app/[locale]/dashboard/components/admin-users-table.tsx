"use client";

import { useTranslations } from "next-intl";

import BlockLoadingSpinner from "@/components/custom/common/feedback/block-loading-spinner";
import { ConfirmDialog } from "@/components/custom/modal/confirm-dialog";
import {
  Table,
  TableBody,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  accountName,
  useAdminUserActions,
} from "@/app/[locale]/dashboard/hooks/use-admin-user-actions";
import AdminRecoveryNotice from "@/app/[locale]/dashboard/components/admin-recovery-notice";
import AdminUserRow from "@/app/[locale]/dashboard/components/admin-user-row";
import ReauthDialog from "@/components/custom/settings/security/reauth/reauth-dialog";
import { usePasswordRecovery } from "@/components/custom/settings/security/hooks/use-password-recovery";
import { adminService } from "@/lib/api";
import { useContributorPhotoCounts } from "@/lib/api/product-images/admin-hooks";
import { UserDto } from "@/lib/api/schemas/user/auth-user";
import { useUser } from "@/context/user-context";
import { useRevealedItems } from "@/hooks/scroll/use-revealed-items";

const NO_USERS: UserDto[] = [];

export default function AdminUsersTable() {
  const t = useTranslations("dashboard");
  const { user: currentUser } = useUser();
  const { data: users, isLoading, isError } = adminService.useGetAllUsers();
  const shownUsers = useRevealedItems(users ?? NO_USERS, "users");
  const actions = useAdminUserActions();
  const recovery = usePasswordRecovery();
  const { data: photoCounts } = useContributorPhotoCounts();
  const photosByUser = new Map(
    photoCounts?.map((count) => [count.userId, count]),
  );
  // Undefined until the counts load, so the row shows a dash rather than a false zero.
  function photosOf(userId: string) {
    if (!photoCounts) return undefined;
    return photosByUser.get(userId) ?? { userId, uploaded: 0, deleted: 0 };
  }

  if (isLoading) {
    return (
      <div className="flex justify-center py-12">
        <BlockLoadingSpinner size={24} />
      </div>
    );
  }

  // Only a list with nothing cached is missing; a failed refetch keeps its last answer.
  if (isError && users === undefined) {
    return <p className="text-sm text-destructive">{t("users.loadError")}</p>;
  }

  return (
    <>
      {recovery.sentTo && <AdminRecoveryNotice email={recovery.sentTo} />}

      <div className="rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("users.colUsername")}</TableHead>
              <TableHead>{t("users.colEmail")}</TableHead>
              <TableHead>{t("users.colLastLogin")}</TableHead>
              <TableHead>{t("users.colPhotos")}</TableHead>
              <TableHead className="w-48">
                {t("users.colAccountType")}
              </TableHead>
              <TableHead className="w-12" />
            </TableRow>
          </TableHeader>

          <TableBody>
            {shownUsers.map((user) => (
              <AdminUserRow
                key={user.id}
                user={user}
                isSelf={user.id === currentUser?.id}
                isUpdating={actions.updatingIds.has(user.id)}
                photos={photosOf(user.id)}
                onAccountTypeChange={actions.changeAccountType}
                onDelete={actions.setDeleteTarget}
              />
            ))}
          </TableBody>
        </Table>
      </div>

      <ConfirmDialog
        isOpen={!!actions.deleteTarget}
        onOpenChange={(open) => !open && actions.setDeleteTarget(null)}
        title={t("users.deleteTitle")}
        description={t("users.deleteDescription", {
          name: actions.deleteTarget ? accountName(actions.deleteTarget) : "",
        })}
        confirmLabel={t("users.deleteConfirm")}
        variant="destructive"
        onConfirm={actions.confirmDelete}
        isLoading={actions.isDeleting}
      />

      <ReauthDialog
        reauth={actions.reauth}
        email={currentUser?.email ?? ""}
        onForgotPassword={recovery.send}
        isSendingRecovery={recovery.sending}
      />
    </>
  );
}
