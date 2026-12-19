import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import type { IHoursRecord } from "../hours-source-types.js";
import {
  applyEurospinSundays,
  parseEurospinSundays,
} from "./eurospin-sundays.js";

// Saved from https://www.eurospin.com/hr-hr/radne-nedjelje/ on 2026-12-13, trimmed to the heading and the list.
const PAGE = readFileSync(
  new URL("../../../../test/fixtures/eurospin-sundays.html", import.meta.url),
  "utf8",
);

// Eurospin's store list on 2026-12-13: code, city and street as its store finder writes them.
const STORES: [string, string, string][] = [
  ["310042", "Duga Resa", "Ulica bana Josipa Jelačića 29"],
  ["310037", "Karlovac", "Ljudevita Šestica 7"],
  ["310038", "Rijeka", "Kukuljanovo 350"],
  ["310016", "Viškovo", "Ulica Furicevo 20"],
  ["310034", "Jastrebarsko", "Ulica Veceslava Holjevca 15"],
  ["310030", "Matulji", "Cesta Dalmatinskih brigada 7a"],
  ["310026", "Labin", "Štrmac 303"],
  ["310005", "Samobor", "Ulica hrvatskih branitelja 2"],
  ["310031", "Zagreb", "Ljubljanska avenija 2D"],
  ["310022", "Zagreb", "Samoborska cesta 131"],
  ["310019", "Zaprešic", "Ulica Ante Starcevica 20"],
  ["310006", "Velika Gorica", "Ulica Juraja Dobrile 1C"],
  ["310012", "Sisak", "Zagrebacka ul. 49G"],
  ["310027", "Pazin", "Ulica Istarskih narodnjaka 17, Stop Shop"],
  ["310002", "Zagreb", "I. Štefanovecki zavoj 12"],
  ["310018", "Zagreb Dubec", "Zagrebacka cesta 162A"],
  ["310021", "Zadar", "Ulica Matije Gupca 59"],
  ["310013", "Pula", "Ulica Rimske centurijacije 100"],
  ["310039", "Pula", "Tršćanska ulica 42"],
  ["310010", "Porec", "Ulica Mate Vlašica 51A"],
  ["310049", "Zlatar", "Zagrebačka cesta 70 C"],
  ["310009", "Vrbovec", "Celine 2"],
  ["310023", "Biograd", "Žutska ulica broj 1"],
  ["310040", "Ivanec", "Ivanečko Naselje 2/28"],
  ["310007", "Križevci", "Ulica kralja Tomislava 47A"],
  ["310011", "Bjelovar", "Ulica Vlahe Paljetka 7"],
  ["310025", "Varaždin", "Ulica Gustava Krkleca 1"],
  ["310046", "Šibenik", "Južna magistrala 3"],
  ["310033", "Ludbreg", "Koprivnicka ulica 34A"],
  ["310008", "Cakovec", "Obrtnicka ulica 2"],
  ["310041", "Nova Gradiška", "Ulica Kralja Petra Svačića 3"],
  ["310024", "Koprivnica", "Ulica Mihovila P. Miškine 5"],
  ["310036", "Virovitica", "Ulica Ote Horvata 1, 33000 Virovitica"],
  ["310004", "Požega", "Zagrebacka 52"],
  ["310015", "Split", "Solinska ulica 84"],
  ["310028", "Ðakovo", "Stop shop"],
  ["310045", "Osijek", "Ulica Josipa Jurja Strossmayera 343A"],
  ["310052", "Beli Manastir", "Vladimira Nazora 2"],
  ["310017", "Osijek", "Ulica 3. gardijske brigade „Kune“ 30"],
  ["310035", "Vinkovci", "Zvonarska ulica 63"],
  ["310043", "Metković", "Ulica sv. Franje Asiškog 83A"],
  ["310048", "Vukovar", "Bana Josipa Jelačića 73a"],
];

const records: IHoursRecord[] = STORES.map(([code, city, address]) => ({
  code,
  city,
  address,
  hours: { weekly: Array(7).fill(null), dated: [] },
}));

function sundayOf(record: IHoursRecord | undefined) {
  return record?.hours.dated.find((day) => day.date === "2026-12-13")?.ranges;
}

describe("parseEurospinSundays", () => {
  it("reads the coming Sunday and its 17 open stores", () => {
    const sunday = parseEurospinSundays(PAGE, "2026-12-11");

    expect(sunday?.date).toBe("2026-12-13");
    expect(sunday?.open).toHaveLength(17);
    expect(sunday?.unread).toBe(0);
    expect(sunday?.open[0]).toEqual({
      town: "Požega",
      street: "Zagrebačka ul. 52",
      ranges: [{ opens: "09:00", closes: "19:00" }],
    });
  });

  it("ignores a page still showing a Sunday that has passed", () => {
    expect(parseEurospinSundays(PAGE, "2026-12-15")).toBeNull();
  });
});

describe("applyEurospinSundays", () => {
  const result = applyEurospinSundays(
    records,
    parseEurospinSundays(PAGE, "2026-12-11")!,
  );
  const byCode = (code: string) =>
    result.find((record) => record.code === code);

  it("gives every listed store we have its Sunday hours", () => {
    const open = result.filter((record) => sundayOf(record)?.length);

    // 17 listed; Dugo Selo has no Eurospin in the store finder.
    expect(open).toHaveLength(16);
    expect(sundayOf(byCode("310042"))).toEqual([
      { opens: "07:00", closes: "21:00" },
    ]);
    expect(sundayOf(byCode("310028"))).toEqual([
      { opens: "08:00", closes: "14:00" },
    ]);
    expect(sundayOf(byCode("310018"))).toHaveLength(1);
  });

  it("closes the rest that Sunday once every listed store was found", () => {
    expect(sundayOf(byCode("310015"))).toEqual([]);
    expect(byCode("310015")?.hours.datesComplete).toBe(true);
  });

  it("closes nobody when a listed store's hours cannot be read", () => {
    const garbled = PAGE.replace(
      "Radno vrijeme: 09:00 – 19:00",
      "Radno vrijeme: po dogovoru",
    );
    const sunday = parseEurospinSundays(garbled, "2026-12-11")!;
    const partial = applyEurospinSundays(records, sunday);

    expect(sunday.unread).toBe(1);
    expect(
      partial.every((record) => record.hours.datesComplete === false),
    ).toBe(true);
    expect(
      sundayOf(partial.find((record) => record.code === "310015")),
    ).toBeUndefined();
  });

  it("closes nobody when a listed store cannot be found", () => {
    const withoutPula = records.filter((record) => record.code !== "310039");
    const partial = applyEurospinSundays(
      withoutPula,
      parseEurospinSundays(PAGE, "2026-12-11")!,
    );

    expect(
      sundayOf(partial.find((record) => record.code === "310015")),
    ).toBeUndefined();
  });
});
