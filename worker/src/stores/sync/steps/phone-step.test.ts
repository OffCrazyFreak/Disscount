import { describe, expect, it } from "vitest";

import type { IStoreRow } from "../../pin-repository.js";
import type { ILocatorStore } from "../../store-location-types.js";
import { decidePhone, fillPhones } from "./phone-step.js";

function store(
  code: string,
  address: string,
  phone: string | null,
  city = "Krk",
): IStoreRow {
  return {
    chain: "trgovina-krk",
    code,
    address,
    city,
    zipcode: null,
    lat: null,
    lon: null,
    phone,
    pinSource: null,
    pinAddress: null,
    lastAttemptAt: null,
    geoapifyMissedAt: null,
  };
}

const RECORDS: ILocatorStore[] = [
  {
    address: "Vršanska 18",
    city: "Krk",
    lat: 45.03,
    lon: 14.57,
    phone: "+38551221011",
  },
  {
    address: "Lukobran 4",
    city: "Krk",
    lat: 45.02,
    lon: 14.57,
    phone: "+38551221099",
  },
];

describe("fillPhones", () => {
  it("gives a store without a phone its finder's number and leaves the others", async () => {
    const saved: string[] = [];
    const filled = await fillPhones(
      [
        store("101", "Vršanska 18", null),
        store("102", "Lukobran 4", "+38551000000"),
      ],
      new Map([["trgovina-krk", RECORDS]]),
      async (store, phone) => {
        saved.push(`${store.code} ${phone}`);
        return true;
      },
      AbortSignal.timeout(5_000),
    );

    expect(filled).toBe(1);
    expect(saved).toEqual(["101 +38551221011"]);
  });
});

// Dubašljanska 80, Malinska holds several premises, each with its own number (finder read 2026-12-19).
const COMPLEX: ILocatorStore[] = [
  {
    code: "113007",
    address: "Dubašljanska 80",
    city: "Malinska",
    lat: 45.123,
    lon: 14.5276,
    phone: "+38551750419",
  },
  {
    code: "111001",
    address: "Dubašljanska 80",
    city: "Malinska",
    lat: 45.1229,
    lon: 14.5283,
    phone: "+38551750416",
  },
  {
    address: "Dubašljanska 80",
    city: "Malinska",
    lat: 45.1228,
    lon: 14.528,
    phone: "+38551750418",
  },
];
const CODES = ["111001", "126425"];

describe("decidePhone", () => {
  it("takes the store's own code over the first premises at its address", () => {
    expect(
      decidePhone(
        store("111001", "Dubasljanska 80", "+38551750419", "Malinska"),
        COMPLEX,
        CODES,
      ),
    ).toEqual({ phone: "+38551750416" });
  });

  it("gives no number to a store sharing its address with other premises", () => {
    expect(
      decidePhone(
        store("126425", "Dubasljanska 80", null, "Malinska"),
        COMPLEX,
        CODES,
      ),
    ).toBeNull();
  });

  it("clears a number an earlier run took from another premises there", () => {
    expect(
      decidePhone(
        store("126425", "Dubasljanska 80", "+38551750419", "Malinska"),
        COMPLEX,
        CODES,
      ),
    ).toEqual({ phone: null });
  });

  it("keeps a number no premises at the address uses", () => {
    expect(
      decidePhone(
        store("126425", "Dubasljanska 80", "+38551000000", "Malinska"),
        COMPLEX,
        CODES,
      ),
    ).toBeNull();
  });

  it("never fills from a premises with another finder code, price list or not", () => {
    expect(
      decidePhone(
        store("126425", "Dubasljanska 80", null, "Malinska"),
        [COMPLEX[0]!],
        CODES,
      ),
    ).toBeNull();
  });

  it("counts a premises written with a longer town name as the same site", () => {
    expect(
      decidePhone(
        store("126425", "Dubasljanska 80", "+38551750419", "Malinska"),
        [
          { ...COMPLEX[2]!, phone: "+38551750418" },
          { ...COMPLEX[0]!, city: "Malinska Dubašnica" },
        ],
        CODES,
      ),
    ).toEqual({ phone: null });
  });

  it("leaves a store whose own record has its number already", () => {
    expect(
      decidePhone(
        store("111001", "Dubasljanska 80", "+38551750416", "Malinska"),
        COMPLEX,
        CODES,
      ),
    ).toBeNull();
  });

  it("does not replace a number by address alone", () => {
    expect(
      decidePhone(store("101", "Vršanska 18", "+38551000000"), RECORDS, [
        "101",
      ]),
    ).toBeNull();
  });

  it("ignores a premises without a number when counting numbers at the address", () => {
    const records = [...RECORDS, { ...RECORDS[0]!, phone: undefined }];

    expect(
      decidePhone(store("101", "Vršanska 18", null), records, ["101"]),
    ).toEqual({ phone: "+38551221011" });
  });
});

describe("decidePhone at a shared site", () => {
  const SITE = {
    address: "Milana Prpića 61",
    city: "Oroslavje",
    lat: 46,
    lon: 15.9,
  };

  it("clears a number another coded premises lists even when the first record has none", () => {
    expect(
      decidePhone(
        store("121312", "Milana Prpica 61", "+38549500467", "Oroslavje"),
        [
          { ...SITE, code: "123626" },
          { ...SITE, code: "123625", phone: "+38549500467" },
          { ...SITE, code: "123627", phone: "+38549500468" },
        ],
        ["121312"],
      ),
    ).toEqual({ phone: null });
  });

  it("keeps a number whose premises lost its repeated code", () => {
    expect(
      decidePhone(
        store("121181", "Milana Prpica 61", "+38549284713", "Oroslavje"),
        [
          { ...SITE, phone: "+38549284713" },
          { ...SITE, code: "123625", phone: "+38549500467" },
        ],
        ["121181"],
      ),
    ).toBeNull();
  });

  it("fills nothing when another price-list store's code names a premises there", () => {
    expect(
      decidePhone(
        store("121312", "Milana Prpica 61", null, "Oroslavje"),
        [
          { ...SITE, phone: "+38549284713" },
          { ...SITE, code: "121305", phone: "+38549284713" },
        ],
        ["121312", "121305"],
      ),
    ).toBeNull();
  });

  it("fills nothing where two records share an address without a house number", () => {
    const bb = { ...RECORDS[0]!, address: "Vršanska bb" };
    // The second shares its point with another address, so the matcher drops it and picks the first.
    const hidden = { ...bb, lat: 45.04, phone: "+38551221099" };

    expect(
      decidePhone(
        store("101", "Vršanska bb", null),
        [bb, hidden, { ...RECORDS[1]!, lat: 45.04, lon: bb.lon }],
        ["101"],
      ),
    ).toBeNull();
  });

  it("fills a lone record at an address without a house number", () => {
    expect(
      decidePhone(
        store("101", "Vršanska bb", null),
        [{ ...RECORDS[0]!, address: "Vršanska bb" }],
        ["101"],
      ),
    ).toEqual({ phone: "+38551221011" });
  });
});

describe("fillPhones with a guessed number", () => {
  it("clears it and counts the change", async () => {
    const saved: (string | null)[] = [];
    const changed = await fillPhones(
      [store("126425", "Dubasljanska 80", "+38551750419", "Malinska")],
      new Map([["trgovina-krk", COMPLEX]]),
      async (_store, phone) => {
        saved.push(phone);
        return true;
      },
      AbortSignal.timeout(5_000),
    );

    expect(changed).toBe(1);
    expect(saved).toEqual([null]);
  });
});
