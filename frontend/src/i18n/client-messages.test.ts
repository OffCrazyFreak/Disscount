import { globSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { clientMessages, SERVER_ONLY_NAMESPACES } from "@/i18n/client-messages";
import hrMessages from "@/i18n/messages/hr";

const SRC = join(import.meta.dirname, "..");

const SOURCES = globSync("**/*.{ts,tsx}", {
  cwd: SRC,
  exclude: (path) =>
    /\.test\.tsx?$/.test(path) || path.startsWith("i18n/messages"),
}).map((path) => join(SRC, path));

describe("clientMessages", () => {
  it("leaves out only the server-only namespaces", () => {
    const sent = Object.keys(clientMessages(hrMessages));

    for (const namespace of SERVER_ONLY_NAMESPACES) {
      expect(sent).not.toContain(namespace);
    }
    expect(sent.length).toBe(
      Object.keys(hrMessages).length - SERVER_ONLY_NAMESPACES.length,
    );
  });

  // A client hook on a namespace the browser never gets would render raw keys.
  it.each(SERVER_ONLY_NAMESPACES)("no hook reads %s", (namespace) => {
    const hook = new RegExp(`useTranslations\\(\\s*["'\`]${namespace}\\b`);
    const readers = SOURCES.filter((path) =>
      hook.test(readFileSync(path, "utf8")),
    );

    expect(readers).toEqual([]);
  });
});
