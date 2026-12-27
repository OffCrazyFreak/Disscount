import type { ReactNode } from "react";
import { screen } from "@testing-library/react";
import { FormProvider, useForm } from "react-hook-form";
import { describe, expect, it, vi } from "vitest";

import OnboardingWizard from "@/components/custom/settings/onboarding/onboarding-wizard";
import SettingsUiProvider, {
  type ISettingsUiContextValue,
} from "@/components/custom/settings/settings-context";
import hr from "@/i18n/messages/hr";
import { renderWithProviders } from "@/test/render";

vi.mock("@/context/user-context", () => ({
  useUser: () => ({
    user: { onboardingOutcome: "skipped:1" },
    logout: vi.fn(),
  }),
}));
vi.mock(
  "@/components/custom/settings/onboarding/components/wizard-step-panel",
  () => ({
    default: ({ children }: { children: ReactNode }) => children,
  }),
);

const PINS_FAILED = {
  isReady: false,
  hasFailed: true,
} as ISettingsUiContextValue;

function SettingsForm({ children }: { children: ReactNode }) {
  const form = useForm({ defaultValues: { username: "" } });

  return (
    <SettingsUiProvider value={PINS_FAILED}>
      <FormProvider {...form}>{children}</FormProvider>
    </SettingsUiProvider>
  );
}

describe("OnboardingWizard when the pinned stores did not load", () => {
  it("lets a person back to the log out button, but not on to a save", () => {
    renderWithProviders(
      <SettingsForm>
        <OnboardingWizard
          open
          mode="required"
          save={vi.fn(async () => true)}
          saving={false}
        />
      </SettingsForm>,
    );

    expect(
      screen.getByRole("button", { name: hr.settings.onboarding.back }),
    ).toBeEnabled();
    expect(
      screen.getByRole("button", { name: hr.settings.onboarding.next }),
    ).toBeDisabled();
    // The saved values would replace anything typed now.
    expect(screen.getAllByRole("textbox")[0]).toBeDisabled();
    expect(
      screen.getByRole("button", { name: hr.common.loadFailed.retry }),
    ).toBeEnabled();
  });
});
