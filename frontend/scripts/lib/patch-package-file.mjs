import { readFileSync, renameSync, writeFileSync } from "node:fs";

/** Changes one piece of an installed file and stops the build when an update no longer has it. */
export function patchPackageFile({ file, from, to, done, onMissing }) {
  const source = readFileSync(file, "utf8");

  if (source.includes(to)) {
    console.log(`${done} (already)`);
    return;
  }

  if (source.split(from).length !== 2) {
    console.error(`${file} changed. ${onMissing}`);
    process.exit(1);
  }

  // Swapped in whole, because pnpm hard links the file to a store that every checkout shares.
  const replacement = `${file}.new`;
  writeFileSync(
    replacement,
    source.replace(from, () => to),
  );
  renameSync(replacement, file);

  console.log(done);
}
