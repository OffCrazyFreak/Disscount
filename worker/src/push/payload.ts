import type { IMessage } from "./compose-message.js";

const DEFAULT_LOCALE = "hr";

/**
 * The format iPhones and Firefox show without our code (https://www.w3.org/TR/push-api, declarative push messages);
 * the service worker shows the same for the others.
 */
export function pushPayload(
  { title, body }: IMessage,
  { site, locale, day }: { site: string; locale: string; day: string },
): string {
  const page = locale === DEFAULT_LOCALE ? "/" : `/${locale}`;

  return JSON.stringify({
    web_push: 8030,
    notification: {
      title,
      body,
      lang: locale,
      tag: day,
      navigate: new URL(`${page}?bell=push`, site).href,
    },
  });
}
