import { describe, expect, it } from "vitest";

import type { DirectoryStoreDto } from "@/lib/api/schemas";
import { squaresAround } from "@/lib/offline/prices/files/squares";
import { wantedSquares } from "@/lib/offline/prices/files/wanted-squares";

function store(
  code: string,
  city: string,
  lat: number,
  lon: number,
): DirectoryStoreDto {
  return {
    chain: "konzum",
    code,
    type: null,
    address: null,
    city,
    zipcode: null,
    phone: null,
    lat,
    lon,
    locationSource: null,
  };
}

const stores = [
  store("1", "Osijek", 45.555, 18.6955),
  store("2", "Split", 43.5081, 16.4402),
];

describe("the squares a phone keeps", () => {
  it("are those a circle touches, its own first", () => {
    // 5 km around the centre of Zagreb, measured on 2026-12-24 as 4 squares.
    expect(squaresAround({ lat: 45.8131, lon: 15.9772 }, 5)).toHaveLength(4);
    expect(squaresAround({ lat: 45.8131, lon: 15.9772 }, 5)[0]).toBe("458_114");
    expect(squaresAround({ lat: 45.8131, lon: 15.9772 }, 0)).toEqual([
      "458_114",
    ]);
  });

  it("start where the person is, then the towns, then favourite stores", () => {
    const wanted = wantedSquares({
      stores,
      towns: ["Osijek", "Nowhere"],
      favorites: ["konzum:2"],
      position: { lat: 45.8131, lon: 15.9772 },
      radiusKm: 0,
    });

    expect(wanted).toEqual(["458_114", "455_133", "435_117"]);
  });

  it("are none for someone who chose no place", () => {
    expect(
      wantedSquares({
        stores,
        towns: [],
        favorites: [],
        position: null,
        radiusKm: 5,
      }),
    ).toEqual([]);
  });
});
