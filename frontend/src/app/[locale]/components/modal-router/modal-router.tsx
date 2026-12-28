"use client";

import { Fragment, useState } from "react";
import dynamic from "next/dynamic";
import { loadWindow } from "@/components/custom/modal/loading/load-window";
import WindowLoadFailed from "@/components/custom/modal/loading/window-load-failed";
import { useIsRestoring } from "@tanstack/react-query";

import EntityModalOutlet, {
  isEntityTarget,
} from "@/app/[locale]/components/modal-router/entity-modal-outlet";
import OnboardingGate from "@/components/custom/settings/onboarding/components/onboarding-gate";
import ProductActionsOutlet from "@/app/[locale]/components/modal-router/product-actions-outlet";
import PublicModalsOutlet from "@/app/[locale]/components/modal-router/public-modals-outlet";
import ShoppingListActionsOutlet from "@/app/[locale]/components/modal-router/shopping-list-actions-outlet";
import useAuthGate from "@/app/[locale]/components/modal-router/use-auth-gate";
import { closeModalUrl } from "@/lib/modal/modal-navigation";
import { useModalUrl } from "@/lib/modal/use-modal-url";
import { useUser } from "@/context/user-context";
import useEverTrue from "@/hooks/state/use-ever-true";

const AuthModal = dynamic(
  () => loadWindow(() => import("@/components/custom/auth/auth-modal")),
  {
    ssr: false,
  },
);
const SettingsModalHost = dynamic(
  () =>
    loadWindow(
      () => import("@/components/custom/settings/settings-modal-host"),
    ),
  { ssr: false },
);

export default function ModalRouter() {
  const { target } = useModalUrl();
  const {
    user,
    accountUser,
    isAuthenticated,
    canShowAccountData,
    hasRememberedAccount,
    hasUnverifiedAccount,
    recheckAccount,
    isSignedOut,
    isLoading,
  } = useUser();
  // Forms save whole lists, so none starts from saved data that the check is about to refresh.
  const canOpenSavedEntities = canShowAccountData && !hasRememberedAccount;
  const canOpenSettings = !!accountUser && !hasRememberedAccount;
  // Offline, a saved card or saved settings open instead of asking for a login.
  const canOpenTarget = isEntityTarget(target)
    ? canOpenSavedEntities
    : target?.name === "settings"
      ? canOpenSettings
      : isAuthenticated;
  // The saved profile is read back from the device after the first render.
  const isRestoring = useIsRestoring();
  const authGate = useAuthGate({
    target,
    canOpenTarget,
    isLoading: isLoading || isRestoring,
    isExpectedSignedOut: isSignedOut,
    hasUnverifiedAccount: hasUnverifiedAccount && !isRestoring,
  });

  const isAuthNeeded = useEverTrue(authGate.showAuthModal);
  // Mounted from the first opening on, so optimistic saves keep running after it closes.
  const isSettingsTarget =
    target?.name === "settings" || target?.name === "onboarding";
  const isSettingsNeeded = useEverTrue(isSettingsTarget);
  // The required guide would otherwise open its missing window again on every close.
  const [isGuideMissing, setIsGuideMissing] = useState(false);

  function closeMissingSettings() {
    setIsGuideMissing(true);
    closeModalUrl();
  }

  return (
    <>
      {isAuthNeeded && (
        <AuthModal
          open={authGate.showAuthModal}
          mode={authGate.authMode}
          message={authGate.gateMessage}
          onOpenChange={authGate.handleAuthOpenChange}
          onModeChange={authGate.handleModeChange}
          onSuccess={authGate.handleAuthSuccess}
        />
      )}

      <WindowLoadFailed
        open={authGate.hasAccountFailed}
        onRetry={() => void recheckAccount()}
        isOwnData
      />

      <PublicModalsOutlet target={target} />

      <ProductActionsOutlet target={target} />

      {canOpenSavedEntities && (
        <EntityModalOutlet target={isEntityTarget(target) ? target : null} />
      )}

      {accountUser && (
        // Keyed by account, because a switch without a sign-out must not keep the last account's form values.
        <Fragment key={accountUser.id}>
          {user && !isGuideMissing && <OnboardingGate />}
          {isSettingsNeeded && canOpenSettings && (
            <SettingsModalHost
              open={isSettingsTarget}
              onOpenChange={closeMissingSettings}
            />
          )}
          {user && <ShoppingListActionsOutlet target={target} />}
        </Fragment>
      )}
    </>
  );
}
