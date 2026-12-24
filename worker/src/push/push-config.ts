import { createECDH } from "node:crypto";

import { z } from "zod";

/** Caught before anyone's day is claimed; a cut off key would otherwise fail every device in turn. */
function isPair({ publicKey, privateKey }: Record<string, string>) {
  const curve = createECDH("prime256v1");

  try {
    curve.setPrivateKey(Buffer.from(privateKey!, "base64url"));
  } catch {
    return false;
  }

  return curve.getPublicKey("base64url") === publicKey;
}

// Node reads past a stray "=" or space in a key, but web-push refuses it on every send.
const URL_SAFE_BASE64 = /^[\w-]+$/;

const vapidSchema = z
  .object({
    publicKey: z.string().regex(URL_SAFE_BASE64),
    privateKey: z.string().regex(URL_SAFE_BASE64),
    /** The site's own address: where a push service finds us, and what a tap on a message opens. */
    subject: z.url({ protocol: /^https$/ }),
  })
  .refine(isPair, "VAPID_PRIVATE_KEY and VAPID_PUBLIC_KEY are not a pair");

export type VapidKeys = z.infer<typeof vapidSchema>;

/** Null without any key, so a site that sends no push stays quiet; some but not all is a mistake worth failing on. */
export function loadVapidKeys(
  env: NodeJS.ProcessEnv = process.env,
): VapidKeys | null {
  const raw = {
    publicKey: env.VAPID_PUBLIC_KEY || undefined,
    privateKey: env.VAPID_PRIVATE_KEY || undefined,
    subject: env.VAPID_SUBJECT || undefined,
  };

  return Object.values(raw).some((value) => value !== undefined)
    ? vapidSchema.parse(raw)
    : null;
}
