import { describe, expect, it } from "vitest";

import { cleanName } from "./clean-name.js";

// Real chain names from dev, 2026-12-21.
const CASES: [string, string | null, string][] = [
  ["*AMARO RAMAZZOTTI 0,7L - 6/1-", null, "Amaro ramazzotti 0,7l"],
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
];

describe("cleanName", () => {
  it.each(CASES)("%s", (raw, brand, clean) => {
    expect(cleanName(raw, brand)).toBe(clean);
  });
});
