import { describe, expect, it, vi } from "vitest";

import hr from "@/i18n/messages/hr";

vi.mock("server-only", () => ({}));

const { buildActionEmail } = await import("@/lib/email/email-copy");

describe("the footnote of a confirmation mail", () => {
  it("warns about a foreign password only when the mail is for a new sign-up", async () => {
    const { verification } = hr.emails;
    const url = "https://pingai.eu/link";

    const signUp = await buildActionEmail("hr", "verification", url);
    const change = await buildActionEmail("hr", "verification", url, {
      isEmailChange: true,
    });

    expect(signUp.props.footnote).toBe(verification.footnote);
    expect(change.props.footnote).toBe(verification.footnoteEmailChange);
  });
});
