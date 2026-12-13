import { spawn } from "node:child_process";
import { createWriteStream } from "node:fs";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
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
