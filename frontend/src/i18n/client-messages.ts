import type { AbstractIntlMessages } from "next-intl";

// Read only on the server (emails, the privacy policy, catalogue pages, page metadata), so browsers never load them.
export const SERVER_ONLY_NAMESPACES = [
  "categories",
  "chains",
  "emails",
  "metadata",
  "privacyPolicy",
] as const;

const SERVER_ONLY = new Set<string>(SERVER_ONLY_NAMESPACES);

/** The messages the root layout hands to client components: every namespace but the server-only ones. */
export function clientMessages(
  messages: AbstractIntlMessages,
): AbstractIntlMessages {
  return Object.fromEntries(
    Object.entries(messages).filter(
      ([namespace]) => !SERVER_ONLY.has(namespace),
    ),
  );
}
