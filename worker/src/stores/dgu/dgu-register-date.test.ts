import { describe, expect, it } from "vitest";

import { latestMemberDate } from "./dgu-zip-stream.js";

// `unzip -Z -T` output shaped like the register's on 2026-12-13, members exported at 05:30 and 06:25.
const LISTING = `Archive:  addresses.zip
Zip file size: 90151443 bytes, number of entries: 4
-rw-r--r--  2.0 unx  1048576 b- defN 20261213.053000 PostalDescriptor.gml
-rw-r--r--  2.0 unx  1048576 b- defN 20261212.235900 ThoroughfareName.gml
-rw-r--r--  2.0 unx  1048576 b- defN 20261213.062500 Address.gml
4 files, 4194304 bytes uncompressed, 90150000 bytes compressed:  97.9%
`;

describe("latestMemberDate", () => {
  it("takes the newest member's day as the register's date", () => {
    expect(latestMemberDate(LISTING)).toBe("2026-12-13");
  });

  it("finds nothing in a listing without members", () => {
    expect(latestMemberDate("Archive:  empty.zip\n")).toBeNull();
  });
});
