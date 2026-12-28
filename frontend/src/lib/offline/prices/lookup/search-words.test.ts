import { describe, expect, it } from "vitest";

import { byName, NameIndex } from "@/lib/offline/prices/lookup/name-index";
import { searchWords } from "@/lib/offline/prices/lookup/search-words";

const LINES = [
  "1\t3850001\tSvježe mlijeko 2,8% m.m.\tDukat\t1\tl",
  "1\t3850002\tČokolada s mlijekom\tKraš\t100\tg",
  "1\t3850003\tMlijeko\tZ bregov\t1\tl",
  "1\t9000\t\t3850003",
  "1\t3850004\tSir desert",
  "1\t3850005\tColorant za jaja",
];

const index = new NameIndex(new TextEncoder().encode(LINES.join("\n")));

function found(query: string) {
  return index
    .search(searchWords(query), () => true)
    .sort(byName)
    .map(({ names, line }) => names.read(line)!.key);
}

describe("a search in a names file", () => {
  it("finds words and their other endings without accents, the plain product first", () => {
    expect(found("mlijeko")).toEqual(["3850003", "3850001", "3850002"]);
  });

  it("needs every word, from the name or the brand", () => {
    expect(found("cokolada kras")).toEqual(["3850002"]);
    expect(found("mlijeko dukat")).toEqual(["3850001"]);
    expect(found("mlijeko ledo")).toEqual([]);
  });

  it("does not read a longer word as another case of a short one", () => {
    expect(found("cola")).toEqual([]);
  });

  it("matches only the start of a word", () => {
    expect(found("sert")).toEqual([]);
    expect(found("des")).toEqual(["3850004"]);
  });
});
