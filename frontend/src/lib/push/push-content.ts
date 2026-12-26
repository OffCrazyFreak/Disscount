interface IPushContent {
  title: string;
  options: NotificationOptions;
  address: string;
}

/** A push that cannot be read still becomes a message, because browsers withdraw the permission after silent ones. */
export function readPushContent(
  payload: string | undefined,
  origin: string,
): IPushContent {
  const { title, body, lang, tag, navigate } = notificationIn(payload);

  return {
    title: textOr(title, "PingAI"),
    options: {
      body: textOr(body, ""),
      lang: textOr(lang, ""),
      tag: textOr(tag, "pingai"),
    },
    address: ownAddress(navigate, origin),
  };
}

// Read by hand, because a schema library would double the size of the service worker.
function notificationIn(payload: string | undefined): Record<string, unknown> {
  try {
    return JSON.parse(payload ?? "").notification ?? {};
  } catch {
    return {};
  }
}

function textOr(value: unknown, fallback: string): string {
  return typeof value === "string" && value !== "" ? value : fallback;
}

/** Only this site's own pages open from a message. URL.canParse is missing on iPhones before 17, which do get push. */
function ownAddress(address: unknown, origin: string): string {
  try {
    const url = new URL(String(address));
    if (url.origin === origin) return url.href;
  } catch {
    // Not an address, so the bell opens instead.
  }

  return `${origin}/?bell=push`;
}
