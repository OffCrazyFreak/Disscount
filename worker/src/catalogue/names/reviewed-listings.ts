// Match all three fields so a new recipe, store code or listing must be checked again.
const titles = new Map<string, string>([
  [
    "spar|3857500147301|KRUTI ŠAMPON BILJARICA NA.50 g",
    "Biljarica kruti šampon, 50 g",
  ],
  [
    "bipa|3850136735843|LOW WAIST Ž.HUL.ČARAPA 20DEN 2-3 T.DRAP",
    "Jadran ženske hulahopke Low Waist, 20 DEN, tamni drap, 2-3",
  ],
  [
    "konzum|8053193434093|KOFER FIAT 500 S ZELENI L",
    "Kofer Fiat 500, zeleni, L",
  ],
  ["mueller|4001074120188|DUPINI SET MIDI 12018", "Dupini, set Midi 12018"],
  [
    "mueller|4001074128900|SRCE CORD SET MIDI 12890",
    "Srce Cord, set Midi 12890",
  ],
  [
    "spar|8697365213064|ŽEN.ČARAPE SORT 5 pari",
    "Ženske čarape, razne vrste, 5 pari",
  ],

  [
    "jadranka_trgovina|3856020236410|JUHA GOVEĐA S TJESTENINOM 65gX3 3PACK PODRAVKA",
    "Podravka goveđa juha s tjesteninom, 3 × 65 g",
  ],
  [
    "kaufland|3856008878809|Vuse Go Blue Raspberry 700 20mg/ml",
    "Vuse Go 700 Blue Raspberry, 20 mg/ml",
  ],
  [
    "kaufland|5900020044877|Nesquik Pahuljice žitne Minis čok.300g",
    "Žitne loptice Nesquik Minis s okusom čokolade, 300 g",
  ],
  [
    "konzum|3850334419262|KOŠARA ZA RUBLJE S KOTAČIMA 19X39X60cm SORT",
    "Košara za rublje s kotačima, 19 × 39 × 60 cm",
  ],
  [
    "konzum|8007640885136|PLOČICA PROT DARK KOKOS 55 g ENERVIT",
    "Enervit proteinska pločica Dark kokos, 55 g",
  ],
  ["ktc|8690842498626|HLADNJAK BEKO B3RCNA364WH", "Hladnjak Beko B3RCNA364WH"],
  [
    "metro|8026924044205|0,75L LAURA ROMAG.PJ.VINO ROSE",
    "Pjenušavo rosé vino Laura Romagnelli, 0,75 l",
  ],
  [
    "mueller|4104420266827|ALNATURA BIO SOJA DRINK NEZASLAĐEN 1 L EKO",
    "Alnatura nezaslađeni ekološki napitak od soje, 1 l",
  ],
  [
    "mueller|4104420204225|ALNATURA NAPITAK OD KO- KOSA NEZASLAĐEN 1 L EKO",
    "Alnatura nezaslađeni ekološki napitak od kokosa, 1 l",
  ],
  [
    "mueller|4104420232129|ALNATURA ZOBENI NAPITAK NEZASLAĐEN 1 L EKOPRO",
    "Alnatura nezaslađeni ekološki zobeni napitak, 1 l",
  ],
  [
    "mueller|4036554705333|LAYENBERGER FIT+FEELGOOD SLIMSHAKE VAN-VRH 396 g",
    "Layenberger Fit+Feelgood SlimShake, vanilija i vrhnje, 396 g",
  ],
  [
    "mueller|4008039292584|GUMB NOGOMET CRNI *BD",
    "Crni gumb s motivom nogometa",
  ],
  [
    "ribola|7613035872448|FELIX SEN.4x100 g ME SO",
    "Felix Sensations, 4 × 100 g",
  ],
  [
    "spar|8719964050328|BLU BAR PEACH ICE 20 mg/ml",
    "Blu Bar Peach Ice, 20 mg/ml",
  ],
  [
    "stridon|3859892134273|VINO VRANAC IDEAL 11.5% 5/1 L (2)",
    "Vino Vranac Ideal, 11,5 %, 5 l",
  ],
  [
    "stridon|3850394147938|NALJEPNICE URADI SAM OFFERTISSIMA",
    "Naljepnice „Uradi sam”",
  ],
  ["studenac|studenac:029764|ŠUNKA ZA PIZZU 5300KG PIK", "Šunka za pizzu Pik"],
  [
    "studenac|studenac:105971|KRUH BESKV. 0,40 g S A SJEMENKAMA",
    "Kruh beskv. sa sjemenkama",
  ],
  ["studenac|studenac:144916|KRUH POLUBIJELI 0,700 g", "Kruh polubijeli"],
  [
    "trgovina-krk|3858889041952|AGROTEKSTIL 18 g 2,1x10 m",
    "Agrotekstil 2,1 x 10 m, 18 g",
  ],
  [
    "trgovina-krk|3858889041969|AGROTEKSTIL 18 g 3,2x10 m",
    "Agrotekstil 3,2 x 10 m, 18 g",
  ],
  [
    "zoocity|4011444406644|Dohse Hobby ukras za akvarij Pagoda Rock L, 2,0 - 3,5 kg",
    "Dohse Hobby ukras za akvarij Pagoda Rock L, 2,0 do 3,5 kg",
  ],
  [
    "branka|3858881774919|KAPUČINO ANAMARIJA RUM-KOKOS 200g VREĆICA",
    "Cappuccino Anamaria rum i kokos, vrećica, 200 g",
  ],
  [
    "dm|4066447308099|dmBio veg.sal.sa tjes.i slan.180g",
    "dmBio veganska salata s tjesteninom i slanutkom, 180 g",
  ],
  [
    "trgocentar|3859893477577|METLA SIRKOVA 5* ŠIVANA",
    "Sirkova metla, 5 puta šivana",
  ],
  [
    "trgocentar|4902505669712|ROLER GEL 0,7MM FRIXION BALL PLUS PIŠI BRIŠI",
    "Crveni gel roler Frixion Ball Plus piši-briši, 0,7 mm",
  ],
  [
    "trgocentar|4902505669699|ROLER GEL 0,7MM FRIXION BALL PLUS PIŠI BRIŠI",
    "Crni gel roler Frixion Ball Plus piši-briši, 0,7 mm",
  ],
  [
    "trgocentar|2000047895711|KUKURUZNI JASTUČIĆ SA SIROM 0,86G,KLARA",
    "Kukuruzni jastučić sa sirom, Klara",
  ],
  [
    "trgocentar|2000048006802|U-BAGET BIJELI 0,270G,KLARA",
    "Bijeli U-baget Klara",
  ],
  [
    "vrutak|3859891585359|*ROSE ROSSI 0,75L ZOI POLUSUHO 2025",
    "Rossi Rosé ZOI polusuho vino, 2025, 0,75 l",
  ],
  [
    "zabac|5000112554359|COCA COLA ZERO 0,33ml LIM",
    "Coca-Cola Zero limenka 330 ml",
  ],
  [
    "trgovina-krk|3858889041945|AGROTEKSTIL 18 g 1,6x10 m",
    "Agrotekstil 1,6 x 10 m, 18 g",
  ],
  ["bakmaz|bakmaz:4013911|KOZMETIČKA TORBICA", "Torbica za kozmetiku"],
  [
    "bakmaz|8594000235132|ŠEĆER TEREOS BIJ.KRISTAL 25/1",
    "Tereos bijeli kristal šećer, 25 kg",
  ],
]);

export function reviewedTitle(
  chain: string,
  barcode: string | null,
  name: string,
  unit?: string | null,
) {
  if (barcode === "8594000235132" && unit?.toLowerCase() !== "kg")
    return undefined;
  return titles.get(`${chain}|${barcode}|${name}`);
}

// These five Plodine listings repeat a tenfold error in the quantity and unit price.
const teaWeights = new Map<string, number>([
  ["3856025848021|CAJ ZELENI 30 G TEA ADORO", 0.03],
  ["3856025847765|CAJ BOROVNICA 40 G TEA ADORO", 0.04],
  ["3856025847789|CAJ DIVLJA TRESNJA 40 G TEA ADORO", 0.04],
  ["3856025847840|CAJ JAGODA I VANILIJA 40 G TEA ADORO", 0.04],
  ["3856025847925|CAJ BRUSNICA 40 G TEA ADORO", 0.04],
]);

export function reviewedTeaWeight(barcode: string | null, name: string | null) {
  return teaWeights.get(`${barcode}|${name}`);
}
