import { describe, expect, it } from "vitest";

import { sizeFromName, sizeFromQuantity, type ISize } from "./size.js";

const kg = (amount: number): ISize => ({ amount, unit: "kg" });
const l = (amount: number): ISize => ({ amount, unit: "l" });
const kom = (amount: number): ISize => ({ amount, unit: "kom" });

function m(amount: number): ISize {
  return { amount, unit: "m" };
}

// Real chain names from dev, 2026-12-21 and 2026-12-28.
const NAMES: [string, ISize | null][] = [
  ["Hulahopke V.2/1", null],
  ["Hulahopke V. 2/1", null],
  ["JUHA 60GX3 3PACK", kg(0.18)],
  ["SOK 500MLX4 PACK", l(2)],
  ["JUHA 65GX3 4PACK", null],
  ["ŠEĆER SMEĐI 250G 25/1", kg(0.25)],
  ["SLAMKE 25/1", kom(25)],
  ["RUKAVICE 5/1 L", kom(5)],
  ["MLIJEKO 2,8% 1L", l(1)],
  ["Nivea micelarna vod. Purifying 400ml", l(0.4)],
  ["KITEKAT GOVEDINA/POVRĆE 1,8kg", kg(1.8)],
  ["PELINKOVAC 0,7 l WISE GRUS", l(0.7)],
  ["LIKER PELINKOVAC ORANGE 0,10l BADEL", l(0.1)],
  ["COCA COLA 6X0,33L", l(1.98)],
  ["COCA COLA ZERO 6x150ml/4 LIM COCA COLA", l(0.9)],
  ["PIVO STELA 4 x 0,5L LIM.", l(2)],
  ["NAPOL.MANNER SNACK MINIS LJEŠNJAK/MLIJ.5X25 gr", kg(0.125)],
  ["ČOK.SELECTION 60% KAKAO 100g KRAŠ #20", kg(0.1)],
  ["ČOKOLADA EXC.NARANČA 100g/20 LINDT ORBICO", kg(0.1)],
  ["RAJČICA PASIRANA 500g BRIK 12/1 IL DELIC.", kg(0.5)],
  ["MLIJEKO 'Z BREGOV 2,8%mm 6X1L UHT NČ TE.EG. VINDIJA", l(6)],
  ["*SOK PIPI NARANČA 0.25L  -20/1-  BOCA", l(0.25)],
  ["GUMICE ZA KOSU 6KOM CRNE 546419 OFFERT.", kom(6)],
  ["Profissimo silik. kalup za led 1 kom. TT", kom(1)],
  ["FOLIJA ZA PEČENJE 30M", { amount: 30, unit: "m" }],
  ["SOK JUICY MAR.BRES.JAB.1L", l(1)],
  ["MLIJEKO TRAJNO 2,8% MM 1L DUKAT 6 PACK (1)", l(6)],
  ["MLIJEKO DUKAT BRIK 6-PACK SLIM 2,8% 1,0 (1)", null],
  ["MLIJEKO 2,8%mm 4*1L B.Č. TRAJNO UHT VINDIJA", l(4)],
  ["MLIJEKO TRAJNO 2,8 % S VITAMINOM D 6X1 L DUKAT", l(6)],
  ["MLIJEKO ZA KAVU 3.8%MM 1 l UHT VINDIJA(12) 720PAL", l(1)],
  ["RAJČICA PASIR.500G POD", kg(0.5)],
  ["SHEBA VREĆICA MINI IZBOR RIBE 6*50G", kg(0.3)],
  ["PAPIR ZA PEČENJE MASNI 38x8m", null],
  ["BOŽIÆ LAMP.500 WHITE LED 3M26", null],
  ["TOM TAILOR PURE M..EDT30ML+GEL100ML", null],
  ["BOJA ZA KOSU BLOND 7.0 60+60ml", null],
  ["MASLINE ZELENE BEZ KOŠTICE 545/250g", null],
  ["PAPIRNATE VREĆICE SMEĐE TISAK DJELO 12X20CM 1000/1", kom(1000)],
  ["POSTELJINA 140x200 / 60x80 cm KREP", null],
  ["PRIKLJUČNI AUDIO KABEL 3.5MM/USB-C NUVO", null],
  ["JAJA M 10/1", kom(10)],
  ["JAJA 10 KOMADA", kom(10)],
  ["PAPIR ZA PEČENJE MASNI 38 x 8m", null],
  ["DESERT 2x125g + 2x100g", null],
  ["VITAMIN D3+K2 30 KOM", kom(30)],
  ["TEQUILA HERRADURA RESPOSADO 0,7 (6)*", null],
  ["DESER 125 g VOĆ.MIX 250 g", null],
  ["ČAŠE COCKTAIL 4/1 MAISON FORLINE", kom(4)],
  ["GARN. ČAŠA KALEIDO 6/1 240 ml NTL", kom(6)],
  ["GIZEH FILTER OMOTNICE CARBON 200/1 FILIR", kom(200)],
  ["SIRUP BAZGA 1/1 - FRUCTAL", null],
  ["ŽENSKE GAĆE 2007/1", null],
  ["LEDENI ČAJ XIXO BRESK.0,25L 4/1", l(0.25)],
  ["KANTA 10 L BRODPLAST", null],
  ["BOCA 500ML AR 12910", null],
  ["FAKS KAPSULE 3X14KOM PROMO*", kom(42)],
  ["BIOIB Condrovet Force 80tbl", kom(80)],
  ["MAJONEZA 2.300g YESS", kg(2.3)],
  ["PIĆE MULTI 2,772mL", l(2.772)],
  ["KLJUČ TIP C2G", null],
  ["KULEN E300 G GUSTI PPK", kg(0.3)],
  ["Casamigos Tequila Blanco 40% 0,7 L", l(0.7)],
  ["CASA LYCIUM 200 ML 6/1", kom(6)],
  ["VLAŽNE MARAMICE 3x56/1", null],
  ["ČAŠA ZA PIVO SORGUN - 6/1", null],
  ["ECOVER all in 1 tab. za per.pos. 24 kom.", kom(24)],
  ["ECOVER all in  1 tab. 24 kom.", kom(24)],
  ["VLAŽNE MARAMICE 3 x 56/1", null],
  ["ČAŠA -  6/1", null],
  ["TABLETE 2*10TBL", kom(20)],
  ["ČAŠA MAX 6/1", kom(6)],
  ["PODLOŠKA DIN 125 M 8", null],
  ["ČARAPE ABS INTO T.WILD 12-24M ŽUTA P000306", null],
  ["OKVIR 2M BIJELI 30642.00 VIMAR LINEA", null],
  ["MARKER UNI POSCA PC-5M SIVA*BD", null],
  ["FČG FLORET 20DEN 2601 M BLACK VOBC68493", null],
  ["KABEL PRODUŽNI HK5-5M", m(5)],
  ["GO GREEN PAPIRNATA TRAKA 7 mm x 30 m FUKSIJA", m(30)],
  ["BILJEŽNICA A4/K 52L 80G STORM*INT", null],
  ["10/1 MPRO TOALET PAP 3SL,250L", kom(10)],
  ["MAJICA ŽENSKA ART.6010 L GREY MEL.SIELEI", null],
  ["HUL.FUR TAN 50DEN 2407 L/XL BLACK/VIOLET", null],
  ["PIVO STELLA ART.0,33 L BOCA", l(0.33)],
  ["VINO CHARDONNAY 075l PERAK VRH.SUHO", null],
  ["PEL KUPANJE PAMPERS 3 6-11kg 12/1", kom(12)],
  ["Sensodyne Pasta za zube Kids 2-6g. 50ml", l(0.05)],
  ["SUŠENI ATLAN.BAKALAR 600-800g VP", null],
  ["VAGA KUHINJSKA 5KG", null],
  ["RUČNIK STANDARD 50X100cm, 450g ZELENA", null],
  ["VANISH PRAŠAK ZA TEPIHE 650g", kg(0.65)],
  ["PLAYMOBIL 72190 GR.KARTE ROĐENJE*BD", null],
  ["ČEKIĆ ZA KAMEN-MACOLA 10000GR", kg(10)],
  ["ELUX PRO REŠ I VOD ZA HL GN2/1", null],
  ["Košara za rublje 36 l", null],
  ["KESTEN BLOK 250G LEDO", kg(0.25)],
  ["TUNA U BILJ.ULJU 1000 g PVC", kg(1)],
  ["NAPITAK ZOB BILJ.1 l OPLANT", l(1)],
  ["TUNA KOMADI U BILJ. ULJU PEDRO 170 g", kg(0.17)],
  ["LAMP 400L TREP BIJ 19.95M", null],
  ["OKVIR 2M CRNI KA4802KG", null],
  ["DUN Adventure M 5m 30kg plava", null],
  ["PRODUZNA PRIKLJUCNICA 3 M", m(3)],
  ["NEOPROFIL CD 4M", m(4)],
  ["KABEL USB 2.0 - 3 M", m(3)],
  ["PIVO HEINEKEN 0.0 - 0.33 L", l(0.33)],
  ["PACLAN PAP. ZA PEČ. 8 m", m(8)],
  ["PRODUŽNI KABEL 5S1.0-1.5 M", m(1.5)],
  ["BODY&FUTURE 100% COMPLETE FOOD 0,4 L", l(0.4)],
  ["DORINA LOVE NOTES 125g", kg(0.125)],
  ["Sanft&Sicher rec.toa. pap.3-sl.10x220 l.", null],
  ["AKVAREL BLOK 10 L. 200 g HRAPAV 36x48 cm *BD", null],
  ["BOČICA AVENT SLAMKA PLAVA 12M+ 200ml", null],
  ["COLOURLINE USB 3.0 1 m USB NA USB-C ZELENA", m(1)],
  ["DAVID BECKHAM CLASSIC SET EDT40ML+SG200M", null],
];

const QUANTITIES: [string | null, string | null, ISize | null][] = [
  [",25", "kg", kg(0.25)],
  ["0.08 kg", "ko", kg(0.08)],
  ["1.000 L", "L", l(1)],
  ["500 G", "KG", kg(0.5)],
  ["0,480 l", "KOMAD", l(0.48)],
  ["50", "ML", l(0.05)],
  ["20 kom", "KOMAD", kom(20)],
  ["1", "kom", kom(1)],
  ["0,45", "KOM", null],
  ["0.00", "", null],
  [null, "KOM", null],
];

describe("sizeFromName", () => {
  it.each(NAMES)("%s", (name, size) => {
    expect(sizeFromName(name)).toEqual(size);
  });
});

describe("sizeFromQuantity", () => {
  it.each(QUANTITIES)("%s %s", (quantity, unit, size) => {
    expect(sizeFromQuantity(quantity, unit)).toEqual(size);
  });
});

it("accepts a repeated pack total only when the amounts and units agree", () => {
  expect(sizeFromName("COCA COLA 6x330 ml (1.98 L)")).toEqual({
    amount: 1.98,
    unit: "l",
  });
  expect(sizeFromName("330 ml x 6 PACK (1.98 L)")).toEqual({
    amount: 1.98,
    unit: "l",
  });
  expect(sizeFromName("SOK 6x330 ml I 1,98 L")).toBeNull();
  expect(sizeFromName("SOK 6x330 ml ukupno: 1,98 L")).toEqual({
    amount: 1.98,
    unit: "l",
  });
  expect(sizeFromName("6x330 ml (2 L)")).toBeNull();
  expect(sizeFromName("6x330 ml (1.98 kg)")).toBeNull();
});
