"use client";

import { Fragment } from "react";
import dynamic from "next/dynamic";

import EntityModalOutlet, {
  isEntityTarget,
} from "@/app/[locale]/components/modal-router/entity-modal-outlet";
import OnboardingGate from "@/components/custom/settings/onboarding/components/onboarding-gate";
import ProductActionsOutlet from "@/app/[locale]/components/modal-router/product-actions-outlet";
import PublicModalsOutlet from "@/app/[locale]/components/modal-router/public-modals-outlet";
import ShoppingListActionsOutlet from "@/app/[locale]/components/modal-router/shopping-list-actions-outlet";
import useAuthGate from "@/app/[locale]/components/modal-router/use-auth-gate";
import { useModalUrl } from "@/lib/modal/use-modal-url";
import { useUser } from "@/context/user-context";
import useEverTrue from "@/hooks/state/use-ever-true";

const AuthModal = dynamic(() => import("@/components/custom/auth/auth-modal"), {
  ssr: false,
});
const SettingsModalHost = dynamic(
  () => import("@/components/custom/settings/settings-modal-host"),
  { ssr: false },
);

export default function ModalRouter() {
  const { target } = useModalUrl();
  const {
    user,
    accountUser,
    isAuthenticated,
    canShowAccountData: canOpenSavedEntities,
    isLoading,
  } = useUser();
  // Offline, a saved card or the saved settings open instead of asking for a login.
  const opensOffline = isEntityTarget(target) || target?.name === "settings";
  const authGate = useAuthGate(
    target,
    opensOffline ? canOpenSavedEntities : isAuthenticated,
    isLoading,
  );

  const isAuthNeeded = useEverTrue(authGate.showAuthModal);
  // Mounted from the first opening on, so optimistic saves keep running after it closes.
  const isSettingsNeeded = useEverTrue(
    target?.name === "settings" || target?.name === "onboarding",
  );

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

      <PublicModalsOutlet target={target} />

      <ProductActionsOutlet target={target} />

      {canOpenSavedEntities && (
        <EntityModalOutlet target={isEntityTarget(target) ? target : null} />
      )}

      {accountUser && (
        // Keyed by account, because a switch without a sign-out must not keep the last account's form values.
        <Fragment key={accountUser.id}>
          {user && <OnboardingGate />}
          {isSettingsNeeded && <SettingsModalHost />}
          {user && <ShoppingListActionsOutlet target={target} />}
        </Fragment>
      )}
    </>
  );
}
