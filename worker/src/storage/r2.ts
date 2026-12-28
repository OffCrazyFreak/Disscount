import { createReadStream, createWriteStream } from "node:fs";
import { stat } from "node:fs/promises";
import type { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

import {
  DeleteObjectCommand,
  GetObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";

import type { StorageConfig } from "../config.js";

// R2 has no spending cap, so the worker stops below its free 10 GB.
export const STORAGE_LIMIT_BYTES = 8 * 1024 ** 3;

export interface IObjectStore {
  putFile(
    key: string,
    path: string,
    contentType: string,
    signal?: AbortSignal,
  ): Promise<string | void>;
  totalBytes(): Promise<number>;
}

/** A store whose files can also be read back and dropped, which only the history backup needs. */
export interface IBackupStore extends IObjectStore {
  listFiles(
    prefix: string,
  ): Promise<{ key: string; size: number; etag?: string }[]>;
  getFile(key: string, path: string): Promise<void>;
  remove(key: string): Promise<void>;
}

export function createR2Store(config: StorageConfig): IBackupStore {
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
    // Without these a silent connection would hang a job, and the schedule waits for it.
    requestHandler: { connectionTimeout: 10_000, socketTimeout: 120_000 },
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
    // Every file is far under R2's single-upload limit, so no multipart upload.
    async putFile(key, path, contentType, signal) {
      const { size } = await stat(path);
      // Streamed, because a first day's history is hundreds of MB next to DuckDB in the worker's memory limit.
      const body = createReadStream(path);

      try {
        const result = await client.send(
          new PutObjectCommand({
            Bucket: config.bucket,
            Key: key,
            Body: body,
            ContentLength: size,
            ContentType: contentType,
          }),
          { abortSignal: signal },
        );
        return result.ETag;
      } finally {
        body.destroy();
      }
    },

    async listFiles(prefix) {
      const files: { key: string; size: number; etag?: string }[] = [];

      for await (const object of objects(prefix)) {
        files.push({
          key: object.Key!,
          size: object.Size ?? 0,
          etag: object.ETag,
        });
      }

      return files;
    },

    async getFile(key, path) {
      const { Body } = await client.send(
        new GetObjectCommand({ Bucket: config.bucket, Key: key }),
      );

      await pipeline(Body as Readable, createWriteStream(path));
    },

    async remove(key) {
      await client.send(
        new DeleteObjectCommand({ Bucket: config.bucket, Key: key }),
      );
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
