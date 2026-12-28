// @vitest-environment node
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { brotliDecompressSync } from "node:zlib";
import { getPathMatch } from "next/dist/shared/lib/router/utils/path-match";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { compressStaticFiles } from "@/lib/compressed-files/compress-static-files";
import {
  COPY_HEADERS,
  COPY_REWRITE,
} from "@/lib/compressed-files/compressed-file-rules";

let projectDir: string;
let staticFolder: string;

beforeEach(async () => {
  projectDir = await mkdtemp(path.join(tmpdir(), "compressed-files-"));
  staticFolder = path.join(projectDir, ".next/static");
  await mkdir(path.join(staticFolder, "chunks/deeper"), { recursive: true });
  await mkdir(path.join(staticFolder, "media"));
  vi.spyOn(console, "log").mockImplementation(() => {});
});

afterEach(async () => {
  vi.restoreAllMocks();
  await rm(projectDir, { recursive: true });
});

function copiedPath(address: string) {
  // Next's own matcher, so the test reads the source the way the router does.
  const match = getPathMatch(COPY_REWRITE.source, {
    strict: true,
    removeUnnamedParams: true,
  })(address);
  if (!match) return null;

  return COPY_REWRITE.destination
    .replace(":folder", String(match.folder))
    .replace(":file", String(match.file))
    .replace("/_next/static/", "");
}

describe("compressed files", () => {
  it.each([
    "chunks/0a~b_c-1.js",
    "chunks/styles.css",
    "media/maplibre-gl-worker.3nv1b97jcy06q.mjs",
  ])("has a copy where the rewrite of %s points", async (name) => {
    await writeFile(path.join(staticFolder, name), "run();".repeat(50));

    await compressStaticFiles({ projectDir, distDir: ".next" });

    const copy = copiedPath(`/_next/static/${name}`);
    const saved = await readFile(path.join(staticFolder, copy ?? "none"));
    expect(brotliDecompressSync(saved).toString()).toBe("run();".repeat(50));
  });

  it.each([
    "/_next/static/media/font.woff2",
    "/_next/static/chunks/script.js.map",
    "/_next/static/chunks/deeper/script.js",
    "/_next/static/build-id/_buildManifest.js",
    "/_next/static/br/chunks/script.js",
  ])("leaves %s alone, which has no copy", (address) => {
    expect(copiedPath(address)).toBeNull();
  });

  it("marks exactly the requests it rewrites as compressed", () => {
    expect(COPY_HEADERS.source).toBe(COPY_REWRITE.source);
    expect(COPY_HEADERS.has).toBe(COPY_REWRITE.has);
  });

  it.each([
    ["gzip, br", true],
    ["gzip, deflate, br, zstd", true],
    ["gzip, deflate", false],
    ["identity", false],
  ])("answers a browser that accepts %s with a copy: %s", (accepts, copied) => {
    const wanted = new RegExp(`^${COPY_REWRITE.has[0].value}$`);

    expect(wanted.test(accepts)).toBe(copied);
  });
});
