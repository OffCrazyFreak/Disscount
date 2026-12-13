import { execFile, spawn } from "node:child_process";
import { createWriteStream } from "node:fs";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { promisify } from "node:util";
import type { ReadableStream as WebReadableStream } from "node:stream/web";

import { createMemberScanner } from "./gml-scanner.js";

/** The zip goes to disk first, because Info-ZIP reads its central directory from the end. */
export async function saveDownload(
  body: ReadableStream<Uint8Array>,
  path: string,
  signal: AbortSignal,
): Promise<void> {
  await pipeline(
    Readable.fromWeb(body as WebReadableStream<Uint8Array>),
    createWriteStream(path),
    { signal },
  );
}

/** The register is exported daily, so its newest member's time is the date of the data's last change. */
export async function zipMemberDate(
  zipPath: string,
  signal: AbortSignal,
): Promise<string | null> {
  // `-Z -T` lists each member with its time as yyyymmdd.hhmmss.
  const { stdout } = await promisify(execFile)("unzip", ["-Z", "-T", zipPath], {
    signal,
  });

  return latestMemberDate(stdout);
}

export function latestMemberDate(listing: string): string | null {
  const dates = [...listing.matchAll(/\s(\d{4})(\d\d)(\d\d)\.\d{6}\s/g)].map(
    ([, year, month, day]) => `${year}-${month}-${day}`,
  );

  // A zip written without times carries 1980-01-01, which says nothing about the data.
  const real = dates.filter((date) => date >= "2000-01-01");

  return real.length ? real.sort().at(-1)! : null;
}

/** One entry at a time in the given order, streamed by Info-ZIP, so the 2.6 GB of GML never sits in memory. */
export async function scanZipMembers(
  zipPath: string,
  members: [name: string, handler: (member: string) => void][],
  signal: AbortSignal,
): Promise<void> {
  for (const [name, handler] of members) {
    await scanMember(zipPath, name, handler, signal);
  }
}

function scanMember(
  zipPath: string,
  name: string,
  handler: (member: string) => void,
  signal: AbortSignal,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const scanner = createMemberScanner(handler);
    const unzip = spawn("unzip", ["-p", zipPath, name], {
      signal,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let failure: unknown = null;
    let stderr = "";

    unzip.stdout.on("data", (chunk: Buffer) => {
      if (failure !== null) return;

      try {
        scanner.write(chunk);
      } catch (error) {
        failure = error;
        unzip.kill();
      }
    });
    unzip.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString();
    });
    unzip.on("error", (error) => {
      failure ??= error;
    });
    unzip.on("close", (code) => {
      if (failure !== null) return reject(failure);
      if (code !== 0) {
        return reject(
          new Error(`unzip ${name} exited with ${code}: ${stderr.trim()}`),
        );
      }

      try {
        scanner.end();
        resolve();
      } catch (error) {
        reject(error);
      }
    });
  });
}
