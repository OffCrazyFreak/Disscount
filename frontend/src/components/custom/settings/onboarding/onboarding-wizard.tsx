"use client";

import { ArrowLeft, ArrowRight, Check, LogOut } from "lucide-react";
import { toast } from "sonner";
import { useTranslations } from "next-intl";

import LoadFailedLine from "@/components/custom/common/feedback/load-failed-line";
import { ModalShell } from "@/components/custom/modal/modal-shell";
import { Button } from "@/components/ui/button";
import { closeModalUrl } from "@/lib/modal/modal-navigation";
import { useUser } from "@/context/user-context";
import { useSettingsUi } from "@/components/custom/settings/settings-context";
import useSwipeHorizontal from "@/hooks/gestures/use-swipe-horizontal";
import { ONBOARDING_STEPS } from "@/components/custom/settings/onboarding/onboarding-steps";
import WizardProgressDots from "@/components/custom/settings/onboarding/components/wizard-progress-dots";
import WizardStepPanel from "@/components/custom/settings/onboarding/components/wizard-step-panel";
import { useOnboarding } from "@/components/custom/settings/onboarding/hooks/use-onboarding";

interface IOnboardingWizardProps {
  open: boolean;
  mode: "required" | "replay";
  save: () => Promise<boolean>;
  saving: boolean;
}

export default function OnboardingWizard({
  open,
  mode,
  save,
  saving,
}: IOnboardingWizardProps) {
  const {
    step,
    direction,
    currentStep,
    title,
    description,
    isLast,
    isFirst,
    next,
    back,
    finish,
    rootError,
  } = useOnboarding({ open, save });
  const t = useTranslations("settings");
  const { logout } = useUser();

  const StepComponent = currentStep.component;
  const { isReady, hasFailed } = useSettingsUi();
  // Finishing saves the whole pin lists, and ones that did not load would be saved as empty.
  const busy = saving || !isReady;
  const required = mode === "required";

  const swipe = useSwipeHorizontal({
    onSwipeLeft: () => {
      if (!busy) void next();
    },
    onSwipeRight: back,
    enabled: !saving,
  });

  // Strip first, because the host unmounts with the session and the param would open the auth gate.
  async function handleLogout() {
    closeModalUrl();
    try {
      await logout();
    } catch {
      // The wizard is gone, and the caller's void handleLogout() would make this an unhandled rejection.
      toast.error(t("onboarding.logoutFailed"));
    }
  }

  return (
    <ModalShell
      open={open}
      onOpenChange={(isOpen) => {
        if (!isOpen && !required) closeModalUrl();
      }}
      title={title}
      description={description ?? t("onboarding.fallbackDescription")}
      srOnlyDescription={!description}
      preventClose={required || saving}
      onSubmit={() => void (isLast ? finish() : next())}
      submitDisabled={busy}
      headerExtra={
        <div className="pt-2">
          <WizardProgressDots count={ONBOARDING_STEPS.length} current={step} />
        </div>
      }
      footer={
        // Same left/right split as ModalShellFooter.
        <div className="flex items-center gap-2 px-6 pb-6 pt-4">
          {/* One slot: Natrag from step 1 on, and on step 0 the only way out of a wizard that cannot be closed. */}
          {isFirst ? (
            required && (
              <Button
                type="button"
                variant="outline"
                onClick={() => void handleLogout()}
                disabled={saving}
                icon={LogOut}
                iconPlacement="left"
              >
                {t("onboarding.logout")}
              </Button>
            )
          ) : (
            <Button
              type="button"
              variant="outline"
              onClick={back}
              disabled={saving}
              icon={ArrowLeft}
              iconPlacement="left"
            >
              {t("onboarding.back")}
            </Button>
          )}

          <div className="ml-auto">
            {isLast ? (
              <Button
                type="button"
                onClick={() => void finish()}
                loading={saving}
                disabled={busy}
                icon={Check}
                iconPlacement="left"
              >
                {t("onboarding.finish")}
              </Button>
            ) : (
              <Button
                type="button"
                onClick={() => void next()}
                disabled={busy}
                icon={ArrowRight}
                iconPlacement="right"
              >
                {t("onboarding.next")}
              </Button>
            )}
          </div>
        </div>
      }
    >
      <div {...swipe}>
        {rootError && (
          <div
            role="alert"
            className="mb-4 rounded-md border border-destructive/20 bg-destructive/10 p-3 text-sm text-destructive"
          >
            {rootError}
          </div>
        )}

        {hasFailed && <LoadFailedLine message={t("modal.loadFailed")} />}

        <WizardStepPanel stepId={currentStep.id} direction={direction}>
          {/* The saved values replace anything typed before they arrive. */}
          <fieldset disabled={!isReady} className="contents">
            <StepComponent />
          </fieldset>
        </WizardStepPanel>
      </div>
    </ModalShell>
  );
}
