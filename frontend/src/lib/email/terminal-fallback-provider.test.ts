import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { IEmailProvider, IEmailResult } from "@/lib/email/provider";
import { TerminalFallbackProvider } from "@/lib/email/terminal-fallback-provider";

const message = {
  to: "kupac@example.com",
  subject: "Potvrdi email",
  react: createElement(
    "a",
    { href: "http://localhost:3000/api/auth/verify-email?token=abc" },
    "Potvrdi",
  ),
};

function providerReturning(result: IEmailResult): IEmailProvider {
  return { send: vi.fn().mockResolvedValue(result) };
}

describe("TerminalFallbackProvider", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("passes a successful send through and prints nothing", async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    const provider = new TerminalFallbackProvider(
      providerReturning({ id: "email-1", error: null }),
    );

    await expect(provider.send(message)).resolves.toEqual({
      id: "email-1",
      error: null,
    });
    expect(info).not.toHaveBeenCalled();
  });

  it("prints the link of a failed send and reports it as sent", async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    const provider = new TerminalFallbackProvider(
      providerReturning({ id: null, error: "API key is invalid" }),
    );

    await expect(provider.send(message)).resolves.toEqual({
      id: null,
      error: null,
    });

    const printed = info.mock.calls[0]?.[0];
    expect(printed).toContain("To: kupac@example.com");
    expect(printed).toContain("Subject: Potvrdi email");
    expect(printed).toContain(
      "http://localhost:3000/api/auth/verify-email?token=abc",
    );
  });
});
