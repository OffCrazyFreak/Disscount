import { createWriteStream } from "node:fs";
import { rm, stat } from "node:fs/promises";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { setTimeout as sleep } from "node:timers/promises";
import type { ReadableStream } from "node:stream/web";

import { log } from "../log.js";

import type { ArchiveVersion } from "./list.js";

const ATTEMPTS = 5;

export interface IDownloadedArchive {
  path: string;
  etag: string | null;
}

async function sizeOnDisk(path: string): Promise<number> {
  try {
    return (await stat(path)).size;
  } catch {
    return 0;
  }
}

// Resumes with a Range request after a dropped connection. If-Range makes the server send the whole new
// file instead of the rest of the old one when upstream republished the archive in between.
// The ETag is kept as soon as the headers arrive, so a transfer that drops midway can still resume.
async function attempt(
  url: string,
  path: string,
  state: { etag: string | null },
) {
  const have = await sizeOnDisk(path);
  const headers: Record<string, string> = {};

  if (have > 0 && state.etag) {
    headers.Range = `bytes=${have}-`;
    headers["If-Range"] = state.etag;
  }

  const response = await fetch(url, {
    headers,
    signal: AbortSignal.timeout(15 * 60_000),
  });

  if (response.status !== 200 && response.status !== 206) {
    throw new Error(`archive download answered ${response.status}`);
  }

  if (!response.body) {
    throw new Error("archive download had no body");
  }

  state.etag = response.headers.get("etag");

  const append = response.status === 206;
  const body = Readable.fromWeb(response.body as ReadableStream<Uint8Array>);

  await pipeline(body, createWriteStream(path, { flags: append ? "a" : "w" }));
}

export async function downloadArchive(
  version: ArchiveVersion,
  path: string,
): Promise<IDownloadedArchive> {
  const state: { etag: string | null } = { etag: null };

  for (let tries = 1; ; tries++) {
    try {
      await attempt(version.url, path, state);
      const size = await sizeOnDisk(path);

      // The list's size is the published file; a different one is a newer version or a broken transfer.
      if (size !== version.size) {
        await rm(path, { force: true });
        state.etag = null;
        throw new Error(
          `downloaded ${size} bytes, the list says ${version.size}`,
        );
      }

      return { path, etag: state.etag };
    } catch (error) {
      if (tries >= ATTEMPTS) {
        throw error;
      }

      log.warn("archive download failed, retrying", {
        date: version.date,
        attempt: tries,
        error: String(error),
      });
      await sleep(5_000 * 2 ** (tries - 1));
    }
  }
}
