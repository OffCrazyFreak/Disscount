import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Tests leave their folders behind, so each run gets one parent folder that is removed as a whole.
export default async function useRunTempDir() {
  const dir = await mkdtemp(join(tmpdir(), "worker-tests-"));
  const previous = process.env.TMPDIR;
  process.env.TMPDIR = dir;

  return async () => {
    // Watch mode can run this setup again in the same process, so it must not start from the removed folder.
    if (previous === undefined) delete process.env.TMPDIR;
    else process.env.TMPDIR = previous;

    await rm(dir, { recursive: true, force: true });
  };
}
