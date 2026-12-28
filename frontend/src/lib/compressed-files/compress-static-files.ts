import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { brotliCompress, constants } from "node:zlib";

import {
  COPIED_FILE,
  COPIED_FOLDERS,
  COPIES_FOLDER,
} from "./compressed-file-rules";

interface IFinishedCompile {
  projectDir: string;
  distDir: string;
}

const compress = promisify(brotliCompress);

async function compressFile(from: string, to: string) {
  const original = await readFile(from);

  const copy = await compress(original, {
    params: {
      [constants.BROTLI_PARAM_MODE]: constants.BROTLI_MODE_TEXT,
      [constants.BROTLI_PARAM_QUALITY]: constants.BROTLI_MAX_QUALITY,
      [constants.BROTLI_PARAM_SIZE_HINT]: original.length,
    },
  });

  await writeFile(to, copy);
}

/** Runs inside `next build`, after the last step that changes a script. */
export async function compressStaticFiles({
  projectDir,
  distDir,
}: IFinishedCompile) {
  const staticFolder = path.resolve(projectDir, distDir, "static");
  let count = 0;

  for (const folder of COPIED_FOLDERS) {
    const from = path.join(staticFolder, folder);
    const to = path.join(staticFolder, COPIES_FOLDER, folder);
    const files = (await readdir(from)).filter((name) =>
      COPIED_FILE.test(name),
    );

    await mkdir(to, { recursive: true });
    // One at a time: the strongest level holds so much memory that all at once got a build killed.
    for (const name of files) {
      await compressFile(path.join(from, name), path.join(to, name));
    }

    count += files.length;
  }

  console.log(`Compressed ${count} scripts and styles`);
}
