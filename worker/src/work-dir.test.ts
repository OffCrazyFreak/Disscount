import { mkdtemp, readdir, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { removeAbandonedDirs } from "./work-dir.js";

let workDir: string;

beforeEach(async () => {
  workDir = await mkdtemp(join(tmpdir(), "worker-dirs-"));
});

afterEach(async () => {
  await rm(workDir, { recursive: true, force: true });
});

describe("removeAbandonedDirs", () => {
  it("skips an entry that disappeared after the folder was listed", async () => {
    // A link to a missing folder fails stat the way a folder removed by a finishing run does.
    await symlink(join(workDir, "gone"), join(workDir, "2026-12-06-done"));

    await expect(
      removeAbandonedDirs(workDir, new Date()),
    ).resolves.toBeUndefined();
    expect(await readdir(workDir)).toEqual(["2026-12-06-done"]);
  });
});
