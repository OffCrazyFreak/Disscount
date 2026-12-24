import { z } from "zod";

const vapidSchema = z.object({
  publicKey: z.string().min(1),
  privateKey: z.string().min(1),
  /** The site's own address: where a push service finds us, and what a tap on a message opens. */
  subject: z.url({ protocol: /^https$/ }),
});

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
