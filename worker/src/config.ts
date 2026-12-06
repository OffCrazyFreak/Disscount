import { z } from "zod";

const storageSchema = z.object({
  endpoint: z.url(),
  bucket: z.string().min(1),
  accessKeyId: z.string().min(1),
  secretAccessKey: z.string().min(1),
});

export type StorageConfig = z.infer<typeof storageSchema>;

export interface IConfig {
  // Null turns the worker off: it logs that and exits, so dev and the image smoke test run without a bucket.
  storage: StorageConfig | null;
  workDir: string;
  sentryDsn: string | undefined;
  sentryEnvironment: string | undefined;
  healthchecksPingKey: string | undefined;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): IConfig {
  const raw = {
    endpoint: env.PRICES_R2_ENDPOINT || undefined,
    bucket: env.PRICES_R2_BUCKET || undefined,
    accessKeyId: env.PRICES_R2_ACCESS_KEY_ID || undefined,
    secretAccessKey: env.PRICES_R2_SECRET_ACCESS_KEY || undefined,
  };

  const anySet = Object.values(raw).some((value) => value !== undefined);

  return {
    storage: anySet ? storageSchema.parse(raw) : null,
    workDir: env.WORKER_WORK_DIR || "/work",
    sentryDsn: env.WORKER_SENTRY_DSN || undefined,
    sentryEnvironment: env.SENTRY_ENVIRONMENT || undefined,
    healthchecksPingKey: env.BACKUP_HEALTHCHECKS_PING_KEY || undefined,
  };
}
