import { reviewedTitle } from "./reviewed-listings.js";
import { describe, expect, it } from "vitest";

import { cleanName } from "./clean-name.js";

// Real chain names from dev, 2026-12-21.
const CASES: [string, string | null, string][] = [
  ["*AMARO RAMAZZOTTI 0,7L - 6/1-", null, "Amaro ramazzotti 0,7l"],
  ["N-*PJENUŠAC CHAMPAGNE 0,75L", null, "Pjenušac champagne 0,75l"],
  ["+HIPP BIO KAŠICA JABUKA 190G", null, "Hipp bio kašica jabuka 190g"],
  [
    "N-CILLIT BANG!  750ML ZAUKLANJANJE PLIJESNI",
    "BENCKISER",
    "Cillit bang! 750ml zauklanjanje plijesni",
  ],
  [
    "*SOK PIPI NARANČA 0.25L  -20/1-  BOCA",
    "JAMNICA",
    "Sok pipi naranča 0.25l boca",
  ],
  [
    "BOMBONJERA GRIOTTE 358G KRAŠ (6)",
    "GRIOTTE",
    "Bombonjera Griotte 358g kraš",
  ],
  [
    "TEQUILA HERRADURA RESPOSADO 0,7 (6)*",
    "TEQUILA",
    "Tequila herradura resposado 0,7",
  ],
  [
    "ČOK.SELECTION 60% KAKAO 100g KRAŠ #20",
    "KRAŠ DD",
    "Čok.selection 60% kakao 100g Kraš",
  ],
  [
    "+%HIPP BIO ŽK 100% KUKURUZNA KAŠICA 200G",
    null,
    "Hipp bio žk 100% kukuruzna kašica 200g",
  ],
  [
    "MLIJEKO 'Z BREGOV 2,8%mm 6X1L UHT NČ TE.EG. VINDIJA",
    "VINDIJA",
    "Mlijeko 'z bregov 2,8%mm 6x1l UHT nč te.eg. Vindija",
  ],
  [
    "TOM TAILOR PURE M..EDT30ML+GEL100ML",
    "TOM TAILOR",
    "Tom Tailor pure M..EDT30ML+GEL100ML",
  ],
  [
    "USKRŠNJE KOŠARE S S ZEČJIM UŠIMA 20 cm *BD",
    "USKRŠNJE",
    "Uskršnje košare s s zečjim ušima 20 cm",
  ],
  ["JAJA M 10/1", null, "Jaja M 10/1"],
  ["KLIJEŠTA ZA LED 15CM", null, "Kliješta za led 15cm"],
  ["GEL ZA TUŠ T-400 SK6", null, "Gel za tuš T-400 SK6"],
  [
    "D&D Krev za pse Bob 58x48x19_D",
    "D&D Home",
    "D&D Krev za pse Bob 58x48x19",
  ],
  [
    "Nivea micelarna vod. Purifying 400ml",
    "NIVEA",
    "Nivea micelarna vod. Purifying 400ml",
  ],
  ["*", null, "*"],
  ["LEGO CITY 60400", "LEGO", "Lego city 60400"],
  ["OMEGA-3/6/9 60 KAPSULA", null, "OMEGA-3/6/9 60 kapsula"],
  [
    "MLIJEKO ZBREGOV 2.8% MM SA ČEPOM 1L (12), VINDIJA",
    "Z BREGOV",
    "Mlijeko zbregov 2.8% mm sa čepom 1l, vindija",
  ],
  [
    "MLIJEKO DUKAT 1.00L 0%MM LAGANO JUTRO TRAJNO -12/1  11219",
    "DUKAT",
    "Mlijeko Dukat 1.00l 0%mm lagano jutro trajno 11219",
  ],
  [
    "MLIJEKO ALPSKO 3,5% 1 L LJUBLJANSKE MLEKARNE(780/PAL)",
    "DUKAT",
    "Mlijeko alpsko 3,5% 1 l ljubljanske mlekarne",
  ],
  [
    "MLIJEKO DUKAT 1.00L LAGANO JUTRO  3,8%MM -24/1-TRAJNO EDGE 10214",
    "DUKAT",
    "Mlijeko Dukat 1.00l lagano jutro 3,8%mm trajno edge 10214",
  ],
  [
    "MLIJEKO TRAJNO 2.8% MM 1 L DUKAT BOCA ( 6 )",
    "DUKAT",
    "Mlijeko trajno 2.8% mm 1 l Dukat boca",
  ],
  [
    "MLIJEKO ZA KAVU 3.8%MM 1 l UHT VINDIJA(12) 720PAL",
    null,
    "Mlijeko za kavu 3.8%mm 1 l UHT vindija",
  ],
  ["MLIJEKO 2,8% 1/1 TRAJNO LOT:10082026", null, "Mlijeko 2,8% 1/1 trajno"],
];

describe("cleanName", () => {
  it.each(CASES)("%s", (raw, brand, clean) => {
    expect(cleanName(raw, brand)).toBe(clean);
  });
});

it("keeps a reviewed title only for the same store, barcode and listing", () => {
  const raw = "dmBio veg.sal.sa tjes.i slan.180g";
  expect(reviewedTitle("dm", "4066447308099", raw)).toContain("slanutkom");
  expect(reviewedTitle("dm", "4066447308099", raw + " novo")).toBeUndefined();
  expect(reviewedTitle("dm", "4066447308098", raw)).toBeUndefined();
  expect(reviewedTitle("other", "4066447308099", raw)).toBeUndefined();
});

it("requires a weight unit for the reviewed sugar title", () => {
  const raw = "ŠEĆER TEREOS BIJ.KRISTAL 25/1";
  expect(reviewedTitle("bakmaz", "8594000235132", raw, "kg")).toContain(
    "25 kg",
  );
  expect(reviewedTitle("bakmaz", "8594000235132", raw, "kom")).toBeUndefined();
  expect(reviewedTitle("bakmaz", "8594000235132", raw, null)).toBeUndefined();
});

it.each([
  [
    "spar",
    "3857500147301",
    "KRUTI ŠAMPON BILJARICA NA.50 g",
    "Biljarica kruti šampon, 50 g",
  ],
  [
    "bipa",
    "3850136735843",
    "LOW WAIST Ž.HUL.ČARAPA 20DEN 2-3 T.DRAP",
    "Jadran ženske hulahopke Low Waist, 20 DEN, tamni drap, 2-3",
  ],
  [
    "konzum",
    "8053193434093",
    "KOFER FIAT 500 S ZELENI L",
    "Kofer Fiat 500, zeleni, L",
  ],
  [
    "mueller",
    "4001074120188",
    "DUPINI SET MIDI 12018",
    "Dupini, set Midi 12018",
  ],
  [
    "mueller",
    "4001074128900",
    "SRCE CORD SET MIDI 12890",
    "Srce Cord, set Midi 12890",
  ],
  [
    "spar",
    "8697365213064",
    "ŽEN.ČARAPE SORT 5 pari",
    "Ženske čarape, razne vrste, 5 pari",
  ],
])("keeps the reviewed details of %s %s", (chain, barcode, raw, title) => {
  expect(reviewedTitle(chain, barcode, raw)).toBe(title);
});
