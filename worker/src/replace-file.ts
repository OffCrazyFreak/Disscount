import { randomUUID } from "node:crypto";
import { rename, writeFile } from "node:fs/promises";

/** Written beside and moved over in one step, so a run stopped halfway never leaves half a file. */
export async function replaceFile(path: string, content: string) {
  const draft = `${path}.${randomUUID()}.tmp`;

  await writeFile(draft, content);
  await rename(draft, path);
}
