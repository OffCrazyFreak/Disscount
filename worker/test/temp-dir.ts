import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Tests leave their folders behind, so each run gets one parent folder that is removed as a whole.
export default async function useRunTempDir() {
  const dir = await mkdtemp(join(tmpdir(), "worker-tests-"));
  process.env.TMPDIR = dir;

  return () => rm(dir, { recursive: true, force: true });
}
