import { randomUUID } from "node:crypto";
import { mkdir, readdir, readFile, rm } from "node:fs/promises";
import { join } from "node:path";

import { z } from "zod";

import { log } from "../log.js";
import { replaceFile } from "../replace-file.js";
import type { IUpstreamChange } from "./find-changes.js";

/** Tells the owner, and returns the changes that did not get through. */
export type SendChanges = (
  changes: IUpstreamChange[],
) => Promise<IUpstreamChange[]>;

const changesSchema = z.array(
  z.object({ title: z.string(), sources: z.array(z.string()) }),
);

function outboxPath(workDir: string) {
  return join(workDir, "state", "upstream-outbox");
}

/** One file per check, so two runs at once never write over each other's changes. */
export async function putInOutbox(workDir: string, changes: IUpstreamChange[]) {
  if (changes.length === 0) return;

  for (const { title, sources } of changes) {
    log.warn("upstream changed", { title, sources });
  }

  await mkdir(outboxPath(workDir), { recursive: true });
  await replaceFile(
    join(outboxPath(workDir), `${Date.now()}-${randomUUID()}.json`),
    JSON.stringify(changes),
  );
}

async function sendFile(path: string, send: SendChanges) {
  const changes = changesSchema.parse(JSON.parse(await readFile(path, "utf8")));
  const unsent = await send(changes);

  if (unsent.length === 0) {
    await rm(path, { force: true });
    return;
  }

  log.warn("upstream changes not sent, trying again at the next run", {
    count: unsent.length,
  });
  await replaceFile(path, JSON.stringify(unsent));
}

/** Sends every change still waiting, and keeps those that did not get through for the next run. */
export async function sendOutbox(workDir: string, send: SendChanges) {
  const names = await readdir(outboxPath(workDir)).catch(() => []);

  for (const name of names.filter((file) => file.endsWith(".json")).sort()) {
    // One damaged file, or one another run just sent, must not hold up the rest.
    await sendFile(join(outboxPath(workDir), name), send).catch(
      (error: unknown) =>
        log.warn("an outbox file was not sent", { name, error: String(error) }),
    );
  }
}
