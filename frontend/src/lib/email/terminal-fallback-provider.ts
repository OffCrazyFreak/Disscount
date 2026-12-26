import { render } from "react-email";

import {
  IEmailMessage,
  IEmailProvider,
  IEmailResult,
} from "@/lib/email/provider";

// A local clone rarely has a Resend key, and sign-in refuses an unverified address without the emailed link.
export class TerminalFallbackProvider implements IEmailProvider {
  constructor(private readonly provider: IEmailProvider) {}

  async send(message: IEmailMessage): Promise<IEmailResult> {
    const result = await this.provider.send(message);

    if (!result.error) return result;

    const text = await render(message.react, { plainText: true });

    console.info(
      [
        `[email] Not sent (${result.error}), printed here instead.`,
        `To: ${message.to}`,
        `Subject: ${message.subject}`,
        "",
        text,
      ].join("\n"),
    );

    return { id: null, error: null };
  }
}
