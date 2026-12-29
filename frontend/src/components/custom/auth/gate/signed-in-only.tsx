"use client";

import { ReactNode, Suspense } from "react";

import AccountPageLoading from "@/components/custom/auth/gate/account-page-loading";
import SignedOutGuess from "@/components/custom/auth/gate/signed-out-guess";
import { useUser } from "@/context/user-context";

interface ISignedInOnlyProps {
  signedOut: ReactNode;
  children: ReactNode;
}

export default function SignedInOnly({
  signedOut,
  children,
}: ISignedInOnlyProps) {
  const { isSignedOut } = useUser();

  if (isSignedOut) {
    return (
      <SignedOutGuess loading={<AccountPageLoading />}>
        {signedOut}
      </SignedOutGuess>
    );
  }

  return <Suspense fallback={<AccountPageLoading />}>{children}</Suspense>;
}
