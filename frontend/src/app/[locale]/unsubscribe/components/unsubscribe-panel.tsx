"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { useMutation } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Link } from "@/i18n/navigation";
import { readUnsubscribeToken } from "@/lib/weekly-email/link-token-storage";
import {
  InvalidLinkError,
  takeBackUnsubscribe,
  unsubscribeByLink,
} from "@/lib/weekly-email/requests";

const SETTINGS = "/?modal=settings/obavijesti";

/** The token never changes while the page is open. */
function noChanges() {
  return () => undefined;
}

type Step = "ask" | "off" | "backOn" | "invalid";

/** Nothing changes before the button is pressed, because mail scanners open links by themselves. */
export default function UnsubscribePanel() {
  const t = useTranslations("unsubscribe");
  const locale = useLocale();
  const headingRef = useRef<HTMLHeadingElement>(null);
  // Undefined while rendering on the server, which never sees the token.
  const token = useSyncExternalStore(
    noChanges,
    readUnsubscribeToken,
    () => undefined,
  );

  const turnOff = useMutation({
    mutationFn: () => unsubscribeByLink(token ?? "", locale),
  });
  const undoToken = turnOff.data;
  const takeBack = useMutation({
    mutationFn: () => takeBackUnsubscribe(undoToken ?? "", locale),
  });

  // After half an hour only settings can turn it on again.
  const isUndoOver = takeBack.error instanceof InvalidLinkError;

  const step = currentStep();
  const hasFailed =
    (turnOff.isError && step === "ask") ||
    (takeBack.isError && step === "off" && !isUndoOver);

  function currentStep(): Step {
    if (token === null || turnOff.error instanceof InvalidLinkError) {
      return "invalid";
    }
    if (takeBack.isSuccess) return "backOn";

    return turnOff.isSuccess ? "off" : "ask";
  }

  useEffect(() => {
    // The pressed button is gone by then, and the new heading tells a screen reader what happened.
    if (step !== "ask") headingRef.current?.focus();
  }, [step]);

  return (
    <Card className="w-full max-w-md py-8">
      <CardHeader className="space-y-2 text-center">
        <h1
          ref={headingRef}
          tabIndex={-1}
          className="text-2xl font-bold text-pretty outline-none"
        >
          {t(`${step}.heading`)}
        </h1>

        {(step === "ask" || step === "invalid") && (
          <p className="text-muted-foreground">{t(`${step}.text`)}</p>
        )}
      </CardHeader>

      <CardContent className="pt-4 text-center">
        {step === "ask" && (
          <Button
            aria-busy={turnOff.isPending}
            onClick={() => {
              if (token && !turnOff.isPending) turnOff.mutate();
            }}
          >
            {t("ask.button")}
          </Button>
        )}

        {step === "off" && undoToken && !isUndoOver && (
          <Button
            variant="outline"
            aria-busy={takeBack.isPending}
            onClick={() => {
              if (!takeBack.isPending) takeBack.mutate();
            }}
          >
            {t("off.undo")}
          </Button>
        )}

        {(step === "invalid" || isUndoOver) && (
          <Button variant="outline" asChild>
            <Link href={SETTINGS}>{t("invalid.settings")}</Link>
          </Button>
        )}

        {/* Stays mounted, so a screen reader hears the line when it appears. */}
        <p role="status" className="text-destructive text-sm not-empty:mt-4">
          {hasFailed && t("failed")}
        </p>
      </CardContent>
    </Card>
  );
}
