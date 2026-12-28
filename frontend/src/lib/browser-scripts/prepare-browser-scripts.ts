import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import {
  moveSourceMapDown,
  prepareScript,
  sourceMapNameOf,
} from "./prepare-script";

interface IFinishedCompile {
  projectDir: string;
  distDir: string;
}

// The bundler's own runtime is no code of ours, so its errors stay filtered like a stranger's.
const RUNTIME = /^turbopack-/;

async function prepareFile(file: string) {
  const original = await readFile(file, "utf8");
  const { code, addedLines } = prepareScript(original);
  if (!addedLines) return;

  await writeFile(file, code);

  const mapName = sourceMapNameOf(original);
  if (!mapName) return;

  // A missing map stops the build here, because reports from a moved script would point at the wrong lines.
  const map = path.join(path.dirname(file), mapName);
  await writeFile(
    map,
    moveSourceMapDown(await readFile(map, "utf8"), addedLines),
  );
}

/** Runs inside `next build`, before Sentry uploads the source maps. */
export async function prepareBrowserScripts({
  projectDir,
  distDir,
}: IFinishedCompile) {
  const folder = path.resolve(projectDir, distDir, "static/chunks");
  const names = await readdir(folder, { recursive: true });
  const scripts = names.filter(
    (name) => name.endsWith(".js") && !RUNTIME.test(path.basename(name)),
  );

  if (!scripts.length) throw new Error(`No browser scripts in ${folder}`);

  await Promise.all(
    scripts.map((name) => prepareFile(path.join(folder, name))),
  );

  console.log(`Prepared ${scripts.length} browser scripts`);
}
