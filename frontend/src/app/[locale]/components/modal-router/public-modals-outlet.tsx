"use client";

import { useState, useSyncExternalStore } from "react";
import dynamic from "next/dynamic";

import { loadWindow } from "@/components/custom/modal/loading/load-window";
import type { ModalTarget } from "@/lib/modal/modal-registry";
import { useUser } from "@/context/user-context";
import useEverTrue from "@/hooks/state/use-ever-true";
import {
  dismissLimitReached,
  getLimitReached,
  getServerLimitReached,
  subscribeLimitReached,
} from "@/lib/limits/limit-reached-store";
import {
  dismissSignOutQuestion,
  getServerSyncUi,
  getSyncUi,
  subscribeSyncUi,
} from "@/lib/offline/sync/sync-ui-store";

const ResetPasswordModal = dynamic(
  () =>
    loadWindow(() => import("@/components/custom/auth/reset-password-modal")),
  { ssr: false },
);
const AuthStatusModal = dynamic(
  () => loadWindow(() => import("@/components/custom/auth/auth-status-modal")),
  { ssr: false },
);
const ContactModal = dynamic(
  () => loadWindow(() => import("@/components/custom/contact/contact-modal")),
  { ssr: false },
);
const DonationModal = dynamic(
  () => loadWindow(() => import("@/components/custom/donation/donation-modal")),
  { ssr: false },
);
const LimitReachedDialog = dynamic(
  () =>
    loadWindow(
      () => import("@/components/custom/limit-reached/limit-reached-dialog"),
      { isInAddress: false },
    ),
  { ssr: false },
);
const SignOutUnsentDialog = dynamic(
  () =>
    loadWindow(
      () => import("@/components/custom/offline/sign-out-unsent-dialog"),
      { isInAddress: false },
    ),
  { ssr: false },
);

interface IPublicModalsOutletProps {
  target: ModalTarget | null;
}

export default function PublicModalsOutlet({
  target,
}: IPublicModalsOutletProps) {
  const name = target?.name;
  const { user } = useUser();
  // Held after close, not on a timer, so the exit animation never flips to the success copy.
  const [linkError, setLinkError] = useState<string>();
  if (name === "email-verified" || name === "email-changed") {
    const nextLinkError = "linkError" in target ? target.linkError : undefined;
    if (nextLinkError !== linkError) setLinkError(nextLinkError);
  }

  const limit = useSyncExternalStore(
    subscribeLimitReached,
    getLimitReached,
    getServerLimitReached,
  );
  const sync = useSyncExternalStore(
    subscribeSyncUi,
    getSyncUi,
    getServerSyncUi,
  );

  const needs = {
    resetPassword: useEverTrue(name === "reset-password"),
    emailVerified: useEverTrue(name === "email-verified"),
    emailChanged: useEverTrue(name === "email-changed"),
    contact: useEverTrue(name === "contact"),
    donation: useEverTrue(name === "donate"),
    limit: useEverTrue(limit.open),
    signOut: useEverTrue(sync.pendingSignOut !== null),
  };

  return (
    <>
      {needs.resetPassword && (
        <ResetPasswordModal open={name === "reset-password"} />
      )}
      {needs.emailVerified && (
        <AuthStatusModal
          open={name === "email-verified"}
          kind="email-verified"
          linkError={linkError}
        />
      )}
      {needs.emailChanged && (
        <AuthStatusModal
          open={name === "email-changed"}
          kind="email-changed"
          linkError={linkError}
        />
      )}

      {/* Keyed by account: it stays mounted across sign-ins, and its form holds what was typed. */}
      {needs.contact && (
        <ContactModal key={user?.id} open={name === "contact"} />
      )}
      {needs.donation && <DonationModal open={name === "donate"} />}

      {/* Opened by the query client, not the URL, since any create anywhere can hit a cap. */}
      {needs.limit && (
        <LimitReachedDialog
          open={limit.open}
          onOpenChange={(open) => !open && dismissLimitReached()}
        />
      )}

      {/* Opened from the user menu, not the URL. */}
      {needs.signOut && (
        <SignOutUnsentDialog
          open={sync.pendingSignOut !== null}
          onOpenChange={(open) => !open && dismissSignOutQuestion()}
        />
      )}
    </>
  );
}
