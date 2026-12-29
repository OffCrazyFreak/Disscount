import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { scanZipMembers } from "./dgu-zip-stream.js";

const ZIP = fileURLToPath(
  new URL("../../../test/fixtures/dgu-members.zip", import.meta.url),
);

describe("scanZipMembers", () => {
  it("reads the members in the order given, whatever the zip's own order", async () => {
    const seen: string[] = [];

    await scanZipMembers(
      ZIP,
      [
        ["ThoroughfareName.gml", (member) => seen.push(member)],
        ["Address.gml", (member) => seen.push(member)],
      ],
      new AbortController().signal,
    );

    expect(seen).toEqual([
      "<wfs:member>street č</wfs:member>",
      "<wfs:member>address</wfs:member>",
    ]);
  });

  it("stops on a handler that fails partway", async () => {
    await expect(
      scanZipMembers(
        ZIP,
        [
          [
            "Address.gml",
            () => {
              throw new Error("bad member");
            },
          ],
        ],
        new AbortController().signal,
      ),
    ).rejects.toThrow("bad member");
  });

  it("fails on a member the zip lacks", async () => {
    await expect(
      scanZipMembers(
        ZIP,
        [["Missing.gml", () => {}]],
        new AbortController().signal,
      ),
    ).rejects.toThrow("unzip Missing.gml exited");
  });
});
