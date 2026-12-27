"use client";

import { ReactNode } from "react";

import { useUser } from "@/context/user-context";
import { cn } from "@/lib/utils";

interface ISignedOutGuessProps {
  /** Shown instead, until scripts run, on a device that remembers an account. */
  loading: ReactNode;
  children: ReactNode;
}

/** The HTML is one for everyone and signed out; a layout script marks a device that remembers an account. */
export default function SignedOutGuess({
  loading,
  children,
}: ISignedOutGuessProps) {
  const { isInitializing } = useUser();

  return (
    <>
      <div
        className={cn("contents", isInitializing && "expects-account:hidden")}
      >
        {children}
      </div>

      {isInitializing && (
        <div className="hidden expects-account:contents">{loading}</div>
      )}
    </>
  );
}
