import { useUser } from "@/context/user-context";
import SignedOutGuess from "@/components/custom/auth/gate/signed-out-guess";
import HeaderAccountSkeleton from "@/components/custom/header/components/header-account-skeleton";
import HeaderLoginButton from "@/components/custom/header/components/header-login-button";
import UserMenu from "@/components/custom/user-menu/user-menu";
import NotificationsPopover from "@/components/custom/notifications/notifications-popover";
import LanguageSwitcher from "@/components/custom/locale/language-switcher";

interface IHeaderActionsProps {
  /** The phone map's bar: icon-only login, so the store search keeps its width. */
  compact?: boolean;
}

export default function HeaderActions({
  compact = false,
}: IHeaderActionsProps) {
  const { accountUser, canShowAccountData, isInitializing, isSignedOut } =
    useUser();
  // A background refresh leaves isInitializing false, so it never unmounts the bell or an open menu.
  const isAccountReady =
    canShowAccountData && (!isInitializing || accountUser !== null);

  return (
    <div className="flex items-center justify-between gap-8">
      {/* Below md the sidebar footer carries the switcher, keeping the bar uncluttered */}
      <LanguageSwitcher className="hidden md:inline-flex" />

      {isSignedOut ? (
        <SignedOutGuess loading={<HeaderAccountSkeleton />}>
          <HeaderLoginButton compact={compact} />
        </SignedOutGuess>
      ) : isAccountReady ? (
        <div className="flex items-center gap-4">
          {/* The page header stays mounted behind the compact bar, and only one bell may answer open requests. */}
          <NotificationsPopover openViaContext={!compact} />
          <UserMenu />
        </div>
      ) : (
        <HeaderAccountSkeleton />
      )}
    </div>
  );
}
