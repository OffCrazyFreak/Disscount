import {
  GetObjectCommand,
  ListObjectsV2Command,
  NoSuchKey,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";

import type { StorageConfig } from "../config.js";

// R2 has no spending cap, so the worker refuses to write past this; at the measured rates the price data
// stays inside R2's free 10 GB for years (price platform plan, Storage).
export const STORAGE_LIMIT_BYTES = 8 * 1024 ** 3;

export interface IObjectStore {
  putJson(key: string, value: unknown): Promise<void>;
  getJson<T>(key: string): Promise<T | null>;
  listKeys(prefix: string): Promise<string[]>;
  totalBytes(): Promise<number>;
}

export function createR2Store(config: StorageConfig): IObjectStore {
  const client = new S3Client({
    region: "auto",
    endpoint: config.endpoint,
    // R2 accepts both URL styles; path style also works with a local S3 such as MinIO and needs no bucket DNS.
    forcePathStyle: true,
    credentials: {
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
    },
    // R2 rejects the SDK's default checksum trailers, which the backend's old R2 client ran into.
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
  });

  async function* objects(prefix: string) {
    let token: string | undefined;

    do {
      const page = await client.send(
        new ListObjectsV2Command({
          Bucket: config.bucket,
          Prefix: prefix,
          ContinuationToken: token,
        }),
      );

      yield* page.Contents ?? [];
      token = page.NextContinuationToken;
    } while (token);
  }

  return {
    async putJson(key, value) {
      await client.send(
        new PutObjectCommand({
          Bucket: config.bucket,
          Key: key,
          Body: JSON.stringify(value, null, 2),
          ContentType: "application/json",
        }),
      );
    },

    async getJson(key) {
      try {
        const object = await client.send(
          new GetObjectCommand({ Bucket: config.bucket, Key: key }),
        );

        return JSON.parse(await object.Body!.transformToString());
      } catch (error) {
        if (error instanceof NoSuchKey) {
          return null;
        }

        throw error;
      }
    },

    async listKeys(prefix) {
      const keys: string[] = [];

      for await (const object of objects(prefix)) {
        keys.push(object.Key!);
      }

      return keys;
    },

    async totalBytes() {
      let total = 0;

      for await (const object of objects("")) {
        total += object.Size ?? 0;
      }

      return total;
    },
  };
}
