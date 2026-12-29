// What a reader must know about each chain's data, sent with the products that chain sells.
export const CHAIN_NOTES: Record<string, string> = {
  mueller:
    "Mixed German and Croatian. `*BD *INT *SO *WH *HR` and codes like 1248-20781 are junk. ¦ = Š, ´ = Ž. F.ČAR. = fine čarape, ČG = čarape s gaćicama. Quantity (100 ml) is the real size. The brand column is sometimes just the first word of the name.",
  plodine:
    "Never writes diacritics: BOZ. = božićni, Z. = ženske or za, DJ. = dječji, M. = muški, UKR. = ukrasna, COKOLADA = čokolada. Brand column may hold order codes or a category (KINA - UVOZ, PODRAVKA PASTETE). Quantity is the size when it has KG or L.",
  trgocentar:
    "Hardware shop. (12) at the end is the case count. N/1 after feed, paint or fluids means N kg or N l. Quantity 75.000 ML means 75 ml.",
  konzum:
    "Words clipped without dots: ČOK, ŠAMP, PIL = pileći, JUN = juneći, SV = svinjski, OM = omekšivač, DET = deterdžent, HH = hulahopke, ZP = zubna pasta, ST = stakleni, BK = bez kosti, BG = bez glutena. Quantity is rounded to two decimals, so trust the name. Unit kg with 1.00 kg means sold by weight.",
  studenac:
    "Brand column is often the importer. SNIŽENO, AKCIJA and prices in the name are junk.",
  "trgovina-krk":
    "Brand column is mostly the supplier company. Ý = ø. KB = brand K.B. Unit jed = pieces.",
  spar: "Names are cut at 30 characters and joined with dots: ČET.ZA ZUB. = četkica za zube, DEO = dezodorans, VL.MAR. = vlažne maramice. Quantity with unit kg or l is the real size, kom 1,0000 means one piece.",
  ktc: "Names cut at 40. Brand column is mostly the supplier. ** and PROMO are junk. ESS. = essence. Quantity 0.00 means nothing.",
  kaufland:
    "Brand prefixes: KLC. = K-Classic, KBio. = K-Bio, PA. = Parkside, PAP. = Parkside Performance, LV. = Livarno, LU. = Lupilu, CV. = Crivit, ESM. = Esmara, OY. = Oyanda, SC. = SilverCrest, FM. = Fackelmann, B_ = junk. Names cut at 40. Quantity is kg or l for food and care (sometimes gross), and only the item's weight for goods.",
  lorenco:
    "Names cut at 35, no brand and no quantity. V.KV. = vrhunsko or kvalitetno vino, ZP = zubna pasta.",
  tommy:
    "ART. = article number. Quantity 0,200 is kg or l for food, 20,000 is a piece count, 1,000 is one piece. Brand column is the maker, for textile the supplier.",
  dm: "Brand first, names cut at 40, odd double spaces come from a two-line field. Brand column is reliable. tek. = tekući, sjaj. = sjajilo. trend !t up may be tIU, MNY = Maybelline, MF = Max Factor.",
  jadranka_trgovina:
    "The quantity column is usually 1 divided by the size (10 for 100 g, 5,26 for 190 g). Ignore it.",
  stridon:
    "(16) is the case count. OFFERT. = Offertissima. SUCC and EUROCOM at the end are suppliers. DJ.M. = dječje muške, DJ.Ž. = dječje ženske.",
  ribola:
    "A stray space is inserted at character 20: PODRAVK A = Podravka. PL. and TS = Twistshake. Quantity 1.0 KOM is one piece.",
  robin: "No brand and no quantity. Sizes are glued to words. † = ć, ź = č.",
  boskovic: "No quantity, brand rarely filled and then the supplier.",
  bipa: "Brand first, names cut at 40. Leading % & + ! and trailing _ are junk. LBB = Look by Bipa, BS = B Styled, MNY = Maybelline, HH = hulahopke, EDP = parfemska voda, EDT = toaletna voda. Quantity with ML or GR is the real size, ST 1 is one piece.",
  metro:
    "The size or count comes first (200G, 16/1). MC = Metro Chef, MPRO = Metro Professional, BK = bez kosti. Quantity is the case total or shipping weight: never use it as the size.",
  branka: "A leading - or * is junk. Quantity with L or KG is the size.",
  djelo_vodice: "SNIŽENO is junk. Quantity in kg or l is the size.",
  djelo:
    "SNIŽENO is junk. Quantity in kg or l is the size even when the unit says kom.",
  vrutak:
    "Leading N- or *, `-6/1-`, pallet counts and trailing article numbers are junk. Quantity is reliable. Brand is the maker or importer.",
  lidl: "SK9 at the end, BO at the start and XXL are junk. The unit column text (500g, 6x100ml, 2kom) is the pack size; quantity is only the weight. bez (1 kom.) means one piece.",
  bure: "No brand, no quantity. LOT:... is junk.",
  petcentar:
    "Pet shop. Brand clipped at the start of the name: FLA = Flamingo, CAM = Camon, RC = Royal Canin. _D at the end and -40% are junk. Unit 1 kg is not a size. M 5m 30kg on a leash is a length and a load limit, 10-25kg on drops is the animal's weight.",
  zoocity: "Pet shop with clean names. Unit is not a size.",
  boso: "The first word is cut to 5 letters: MLIJE = mlijeko, PUDIN = puding, IGRAČ = igračka, BOŽIĆ = božićni, ČOKOL = čokolada. æ = ć, è or È = č, ð = đ. Names cut at 32. Two digits at the end are a year code. Quantity 1000 ML is the real size.",
  gavranovic:
    "Brand column is the supplier company. LJ. = ljetni. RASPRODAJA is junk. Quantity 1 is a placeholder.",
  roto: "Wholesale drinks. (6)* is the case count, 0,75 without a unit is litres, ? is a lost č, ć or đ. Quantity is the size in l or kg.",
  tisak:
    "Kiosk: books, magazines and toys, the brand column is the publisher or distributor. One piece.",
  inovine: "Kiosk: leading numbers and 12# are junk. One piece.",
  pivac:
    "Butcher. `*LEDO` after the size is the brand. (MT) is junk. Quantity 1,0 with unit KG means sold by weight.",
  eurospin:
    "Own brands; NO BRAND means none. A leading . is junk. ů = č. Quantity is the size in kg or l.",
  ntl: "Brand column is mostly the supplier company. Quantity in kg or l is the size.",
  bakmaz:
    "Leading --, #6 and a supplier after - are junk. Quantity in kg or l is the size.",
  zabac: "Mixed languages, no reliable quantity. B19 and SRP are junk.",
  petrol: "Fuel station shop. TRG and prices are junk.",
  tifon: "-OA- is junk. Quantity in KG or L is the size.",
  ina: "Fuel station shop. Quantity in kg or l is the size.",
  stanic: "Brand column is a category or the supplier.",
  brodokomerc:
    "/24 after a size and 30/1 are case counts. Brand column is the supplier.",
  dukat: "PDT = Président. The size in the name wins.",
};
