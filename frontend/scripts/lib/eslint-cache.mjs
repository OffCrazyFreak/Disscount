import { createHash, randomUUID } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import config from "../../eslint.config.mjs";

// ESLint hashes rule settings, but local rule code and Next.js link targets can change independently.
const inputs = createHash("sha256");
for (const file of ["eslint.config.mjs", "pnpm-lock.yaml", "tsconfig.json"]) {
  inputs.update(readFileSync(file));
}

// A branch switch can change the requested dependencies before pnpm updates the installed ones.
const installedLock = "node_modules/.pnpm/lock.yaml";
inputs.update(
  existsSync(installedLock) ? readFileSync(installedLock) : randomUUID(),
);

function addRouteInputs(directory) {
  const entries = readdirSync(directory, { withFileTypes: true });
  for (const entry of entries) {
    const path = `${directory}/${entry.name}`;
    inputs.update(
      JSON.stringify([path, entry.isDirectory(), entry.isSymbolicLink()]),
    );
    if (entry.isDirectory()) addRouteInputs(path);
  }
}

for (const root of ["app", "src/app", "pages", "src/pages"]) {
  if (existsSync(root)) {
    addRouteInputs(root);
  }
}

export default [
  ...config,
  { settings: { localLintInputs: inputs.digest("hex") } },
];
