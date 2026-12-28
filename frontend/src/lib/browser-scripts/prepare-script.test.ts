import { describe, expect, it } from "vitest";

import {
  moveSourceMapDown,
  prepareScript,
} from "@/lib/browser-scripts/prepare-script";

const KEY = "_sentryBundlerPluginAppKey:pingai-frontend";

describe("prepareScript", () => {
  it("puts Chrome's hint first and one application tag before the code", () => {
    const { code, addedLines } = prepareScript("run();");
    const lines = code.split("\n");

    expect(lines[0]).toBe("//# allFunctionsCalledOnLoad");
    expect(lines[1]).toContain(KEY);
    expect(lines[2]).toBe("run();");
    expect(addedLines).toBe(2);
  });

  it("tags the file it runs in the way Sentry reads it", () => {
    const { code } = prepareScript("");
    const page: Record<string, unknown> = {};

    // The tag reads globalThis and Error from its page, so it gets a page of its own here.
    new Function("globalThis", code)(Object.assign(page, { Error }));

    const tags = Object.entries(page._sentryModuleMetadata as object);
    expect(tags).toEqual([[expect.stringContaining("Error"), { [KEY]: true }]]);
  });

  it("leaves a huge library without the hint, but still tags it", () => {
    const { code, addedLines } = prepareScript("x".repeat(300_001));

    expect(code).not.toContain("allFunctionsCalledOnLoad");
    expect(code).toContain(KEY);
    expect(addedLines).toBe(1);
  });

  it("changes a file only once", () => {
    const once = prepareScript("run();").code;

    expect(prepareScript(once)).toEqual({ code: once, addedLines: 0 });
  });
});

describe("moveSourceMapDown", () => {
  it("moves a plain map by empty lines", () => {
    const moved = JSON.parse(moveSourceMapDown('{"mappings":"AAAA"}', 2));

    expect(moved.mappings).toBe(";;AAAA");
  });

  it("moves every section of a split map", () => {
    const map = {
      sections: [
        { offset: { line: 0, column: 0 }, map: { mappings: "AAAA" } },
        { offset: { line: 4, column: 7 }, map: { mappings: "AAAA" } },
      ],
    };
    const moved = JSON.parse(moveSourceMapDown(JSON.stringify(map), 2));

    expect(moved.sections.map((s: { offset: object }) => s.offset)).toEqual([
      { line: 2, column: 0 },
      { line: 6, column: 7 },
    ]);
    expect(moved.sections[0].map.mappings).toBe("AAAA");
  });
});
