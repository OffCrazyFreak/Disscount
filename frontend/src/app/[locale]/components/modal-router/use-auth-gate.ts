"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";

import type { AuthMode } from "@/components/custom/auth/auth-modal";
import { AUTH_MODAL_NAMES, isPublicModal } from "@/lib/modal/modal-registry";
import type { ModalTarget } from "@/lib/modal/modal-registry";
import { closeModalUrl, swapModalUrl } from "@/lib/modal/modal-navigation";

const AUTH_MODE_BY_NAME: Record<string, AuthMode> = {
  login: "login",
  signup: "signup",
  "forgot-password": "forgot",
};

const MODE_TO_TARGET_NAME = {
  login: "login",
  signup: "signup",
  forgot: "forgot-password",
} as const;

type GateKey =
  `modalRouter.gate.${"addToList" | "watchlist" | "manageLists" | "manageCards" | "settings" | "onboarding"}`;

const GATE_MESSAGES: Record<string, GateKey> = {
  "add-to-list": "modalRouter.gate.addToList",
  "add-plain-item": "modalRouter.gate.addToList",
  watchlist: "modalRouter.gate.watchlist",
  "shopping-list": "modalRouter.gate.manageLists",
  "shopping-list-actions": "modalRouter.gate.manageLists",
  "digital-card": "modalRouter.gate.manageCards",
  settings: "modalRouter.gate.settings",
  onboarding: "modalRouter.gate.onboarding",
};

function isAuthModalName(name: string): boolean {
  return (AUTH_MODAL_NAMES as readonly string[]).includes(name);
}

interface IAuthGateInputs {
  target: ModalTarget | null;
  canOpenTarget: boolean;
  isLoading: boolean;
  /** Also before the first session check ends, so a tapped login button opens at once. */
  isExpectedSignedOut: boolean;
  /** The account is known, but its session or profile did not load. */
  hasUnverifiedAccount: boolean;
}

export default function useAuthGate({
  target,
  canOpenTarget,
  isLoading,
  isExpectedSignedOut,
  hasUnverifiedAccount,
}: IAuthGateInputs) {
  const t = useTranslations("shell");

  const isSignedOut = !canOpenTarget && !isLoading;
  const isAuthTarget = !!target && isAuthModalName(target.name);
  const isPublicTarget = !!target && isPublicModal(target.name);

  const isAccountTarget = !!target && !isAuthTarget && !isPublicTarget;

  // A login would not help here, and it would tell someone who is signed in that they are not.
  const hasAccountFailed =
    isAccountTarget && !canOpenTarget && hasUnverifiedAccount;

  // The modal param stays in the URL, so the intended modal opens after login.
  const needsAuthGate = isAccountTarget && isSignedOut && !hasUnverifiedAccount;

  const showAuthModal =
    (isAuthTarget && (isSignedOut || isExpectedSignedOut)) || needsAuthGate;

  // Tracked locally, since the URL still holds the gated target.
  const [gateMode, setGateMode] = useState<AuthMode>("login");

  const authMode: AuthMode = needsAuthGate
    ? gateMode
    : ((target && AUTH_MODE_BY_NAME[target.name]) ?? "login");

  const gateKey = needsAuthGate ? GATE_MESSAGES[target.name] : undefined;
  const gateMessage = gateKey ? t(gateKey) : undefined;

  function handleModeChange(mode: AuthMode) {
    if (needsAuthGate) setGateMode(mode);
    else swapModalUrl({ name: MODE_TO_TARGET_NAME[mode] });
  }

  function handleAuthOpenChange(open: boolean) {
    if (open) return;
    setGateMode("login");
    closeModalUrl();
  }

  function handleAuthSuccess() {
    setGateMode("login");
    if (!needsAuthGate) closeModalUrl();
  }

  return {
    showAuthModal,
    hasAccountFailed,
    authMode,
    gateMessage,
    handleModeChange,
    handleAuthOpenChange,
    handleAuthSuccess,
  };
}
