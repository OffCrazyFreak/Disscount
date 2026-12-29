import { type ReactElement } from "react";
import { useTranslations } from "next-intl";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import UserAvatar from "@/components/custom/common/display/user-avatar";
import { useUser } from "@/context/user-context";
import UserMenuHeader from "@/components/custom/user-menu/components/user-menu-header";
import UserMenuItems from "@/components/custom/user-menu/components/user-menu-items";
import { useGuardedSignOut } from "@/lib/offline/sync/use-guarded-sign-out";

interface IUserMenuProps {
  /** Must be a single element, since `asChild` clones it to attach props and a ref. */
  trigger?: ReactElement;
  side?: "top" | "right" | "bottom" | "left";
}

export default function UserMenu({ trigger, side }: IUserMenuProps = {}) {
  const t = useTranslations("shell");
  const { accountUser: user, hasRememberedAccount, logout } = useUser();
  const requestSignOut = useGuardedSignOut(logout);

  const avatarUser = {
    name: user?.username || "",
    email: user?.email || "",
    image: user?.image || null,
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        {trigger ?? (
          <button
            type="button"
            aria-label={t("userMenu.trigger")}
            className="cursor-pointer rounded-full"
          >
            <UserAvatar
              className="border-2 border-primary font-bold text-sm"
              user={avatarUser}
              size={"xl"}
            />
          </button>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" side={side} className="w-max">
        <UserMenuHeader avatarUser={avatarUser} user={user} />

        <DropdownMenuSeparator />

        <UserMenuItems
          // Until the first check ends, the session could be another account's than the one shown.
          isLogoutDisabled={hasRememberedAccount}
          onLogout={() => void requestSignOut()}
        />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
