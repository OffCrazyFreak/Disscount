import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import type { Reauth } from "@/components/custom/settings/security/hooks/use-reauth";
import type { IProofFailure } from "@/components/custom/settings/security/reauth/reauth-requests";
import ReauthDialog from "@/components/custom/settings/security/reauth/reauth-dialog";
import hrSettings from "@/i18n/messages/hr/settings.json";
import { renderWithProviders } from "@/test/render";

type Submit = NonNullable<Reauth["request"]>["submit"];

function passwordReauth(submit: Submit): Reauth {
  return {
    method: "password",
    request: {
      id: 1,
      title: "Obriši račun",
      description: "Trajno",
      confirmLabel: "Obriši",
      isDestructive: true,
      submit,
    },
    isOpen: true,
    delivery: "sent",
    resendAt: 0,
    ask: vi.fn(),
    withFreshSession: vi.fn(),
    resendCode: vi.fn(),
    close: vi.fn(),
  };
}

async function submitPassword(submit: Submit) {
  renderWithProviders(
    <ReauthDialog
      reauth={passwordReauth(submit)}
      email="ana@example.com"
      onForgotPassword={vi.fn()}
      isSendingRecovery={false}
    />,
  );

  const user = userEvent.setup();
  await user.type(document.getElementById("reauth-password")!, "pw");
  await user.click(screen.getByRole("button", { name: "Obriši" }));

  return screen.findByRole("alert");
}

function submitPasswordWith(failure: IProofFailure) {
  return submitPassword(vi.fn().mockResolvedValue(failure));
}

describe("ReauthDialog", () => {
  it("tells the last admin why the account stays", async () => {
    const alert = await submitPasswordWith({ reason: "last-admin" });

    expect(alert).toHaveTextContent(
      hrSettings.security.actions.lastAdminDelete,
    );
  });

  it("keeps the generic message for any other failure", async () => {
    const alert = await submitPasswordWith({ reason: "failed" });

    expect(alert).toHaveTextContent(hrSettings.security.submit.generic);
  });

  it("can be closed again when the connection drops during the request", async () => {
    const alert = await submitPassword(
      vi.fn().mockRejectedValue(new TypeError("Failed to fetch")),
    );

    expect(alert).toHaveTextContent(hrSettings.security.submit.generic);
    expect(
      screen.getByRole("button", { name: hrSettings.security.reauth.cancel }),
    ).toBeEnabled();
  });
});
