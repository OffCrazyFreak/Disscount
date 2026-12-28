// @vitest-environment node
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { prepareBrowserScripts } from "@/lib/browser-scripts/prepare-browser-scripts";

let projectDir: string;
let chunks: string;

beforeEach(async () => {
  projectDir = await mkdtemp(path.join(tmpdir(), "browser-scripts-"));
  chunks = path.join(projectDir, ".next/static/chunks");
  await mkdir(chunks, { recursive: true });
  vi.spyOn(console, "log").mockImplementation(() => {});
});

afterEach(async () => {
  vi.restoreAllMocks();
  await rm(projectDir, { recursive: true });
});

function prepare() {
  return prepareBrowserScripts({ projectDir, distDir: ".next" });
}

function contentOf(name: string) {
  return readFile(path.join(chunks, name), "utf8");
}

describe("prepareBrowserScripts", () => {
  it("moves the map a script names, which has another name than the script", async () => {
    await writeFile(
      path.join(chunks, "script.js"),
      "run();\n\n//# debugId=1\n//# sourceMappingURL=other.js.map",
    );
    await writeFile(path.join(chunks, "other.js.map"), '{"mappings":"AAAA"}');

    await prepare();

    expect((await contentOf("script.js")).split("\n")[2]).toBe("run();");
    expect(JSON.parse(await contentOf("other.js.map")).mappings).toBe(";;AAAA");
  });

  it("stops the build when a script's map is missing", async () => {
    await writeFile(
      path.join(chunks, "script.js"),
      "run();\n//# sourceMappingURL=gone.js.map?dpl=1",
    );

    await expect(prepare()).rejects.toThrow("gone.js.map");
  });

  it("leaves the bundler's runtime as it is", async () => {
    await writeFile(path.join(chunks, "script.js"), "run();");
    await writeFile(path.join(chunks, "turbopack-1.js"), "start();");

    await prepare();

    expect(await contentOf("turbopack-1.js")).toBe("start();");
  });

  it("stops the build when the scripts are not where it looks", async () => {
    await expect(prepare()).rejects.toThrow("No browser scripts");
  });
});
