import { execFile } from "node:child_process";
import { cp, mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const run = promisify(execFile);
const FIXTURES = fileURLToPath(new URL("./fixtures/", import.meta.url));

// Zips one fixture day, after an optional edit of a copy, the way upstream ships an archive.
export async function fixtureArchive(
  day: "day1" | "day2",
  edit?: (dir: string) => Promise<void>,
): Promise<string> {
  const work = await mkdtemp(join(tmpdir(), "worker-fixture-"));
  const dir = join(work, "archive");

  await cp(join(FIXTURES, day), dir, { recursive: true });
  await edit?.(dir);
  await run("zip", ["-q", "-r", join(work, "archive.zip"), "."], { cwd: dir });

  return join(work, "archive.zip");
}
