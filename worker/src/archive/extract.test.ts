import { execFile } from "node:child_process";
import { mkdtemp, open, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { promisify } from "node:util";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { fixtureArchive } from "../../test/archive.js";
import { extractArchive, listChains } from "./extract.js";

const run = promisify(execFile);

let zipPath: string;
let dir: string;

beforeEach(async () => {
  zipPath = await fixtureArchive("day1");
  dir = await mkdtemp(join(tmpdir(), "worker-extract-"));
});

afterEach(async () => {
  await rm(dirname(zipPath), { recursive: true, force: true });
  await rm(dir, { recursive: true, force: true });
});

/** Rewrites a file's unpacked size in the archive's own lists, as a hostile archive would. */
async function listSizeAs(path: string, real: number, listed: number) {
  const archive = await readFile(path);
  const pattern = Buffer.alloc(4);
  pattern.writeUInt32LE(real);

  let at = archive.indexOf(pattern);
  expect(at).toBeGreaterThan(-1);
  for (; at !== -1; at = archive.indexOf(pattern, at + 4)) {
    archive.writeUInt32LE(listed, at);
  }

  await writeFile(path, archive);
}

describe("extractArchive", () => {
  it("lists only store folders and ignores archive-info.txt", async () => {
    await extractArchive(zipPath, dir);

    expect(await listChains(dir)).toEqual(["alpha", "beta"]);
  });

  it("refuses an archive that unpacks past the limit", async () => {
    await expect(
      extractArchive(zipPath, dir, { maxBytes: 100 }),
    ).rejects.toThrow("unpacks to over 100 bytes");
  });

  it("refuses an archive of very many empty files", async () => {
    const source = await mkdtemp(join(tmpdir(), "worker-many-"));
    await run(
      "sh",
      ["-c", "mkdir many && cd many && seq 10001 | xargs touch"],
      {
        cwd: source,
      },
    );
    await run("zip", ["-q", "-r", "many.zip", "many"], { cwd: source });

    await expect(extractArchive(join(source, "many.zip"), dir)).rejects.toThrow(
      "10000 files",
    );
    await rm(source, { recursive: true, force: true });
  });

  it("stops unpacking once the limit is passed, whatever sizes the archive lists", async () => {
    const source = await mkdtemp(join(tmpdir(), "worker-large-"));
    const bytes = 200_000_000;
    const file = await open(join(source, "prices.csv"), "w");
    await file.truncate(bytes);
    await file.close();
    await run("zip", ["-q", "-1", "large.zip", "prices.csv"], { cwd: source });
    await listSizeAs(join(source, "large.zip"), bytes, 1000);

    await expect(
      extractArchive(join(source, "large.zip"), dir, {
        maxBytes: 1_000_000,
        checkEveryMs: 5,
      }),
    ).rejects.toThrow("unpacks to over 1000000 bytes");

    expect((await stat(join(dir, "prices.csv"))).size).toBeLessThan(bytes);
    await rm(source, { recursive: true, force: true });
  });
});
