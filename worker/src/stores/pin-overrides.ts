import { cleanUpstreamAddress, normalizeCity } from "./address-key.js";
import { sanitizeCoordinates } from "./croatia-bounds.js";
import { storeKey } from "./store-key.js";

/** Only OSM, address register (DGU), the chain's own finder or person-confirmed places, never Google Maps coordinates; replace rather than delete an entry. */
interface IPinOverride {
  lat: number;
  lon: number;
  address?: string;
  city?: string | null;
}

export const PIN_OVERRIDES = new Map<string, IPinOverride>([
  // Stanić Biograd: diskont.hr is 194 m off; OSM node 2432262893 "Stanić", 12 m off, checked 2026-10-24.
  [storeKey("stanic", "935"), { lat: 43.942276, lon: 15.4545024 }],
  // Gavranović Duga Resa: Geoapify 132 m off; OSM node 2175649707 "market Gavranović".
  [storeKey("gavranovic", "332"), { lat: 45.4477819, lon: 15.5015569 }],
  // NTL Jelisavac 37: ntl.hr shares one point for two stores; OSM node 4758389171 "NTL".
  [storeKey("ntl", "20552"), { lat: 45.5300831, lon: 18.1579383 }],
  // NTL Koška: ntl.hr's point is 273 m off; centre of OSM way 1474840158 (NTL, N. Š. Zrinskog 3).
  [storeKey("ntl", "20324"), { lat: 45.5452705, lon: 18.2868595 }],
  // NTL Arslanovci: ntl.hr's point is 54 m off; OSM node 9001375947 (NTL, Njemačka ulica 1).
  [storeKey("ntl", "20345"), { lat: 45.3336712, lon: 17.6834783 }],
  // Gavranović Hrvatska Kostajnica: G. Lederera 27 is far apart in the register; OSM node 12724057283.
  [storeKey("gavranovic", "311"), { lat: 45.2289262, lon: 16.5361268 }],
  // Gavranović Netretić: the register has Netretić 4 in far-apart places; OSM node 9676940071 "Gavranović Maret".
  [storeKey("gavranovic", "519"), { lat: 45.5079844, lon: 15.4146165 }],
  // Gavranović Krnjak: the register's point is a bakery 69 m east; OSM node 1434059889 "Market Gavranović".
  [storeKey("gavranovic", "402"), { lat: 45.3377235, lon: 15.6089138 }],
  // Gavranović Gažanski trg, Karlovac: OSM way 83376926, as Google agrees; its fixme says 14 or 8.
  [storeKey("gavranovic", "457"), { lat: 45.4966094, lon: 15.5575964 }],
  // NTL Bužanova 36, Zagreb: ntl.hr's point is 157 m off; OSM node 5576855520 "NTL".
  [storeKey("ntl", "10108"), { lat: 45.8122334, lon: 16.00583 }],
  // NTL Dunav, Dalj: ntl.hr's point is 2.2 km off; centre of OSM way 295744308 (NTL, B. J. Jelačića 19).
  [storeKey("ntl", "20212"), { lat: 45.4862915, lon: 18.9832299 }],
  // NTL Horvatova 38, Slavonski Brod: a unit in the city market; centre of OSM way 69231960 "Gradska tržnica".
  [storeKey("ntl", "20350"), { lat: 45.1543054, lon: 18.0224794 }],
  // NTL Požega: ntl.hr's point is 320 m off; OSM entrance node 9992673674 (Ulica Vanje Radauša 10).
  [storeKey("ntl", "20374"), { lat: 45.331753, lon: 17.6631576 }],
  // NTL Vesna, Dopsin: ntl.hr's point is in Koritna; OSM node 534798152 "NTL".
  [storeKey("ntl", "20538"), { lat: 45.4514638, lon: 18.5591966 }],
  // NTL Sesvete Ludbreške: centre of OSM way 1112299597, still named Kitro, whose stores NTL took over in 2024.
  [storeKey("ntl", "33061"), { lat: 46.286143, lon: 16.6490272 }],
  // Tommy Jezera: centre of OSM way 837951774 (Tommy, Donji Put 2A).
  [storeKey("tommy", "10316"), { lat: 43.7895493, lon: 15.6304195 }],
  // Ribola 19 Solin: register point for Ul. Svetog Nikole 16A, at the shop a map listing shows.
  [storeKey("ribola", "0019"), { lat: 43.542213, lon: 16.4741653 }],
  // NTL Bella, Belišće: register point for M. Gupca 59; ntl.hr put it in Bistrinci.
  [storeKey("ntl", "20506"), { lat: 45.683123, lon: 18.3980323 }],
  // NTL Breza: register point for Osječka 87, 18 m from ntl.hr's own.
  [storeKey("ntl", "20574"), { lat: 45.5338641, lon: 18.1958995 }],
  // NTL Natren, Osijek: register point for M. Divalta 228, 26 m from ntl.hr's own.
  [storeKey("ntl", "20584"), { lat: 45.548504, lon: 18.7230989 }],
  // NTL Ban, Osijek: register point for Trg B. J. Jelačića 28.
  [storeKey("ntl", "20586"), { lat: 45.5553352, lon: 18.7173896 }],
  // NTL Sladojevci: register point for M. Gupca 6; ntl.hr put it in Slatina.
  [storeKey("ntl", "20606"), { lat: 45.7250808, lon: 17.6569062 }],
  // NTL Ernestinovo: register point for V. Nazora 62; ntl.hr put it in Laslovo.
  [storeKey("ntl", "20641"), { lat: 45.4524718, lon: 18.6577339 }],
  // NTL Valpovo: register point for J. J. Strossmayera 92; ntl.hr put it in Čepin.
  [storeKey("ntl", "20706"), { lat: 45.6673257, lon: 18.4153069 }],
  // NTL Varaždin: register point for Dravska 15; ntl.hr put it in Svibovec Podravski.
  [storeKey("ntl", "32046"), { lat: 46.3195317, lon: 16.3458954 }],
  // NTL Vuka: register point for Osječka 72; ntl.hr put it in Čokadinci.
  [storeKey("ntl", "20342"), { lat: 45.4385658, lon: 18.5063286 }],
  // NTL Revita 2, Osijek: register point for Srijemska 155 (the price file says 0).
  [storeKey("ntl", "20221"), { lat: 45.5438776, lon: 18.718854 }],
  // NTL Ladimirevci: register point for B. Radića 9.
  [storeKey("ntl", "20218"), { lat: 45.6256436, lon: 18.4435232 }],
  // Stridon Dugo Selo: register point for Zagrebačka 108, confirmed by the owner in issue #261.
  [storeKey("stridon", "Prod.03"), { lat: 45.8093428, lon: 16.2158589 }],
  // NTL Roko, Osijek: register point for Strossmayerova 75-77; OSM node 3790525216 "NTL", 29 m off.
  [storeKey("ntl", "20587"), { lat: 45.5637766, lon: 18.6677717 }],
  // NTL Donja Vrba: register point; OSM node 3878597823 "NTL - Vrba", 17 m off.
  [storeKey("ntl", "20674"), { lat: 45.1658146, lon: 18.1063878 }],
  // NTL Marjančaci: register point for Matije Gupca 18, 11 m from ntl.hr's own.
  [storeKey("ntl", "20686"), { lat: 45.6331779, lon: 18.3925942 }],
  // NTL Oprisavci: register point; NTL sign on the shop in a Panoramax street photo (2026-09).
  [storeKey("ntl", "20577"), { lat: 45.1445831, lon: 18.2160786 }],
  // Gavranović Rečica: OSM node 4271047298; Gavranović sign in a Panoramax street photo (2024-10).
  [storeKey("gavranovic", "507"), { lat: 45.5103187, lon: 15.664722 }],
  // Stanić Dubrovnik Čibača: register point, at the shop a map listing shows; diskont.hr is 120 m off.
  [storeKey("stanic", "8631"), { lat: 42.6312138, lon: 18.1654447 }],
  // Boso confirmed these five shops. Use register or OSM points where the shop has one.
  // Bošnjaci 4: DGU 2188279665, Trg fra. Bernardina - Tome Leakovića 9/1.
  [storeKey("boso", "BOŠNJACI 4"), { lat: 45.0501657, lon: 18.7557797 }],
  // Sena: OSM node 2511662260, 14 m from Boso's own point in block 4.
  [storeKey("boso", "Slavonski Brod"), { lat: 45.1572277, lon: 18.0316773 }],
  // Trnava: DGU 2189146568, Ivana Meštrovića 1, 15 m from Boso's own point.
  [storeKey("boso", "TRNAVA"), { lat: 45.2594103, lon: 18.2544908 }],
  // Vinogorje: Boso's locator point for Vinogorska 2, checked against the shop photo.
  [storeKey("boso", "VINOGORJE"), { lat: 45.1825171, lon: 17.9954503 }],
  // Vrbanja 3: DGU 2188266344, Kneza Ljudevita Posavskog 1, 12 m from Boso's point.
  [storeKey("boso", "VRBANJA 3"), { lat: 44.9818644, lon: 18.9281554 }],
  // Strošinci: confirmed against OpenStreetMap node 12883939728.
  [
    storeKey("boso", "STROŠINCI 2"),
    {
      address: "VLADIMIRA NAZORA 28",
      city: "Strošinci",
      lat: 44.915516,
      lon: 19.064247,
    },
  ],
  // Zagreb: confirmed against OpenStreetMap way 746257262.
  [
    storeKey("tisak", "900350"),
    {
      address: "Mažuranićev Trg 11",
      city: "Zagreb",
      lat: 45.8075029,
      lon: 15.9694314,
    },
  ],
  // Zagreb: confirmed against OpenStreetMap way 725298048.
  [
    storeKey("tisak", "900720"),
    {
      address: "Trg K. Krešimira 4",
      city: "Zagreb",
      lat: 45.8067703,
      lon: 15.9908779,
    },
  ],
  // Zagreb: confirmed against OpenStreetMap node 13264045880.
  [
    storeKey("tisak", "900790"),
    {
      address: "Av. Dubrava 1",
      city: "Zagreb",
      lat: 45.8247257,
      lon: 16.0372831,
    },
  ],
  // Zagreb: confirmed against OpenStreetMap way 1312414075.
  [
    storeKey("tisak", "900840"),
    {
      address: "Aleja Javora 2",
      city: "Zagreb",
      lat: 45.8282041,
      lon: 16.0685725,
    },
  ],
  // Zagreb: confirmed against OpenStreetMap node 3757065002.
  [
    storeKey("tisak", "900860"),
    {
      address: "Trg D. Domjanića 1",
      city: "Zagreb",
      lat: 45.8268325,
      lon: 16.110522,
    },
  ],
  // Zagreb: confirmed against OpenStreetMap node 810176063.
  [
    storeKey("tisak", "901890"),
    {
      address: "Laurenčićeva 8",
      city: "Zagreb",
      lat: 45.7935255,
      lon: 16.005212,
    },
  ],
  // Slano: confirmed against OpenStreetMap way 420469838.
  [
    storeKey("tisak", "902200"),
    {
      address: "Ruđera Boškovića 1",
      city: "Slano",
      lat: 42.7861998,
      lon: 17.8889609,
    },
  ],
  // Blato: confirmed against OpenStreetMap node 1720948255.
  [
    storeKey("tisak", "902240"),
    { address: "Ulica 1", city: "Blato", lat: 42.9390905, lon: 16.790296 },
  ],
  // Karlovac: confirmed against OpenStreetMap node 9896793036.
  [
    storeKey("tisak", "903320"),
    {
      address: "Ulica Banija 2",
      city: "Karlovac",
      lat: 45.5001661,
      lon: 15.5498654,
    },
  ],
  // Karlovac: confirmed against OpenStreetMap node 2284265431.
  [
    storeKey("tisak", "903400"),
    {
      address: "Marmontova Aleja 10",
      city: "Karlovac",
      lat: 45.4966894,
      lon: 15.5311912,
    },
  ],
  // Karlovac: confirmed against OpenStreetMap node 1994436338.
  [
    storeKey("tisak", "903420"),
    {
      address: "Kvart Luščić, Niz 3",
      city: "Karlovac",
      lat: 45.4849328,
      lon: 15.5461549,
    },
  ],
  // Imotski: OSM node 4181049135, the kiosk tagged TISAK; audit of shared pins, 2026-12-28.
  [
    storeKey("tisak", "904660"),
    {
      address: "Trg Dr.Franje Tuđmana 12",
      city: "Imotski",
      lat: 43.4465775,
      lon: 17.21617,
    },
  ],
  // Đurđenovac: confirmed against OpenStreetMap node 7817931401.
  [
    storeKey("tisak", "904970"),
    {
      address: "Trg Bana Jelačića 16",
      city: "Đurđenovac",
      lat: 45.542095,
      lon: 18.0507522,
    },
  ],
  // Osijek: confirmed against OpenStreetMap node 4925245370.
  [
    storeKey("tisak", "905440"),
    {
      address: "Trg Slobode 1",
      city: "Osijek",
      lat: 45.5597783,
      lon: 18.6785406,
    },
  ],
  // Osijek: confirmed against OpenStreetMap way 728818930.
  [
    storeKey("tisak", "905630"),
    {
      address: "Huttlerova 4",
      city: "Osijek",
      lat: 45.5579531,
      lon: 18.7111971,
    },
  ],
  // Zaton: confirmed against OpenStreetMap node 3637917976.
  [
    storeKey("tisak", "909080"),
    {
      address: "Hrvatskih Branitelja 1",
      city: "Zaton",
      lat: 43.7870422,
      lon: 15.8232753,
    },
  ],
  // Baška: confirmed against OpenStreetMap node 4460499773.
  [
    storeKey("tisak", "916220"),
    {
      address: "Zvonimirova 114",
      city: "Baška",
      lat: 44.9696641,
      lon: 14.7549141,
    },
  ],
  // Zagreb: confirmed against OpenStreetMap way 940387444.
  [
    storeKey("tisak", "919910"),
    {
      address: "Bolnička Cesta 32",
      city: "Zagreb",
      lat: 45.8160514,
      lon: 15.8990732,
    },
  ],
  // Zagreb: confirmed against OpenStreetMap way 872002225.
  [
    storeKey("tisak", "919930"),
    {
      address: "Fallerovo Šetalište 2",
      city: "Zagreb",
      lat: 45.7972689,
      lon: 15.9365914,
    },
  ],
  // Slavonski Brod: confirmed against OpenStreetMap node 1917469352.
  [
    storeKey("tisak", "920430"),
    {
      address: "Vinogradska 2",
      city: "Slavonski Brod",
      lat: 45.1679562,
      lon: 18.0039267,
    },
  ],
  // Beli Manastir: confirmed against OpenStreetMap node 1717074622.
  [
    storeKey("tisak", "920890"),
    {
      address: "Trg Slobode 29",
      city: "Beli Manastir",
      lat: 45.7681167,
      lon: 18.5982553,
    },
  ],
  // Osijek: confirmed against OpenStreetMap node 1876747357.
  [
    storeKey("tisak", "921000"),
    {
      address: "Josipa Reihl-Kira 23",
      city: "Osijek",
      lat: 45.5460834,
      lon: 18.7104356,
    },
  ],
  // Zagreb: confirmed against OpenStreetMap node 2428283788.
  [
    storeKey("tisak", "921570"),
    { address: "Ilica 288", city: "Zagreb", lat: 45.8165795, lon: 15.934338 },
  ],
  // Samobor: confirmed against OpenStreetMap node 9248217631.
  [
    storeKey("tisak", "922850"),
    {
      address: "Grada Wirgesa 2",
      city: "Samobor",
      lat: 45.8005559,
      lon: 15.7260051,
    },
  ],
  // Podstrana: confirmed against OpenStreetMap node 3009180395.
  [
    storeKey("tisak", "923690"),
    {
      address: "Strožanačka Cesta 7",
      city: "Podstrana",
      lat: 43.5017655,
      lon: 16.5345787,
    },
  ],
  // Slavonski Brod: confirmed against OpenStreetMap node 3999708734.
  [
    storeKey("tisak", "924340"),
    {
      address: "Osječka 284",
      city: "Slavonski Brod",
      lat: 45.1743299,
      lon: 18.0547281,
    },
  ],
  // Split: confirmed against OpenStreetMap node 1346572114.
  [
    storeKey("tisak", "924990"),
    {
      address: "Gundulićeva 29",
      city: "Split",
      lat: 43.5144317,
      lon: 16.4407232,
    },
  ],
  // Trogir: confirmed against OpenStreetMap node 1359384961.
  [
    storeKey("tisak", "925340"),
    {
      address: "Gradska Ulica 2",
      city: "Trogir",
      lat: 43.5158791,
      lon: 16.250805,
    },
  ],
  // Zadar: confirmed against OpenStreetMap node 2054399376.
  [
    storeKey("tisak", "926420"),
    {
      address: "Stjepana Radića 7",
      city: "Zadar",
      lat: 44.116919,
      lon: 15.2322932,
    },
  ],
  // Zagreb: confirmed against OpenStreetMap node 2330838319.
  [
    storeKey("tisak", "926790"),
    {
      address: "Radnička 37",
      city: "Zagreb",
      lat: 45.8024642,
      lon: 16.0041217,
    },
  ],
  // Rijeka: confirmed against OpenStreetMap node 10801629715.
  [
    storeKey("tisak", "927950"),
    {
      address: "Tome Strižića 8",
      city: "Rijeka",
      lat: 45.3251065,
      lon: 14.4706297,
    },
  ],
  // Pula: confirmed against OpenStreetMap node 8789347999.
  [
    storeKey("tisak", "929250"),
    { address: "Santoriova 49", city: "Pula", lat: 44.868535, lon: 13.8681588 },
  ],
  // Varaždin: confirmed against OpenStreetMap way 1158753416.
  [
    storeKey("tisak", "929670"),
    {
      address: "Ratimira Hercega 1",
      city: "Varaždin",
      lat: 46.3091959,
      lon: 16.3269467,
    },
  ],
  // Varaždin: confirmed against OpenStreetMap node 11026553582.
  [
    storeKey("tisak", "929690"),
    {
      address: "Ruđera Boškovića 1",
      city: "Varaždin",
      lat: 46.3149872,
      lon: 16.3436907,
    },
  ],
  // Poreč: confirmed against OpenStreetMap node 9678049365.
  [
    storeKey("tisak", "929810"),
    {
      address: "Mate Vlašića 46",
      city: "Poreč",
      lat: 45.2303675,
      lon: 13.6207689,
    },
  ],
  // Donji Kneginec: confirmed against OpenStreetMap node 7206881711.
  [
    storeKey("zoocity", "28"),
    {
      address: "Ul. Grada Lipika 15",
      city: "Donji Kneginec",
      lat: 46.2635978,
      lon: 16.3752096,
    },
  ],
  // Pazin: confirmed against OpenStreetMap way 1198622576.
  [
    storeKey("zoocity", "52"),
    {
      address: "Ul. Istarskih narodnjaka 17",
      city: "Pazin",
      lat: 45.233609,
      lon: 13.9229763,
    },
  ],
  // Varaždin: evidence includes OpenStreetMap node 482711193.
  [
    storeKey("branka", "hipermarket"),
    {
      address: "Optujska ulica 70",
      city: "Varaždin",
      lat: 46.3186513,
      lon: 16.3152018,
    },
  ],
  // Varaždin: evidence includes OpenStreetMap node 2701208483.
  [
    storeKey("branka", "supermarket"),
    {
      address: "Zrinskih i Frankopana 2",
      city: "Varaždin",
      lat: 46.3029139,
      lon: 16.3350422,
    },
  ],
  // Šibenik: evidence includes OpenStreetMap way 756664949.
  [
    storeKey("eurospin", "310046"),
    {
      address: "Južna magistrala 3",
      city: "Šibenik",
      lat: 43.7100068,
      lon: 15.9127272,
    },
  ],
  // Zagreb: evidence includes OpenStreetMap way 41730441.
  [
    storeKey("konzum", "0025"),
    {
      address: "Vile Velebita 21",
      city: "Zagreb",
      lat: 45.8388159,
      lon: 16.0616696,
    },
  ],
  // Knin: evidence includes OpenStreetMap node 2661572317.
  [
    storeKey("konzum", "0060"),
    {
      address: "Hrvatskih Generala 5",
      city: "Knin",
      lat: 44.0653444,
      lon: 16.2145945,
    },
  ],
  // Ivanić-Grad: evidence includes OpenStreetMap way 234534426.
  [
    storeKey("konzum", "0204"),
    {
      address: "Žitna 1A",
      city: "Ivanić-Grad",
      lat: 45.707359,
      lon: 16.4070388,
    },
  ],
  // Mali Lošinj: evidence includes OpenStreetMap node 11308695128.
  [
    storeKey("konzum", "0897"),
    {
      address: "Dražica 18B",
      city: "Mali Lošinj",
      lat: 44.5263069,
      lon: 14.4708793,
    },
  ],
  // Vukovar: evidence includes OpenStreetMap way 751262141.
  [
    storeKey("konzum", "0909"),
    {
      address: "Dvanaest Redarstvenika 2A",
      city: "Vukovar",
      lat: 45.3754383,
      lon: 18.9528539,
    },
  ],
  // Slavonski Brod: evidence includes OpenStreetMap node 556992177.
  [
    storeKey("konzum", "0949"),
    {
      address: "Matije Mesića 1",
      city: "Slavonski Brod",
      lat: 45.1542623,
      lon: 18.0127764,
    },
  ],
  // Zagreb: evidence includes OpenStreetMap way 812747053.
  [
    storeKey("konzum", "1263"),
    {
      address: "Žarka Dolinara 2",
      city: "Zagreb",
      lat: 45.7808637,
      lon: 15.9658852,
    },
  ],
  // Krapina: evidence includes OpenStreetMap way 359652041.
  [
    storeKey("konzum", "1412"),
    {
      address: "Hrvatskih Branitelja 7",
      city: "Krapina",
      lat: 46.1720136,
      lon: 15.8639085,
    },
  ],
  // Barban: evidence includes OpenStreetMap node 12072422866.
  [
    storeKey("konzum", "1535"),
    {
      address: "Manjadvorci 38",
      city: "Barban",
      lat: 45.0097716,
      lon: 13.9765022,
    },
  ],
  // Zabok: evidence includes OpenStreetMap way 471497275.
  [
    storeKey("ktc", "PJPJ60"),
    {
      address: "Prilaz Janka Tomica 1",
      city: "Zabok",
      lat: 46.0220107,
      lon: 15.9023916,
    },
  ],
  // Vinkovci: evidence includes OpenStreetMap way 255606273.
  [
    storeKey("lidl", "112"),
    {
      address: "Duga Ulica 111",
      city: "Vinkovci",
      lat: 45.2901423,
      lon: 18.793625,
    },
  ],
  // Zadar: evidence includes OpenStreetMap way 186650131.
  [
    storeKey("lidl", "156"),
    {
      address: "Benkovačka Cesta 2",
      city: "Zadar",
      lat: 44.1033738,
      lon: 15.2649555,
    },
  ],
  // Ogulin: evidence includes OpenStreetMap way 274093686.
  [
    storeKey("lidl", "157"),
    {
      address: "Lomošćanska Cesta 24",
      city: "Ogulin",
      lat: 45.2589791,
      lon: 15.23429,
    },
  ],
  // Rijeka: evidence includes OpenStreetMap way 48452158.
  [
    storeKey("lidl", "180"),
    {
      address: "Osječka 67 A",
      city: "Rijeka",
      lat: 45.348922,
      lon: 14.4183335,
    },
  ],
  // Ivanić-Grad: evidence includes OpenStreetMap way 256145008.
  [
    storeKey("lidl", "194"),
    {
      address: "Majdekova Ulica 47",
      city: "Ivanić-Grad",
      lat: 45.6991831,
      lon: 16.3995522,
    },
  ],
  // Rijeka: evidence includes OpenStreetMap way 534211945.
  [
    storeKey("lidl", "216"),
    {
      address: "Radnička 35",
      city: "Rijeka",
      lat: 45.3165564,
      lon: 14.4728738,
    },
  ],
  // Medulin: evidence includes OpenStreetMap way 503274382.
  [
    storeKey("lidl", "227"),
    {
      address: "Munida 3 C",
      city: "Medulin",
      lat: 44.8275249,
      lon: 13.9306838,
    },
  ],
  // Osijek: evidence includes OpenStreetMap way 35941235.
  [
    storeKey("lidl", "231"),
    {
      address: "Svetog Leopolda Bogdana Mandića 33 A",
      city: "Osijek",
      lat: 45.5490099,
      lon: 18.6675883,
    },
  ],
  // Split: evidence includes OpenStreetMap way 122550834.
  [
    storeKey("lidl", "249"),
    {
      address: "Kralja Držislava 24",
      city: "Split",
      lat: 43.5057012,
      lon: 16.5077812,
    },
  ],
  // Poreč: evidence includes OpenStreetMap way 816890383.
  [
    storeKey("lidl", "251"),
    {
      address: "Mate Vlašića 48",
      city: "Poreč",
      lat: 45.2301762,
      lon: 13.6222684,
    },
  ],
  // Zadar: evidence includes OpenStreetMap way 1288806591.
  [
    storeKey("lidl", "257"),
    {
      address: "Put Murvice 18",
      city: "Zadar",
      lat: 44.1096043,
      lon: 15.2434663,
    },
  ],
  // Vratišinec: evidence includes OpenStreetMap node 5038936043.
  [
    storeKey("ntl", "33071"),
    {
      address: "Dr.Vinka Zganca 53",
      city: "Vratišinec",
      lat: 46.4818515,
      lon: 16.4559358,
    },
  ],
  // Hvar: evidence includes OpenStreetMap node 3023977965.
  [
    storeKey("pivac", "T053"),
    {
      address: "Trg Marka Miličića 4",
      city: "Hvar",
      lat: 43.1723922,
      lon: 16.4444605,
    },
  ],
  // Vrlika: evidence includes OpenStreetMap node 9843385134.
  [
    storeKey("pivac", "T098"),
    {
      address: "Hrvoja Vukčića Hrvatinića 25",
      city: "Vrlika",
      lat: 43.9069976,
      lon: 16.4040711,
    },
  ],
  // Pučišća: evidence includes OpenStreetMap node 5052016464.
  [
    storeKey("pivac", "T103"),
    {
      address: "Trg Branislava Deškovića 3",
      city: "Pučišća",
      lat: 43.3476958,
      lon: 16.73375,
    },
  ],
  // Grohote: evidence includes OpenStreetMap node 11760691143.
  [
    storeKey("pivac", "T115"),
    { address: "Podkuća 5", city: "Grohote", lat: 43.3911067, lon: 16.2848394 },
  ],
  // Komin: evidence includes OpenStreetMap node 2124949627.
  [
    storeKey("pivac", "T239"),
    {
      address: "Obala Stjepana Radića 103",
      city: "Komin",
      lat: 43.0418613,
      lon: 17.5329986,
    },
  ],
  // Vrbovsko: evidence includes OpenStreetMap way 1545096813.
  [
    storeKey("pivac", "T251"),
    {
      address: "Ulica hrvatskih branitelja 6B",
      city: "Vrbovsko",
      lat: 45.3697974,
      lon: 15.0776119,
    },
  ],
  // Virje: evidence includes OpenStreetMap way 1495308841.
  [
    storeKey("pivac", "T288"),
    {
      address: "Novigradska 3",
      city: "Virje",
      lat: 46.0658494,
      lon: 16.9866436,
    },
  ],
  // Kloštar Podravski: evidence includes OpenStreetMap node 13017670668.
  [
    storeKey("pivac", "T379"),
    {
      address: "Kralja Tomislava 13",
      city: "Kloštar Podravski",
      lat: 45.9830117,
      lon: 17.1589319,
    },
  ],
  // Tugare: evidence includes OpenStreetMap node 11124380553.
  [
    storeKey("pivac", "T391"),
    {
      address: "Kneza Trpimira 20",
      city: "Tugare",
      lat: 43.4722091,
      lon: 16.6503666,
    },
  ],
  // Lastovo: evidence includes OpenStreetMap node 9963460153.
  [
    storeKey("pivac", "T394"),
    {
      address: "Dovnja luka 4",
      city: "Lastovo",
      lat: 42.7671506,
      lon: 16.8956459,
    },
  ],
  // Zadar: evidence includes OpenStreetMap way 185009418.
  [
    storeKey("plodine", "014"),
    {
      address: "Put Cerodola 1",
      city: "Zadar",
      lat: 44.1401349,
      lon: 15.2294379,
    },
  ],
  // Slavonski Brod: evidence includes OpenStreetMap way 315908369.
  [
    storeKey("plodine", "022"),
    {
      address: "Sjeverna Vezna Cesta 31",
      city: "Slavonski Brod",
      lat: 45.1801976,
      lon: 18.0099782,
    },
  ],
  // Pitomača: evidence includes OpenStreetMap way 185880928.
  [
    storeKey("plodine", "029"),
    {
      address: "Trg Kralja Tomislava 10",
      city: "Pitomača",
      lat: 45.9513915,
      lon: 17.2363083,
    },
  ],
  // Ludbreg: evidence includes OpenStreetMap way 598639505.
  [
    storeKey("plodine", "062"),
    {
      address: "Gospodarska Ulica 12",
      city: "Ludbreg",
      lat: 46.2428394,
      lon: 16.6294684,
    },
  ],
  // Kastav: evidence includes OpenStreetMap way 949219031.
  [
    storeKey("plodine", "097"),
    {
      address: "Cikovici 9B",
      city: "Kastav",
      lat: 45.3661463,
      lon: 14.3528807,
    },
  ],
  // Rogoznica: evidence includes OpenStreetMap way 1085989228.
  [
    storeKey("plodine", "107"),
    {
      address: "Podvornica 1",
      city: "Rogoznica",
      lat: 43.5438708,
      lon: 15.9658723,
    },
  ],
  // Strmec: evidence includes OpenStreetMap way 1135929796.
  [
    storeKey("plodine", "114"),
    {
      address: "Ulica Kralja Tomislava 57",
      city: "Strmec",
      lat: 45.8028099,
      lon: 15.7861155,
    },
  ],
  // Rijeka: evidence includes OpenStreetMap node 10728443694.
  [
    storeKey("plodine", "137"),
    { address: "Labinska 51A", city: "Rijeka", lat: 45.3427, lon: 14.3785685 },
  ],
  // Krapinske Toplice: evidence includes OpenStreetMap node 11455576345.
  [
    storeKey("plodine", "143"),
    {
      address: "Klokovec 260A",
      city: "Krapinske Toplice",
      lat: 46.0837213,
      lon: 15.8394381,
    },
  ],
  // Novska: evidence includes OpenStreetMap way 1332482408.
  [
    storeKey("plodine", "149"),
    {
      address: "Kralja Tomislava 65",
      city: "Novska",
      lat: 45.334553,
      lon: 16.9758163,
    },
  ],
  // Pomer: evidence includes OpenStreetMap way 1207756104.
  [
    storeKey("plodine", "150"),
    { address: "Pomer 350C", city: "Pomer", lat: 44.8267807, lon: 13.8893714 },
  ],
  // Vis: the DGU address point is 44 m from the Plodine locator pin (see docs/MAP.md).
  [
    storeKey("plodine", "162"),
    { address: "Dol 1A", city: "Vis", lat: 43.0622412, lon: 16.1685844 },
  ],
  // Pašman: evidence includes OpenStreetMap way 1435105041.
  [
    storeKey("plodine", "169"),
    {
      address: "Otocka Cesta 14",
      city: "Pašman",
      lat: 43.9575407,
      lon: 15.3683361,
    },
  ],
  // Podstrana: evidence includes OpenStreetMap node 3740346924.
  [
    storeKey("ribola", "012"),
    {
      address: "Sv.Martin 11 -13",
      city: "Podstrana",
      lat: 43.4822319,
      lon: 16.5567217,
    },
  ],
  // Stobreč: evidence includes OpenStreetMap node 531459142.
  [
    storeKey("ribola", "017"),
    {
      address: "Sv.Lovre 45",
      city: "Stobreč",
      lat: 43.5025387,
      lon: 16.5251702,
    },
  ],
  // Split: evidence includes OpenStreetMap node 1765141966.
  [
    storeKey("ribola", "051"),
    { address: "Jobova 1", city: "Split", lat: 43.5143254, lon: 16.4307516 },
  ],
  // Split: evidence includes OpenStreetMap node 939975362.
  [
    storeKey("ribola", "055"),
    { address: "Put Meja 6", city: "Split", lat: 43.5051506, lon: 16.4275477 },
  ],
  // Čakovec: evidence includes OpenStreetMap node 4879880910.
  [
    storeKey("spar", "87009"),
    {
      address: "Svetojelenska Cesta 25",
      city: "Čakovec",
      lat: 46.3961573,
      lon: 16.4288011,
    },
  ],
  // Ludbreg: evidence includes OpenStreetMap node 9532214894.
  [
    storeKey("spar", "87028"),
    {
      address: "Ul. Rudolfa Fizira 3",
      city: "Ludbreg",
      lat: 46.2480607,
      lon: 16.6268357,
    },
  ],
  // Velika Gorica: evidence includes OpenStreetMap node 545760356.
  [
    storeKey("spar", "87076"),
    {
      address: "Matice Hrvatske 22",
      city: "Velika Gorica",
      lat: 45.7128388,
      lon: 16.0650785,
    },
  ],
  // Pregrada: evidence includes OpenStreetMap way 1301777505.
  [
    storeKey("spar", "87135"),
    {
      address: "Ulica Janka Leskovara 46",
      city: "Pregrada",
      lat: 46.1482788,
      lon: 15.7617056,
    },
  ],
  // Bjelovar: evidence includes OpenStreetMap node 12813651826.
  [
    storeKey("studenac", "1220"),
    {
      address: "Radničko Naselje-Prilaz Ii 22",
      city: "Bjelovar",
      lat: 45.8910608,
      lon: 16.8592593,
    },
  ],
  // Nin: evidence includes OpenStreetMap node 13757914001.
  [
    storeKey("studenac", "1656"),
    { address: "Gaj I 2", city: "Nin", lat: 44.2179565, lon: 15.1776569 },
  ],
  // Biograd na Moru: evidence includes OpenStreetMap way 815758053.
  [
    storeKey("tommy", "10322"),
    {
      address: "Dr Franje Tuđmana 80",
      city: "Biograd na Moru",
      lat: 43.9414577,
      lon: 15.451294,
    },
  ],
  // Baška: evidence includes OpenStreetMap way 968766889.
  [
    storeKey("tommy", "10325"),
    {
      address: "Kralja Tomislava 100",
      city: "Baška",
      lat: 44.9745921,
      lon: 14.7423325,
    },
  ],
  // Starigrad: evidence includes OpenStreetMap way 699046011.
  [
    storeKey("tommy", "10327"),
    {
      address: "Ulica Dr Franje Tuđmana 18",
      city: "Starigrad",
      lat: 44.2858169,
      lon: 15.450463,
    },
  ],
  // Makarska: evidence includes OpenStreetMap node 9911299396.
  [
    storeKey("tommy", "10329"),
    {
      address: "Ulica Europske Zajednice 1",
      city: "Makarska",
      lat: 43.2886651,
      lon: 17.0253915,
    },
  ],
  // Orebić: evidence includes OpenStreetMap way 233112074.
  [
    storeKey("tommy", "10335"),
    {
      address: "Dubravica 15",
      city: "Orebić",
      lat: 42.9838378,
      lon: 17.1984565,
    },
  ],
  // Šestanovac: evidence includes OpenStreetMap way 1322072290.
  [
    storeKey("tommy", "10365"),
    {
      address: "Radobiljska Cesta 1",
      city: "Šestanovac",
      lat: 43.4535742,
      lon: 16.910943,
    },
  ],
  // Dobrinj: evidence includes OpenStreetMap way 102610949.
  [
    storeKey("trgovina-krk", "111222"),
    {
      address: "Gostinjac 2A",
      city: "Dobrinj",
      lat: 45.1270546,
      lon: 14.6223064,
    },
  ],
  // Daruvar: evidence includes OpenStreetMap way 94255885.
  [
    storeKey("ina", "S023"),
    {
      address: "Stjepana Radića 78",
      city: "Daruvar",
      lat: 45.5841724,
      lon: 17.2217968,
    },
  ],
  // Valpovo: evidence includes OpenStreetMap way 342345232.
  [
    storeKey("ina", "S112"),
    {
      address: "Bana Jelačića 30",
      city: "Valpovo",
      lat: 45.6523902,
      lon: 18.431746,
    },
  ],
  // Krk: evidence includes OpenStreetMap node 11696506540.
  [
    storeKey("ina", "S150"),
    {
      address: "Narodnog preporoda 73",
      city: "Krk",
      lat: 45.0301224,
      lon: 14.5874731,
    },
  ],
  // Sinj: evidence includes OpenStreetMap way 340514336.
  [
    storeKey("ina", "S238"),
    { address: "Vukovarska 2", city: "Sinj", lat: 43.7042158, lon: 16.6421655 },
  ],
  // Vodice: evidence includes OpenStreetMap node 1596628122.
  [
    storeKey("ina", "S266"),
    { address: "Artina 13A", city: "Vodice", lat: 43.757243, lon: 15.7805671 },
  ],
  // Jezera: evidence includes OpenStreetMap node 273180164.
  [
    storeKey("ina", "S267"),
    {
      address: "Obala sv. Ivana 47e",
      city: "Jezera",
      lat: 43.7843647,
      lon: 15.6432965,
    },
  ],
  // Vodice: evidence includes OpenStreetMap way 342480514.
  [
    storeKey("ina", "S272"),
    {
      address: "Magistrala 21",
      city: "Vodice",
      lat: 43.7610796,
      lon: 15.7842539,
    },
  ],
  // Primošten: evidence includes OpenStreetMap way 340494298.
  [
    storeKey("ina", "S275"),
    {
      address: "Splitska 1",
      city: "Primošten",
      lat: 43.588161,
      lon: 15.9275125,
    },
  ],
  // Ivankovo: evidence includes OpenStreetMap way 339196620.
  [
    storeKey("ina", "S318"),
    {
      address: "Gorjani 7",
      city: "Ivankovo",
      lat: 45.2896546,
      lon: 18.6857829,
    },
  ],
  // Rašćane Gornje: evidence includes OpenStreetMap way 182950853.
  [
    storeKey("ina", "S438"),
    {
      address: "Ulica Prgometi - Đermo 10",
      city: "Rašćane Gornje",
      lat: 43.321148,
      lon: 17.167088,
    },
  ],
  // Sveta Nedelja: evidence includes OpenStreetMap way 757578035.
  [
    storeKey("petrol", "3633"),
    {
      address: "Dr. Franje Tuđmana 8",
      city: "Sveta Nedelja",
      lat: 45.8016598,
      lon: 15.7877218,
    },
  ],
  // Koprivnica: evidence includes OpenStreetMap way 857802853.
  [
    storeKey("petrol", "3811"),
    {
      address: "Varaždinska cesta 24",
      city: "Koprivnica",
      lat: 46.172422,
      lon: 16.8121301,
    },
  ],
  // Primošten: evidence includes OpenStreetMap node 917991487.
  [
    storeKey("petrol", "3823"),
    {
      address: "Splitska 22",
      city: "Primošten",
      lat: 43.5698172,
      lon: 15.942583,
    },
  ],
  // Zagreb: evidence includes OpenStreetMap node 651979176.
  [
    storeKey("petrol", "5127"),
    {
      address: "Slavonska avenija 61",
      city: "Zagreb",
      lat: 45.805763,
      lon: 16.1094897,
    },
  ],
  // Buzet: evidence includes OpenStreetMap way 316401414.
  [
    storeKey("petrol", "5209"),
    {
      address: "Sveti Ivan 3",
      city: "Buzet",
      lat: 45.4091976,
      lon: 13.9740841,
    },
  ],
  // Zadar: DGU number 10 matches the branded storefront and the retailer's dated schedule.
  [
    storeKey("bakmaz", "5901"),
    {
      address: "I. B. Mažuranić 10",
      city: "Zadar",
      lat: 44.13305954,
      lon: 15.22096788,
    },
  ],
  // Vinkovci: DGU number 8 matches the Market Slavonija sign in a May 2024 street photo.
  [
    storeKey("boskovic", "3"),
    {
      address: "Krajiška 8",
      city: "Vinkovci",
      lat: 45.2847581,
      lon: 18.81080749,
    },
  ],
  // Blato: OSM node 687077373 matches the shop that the municipality lists in Dom kulture.
  [
    storeKey("mueller", "5033"),
    {
      address: "Ulica 31/2",
      city: "Blato",
      lat: 42.9381334,
      lon: 16.7901269,
    },
  ],
  // Čađavica: an August 2026 photo shows NTL at OSM node 1342230685; the retailer point is 250 m away.
  [
    storeKey("ntl", "20210"),
    {
      address: "ZAGREBACKA 32",
      city: "Čađavica",
      lat: 45.7433446,
      lon: 17.8563565,
    },
  ],
  // Laslovo: DGU number 23 matches the storefront photo and OSM way 863035132.
  [
    storeKey("ntl", "20566"),
    {
      address: "V.NAZORA 23",
      city: "Laslovo",
      lat: 45.4140911,
      lon: 18.6994472,
    },
  ],
  // Blato: the municipality and retailer place Pivac in the west wing of OSM way 80759362.
  [
    storeKey("pivac", "T129"),
    {
      address: "Trg dr. Franje Tuđmana 2",
      city: "Blato",
      lat: 42.9383,
      lon: 16.79012,
    },
  ],
  // Koprivnica: DGU number 6 matches the Robin storefront seen in street photos.
  [
    storeKey("robin", "37"),
    {
      address: "Ulica Braće Radić 6",
      city: "Koprivnica",
      lat: 46.16177476,
      lon: 16.83564716,
    },
  ],
  // Trnsko: centre of OSM way 821403247, 26 m from Tisak's point. The nearby iNovine is a separate kiosk.
  [
    storeKey("tisak", "901550"),
    {
      address: "Trnsko 29",
      city: "Zagreb",
      lat: 45.77221393,
      lon: 15.9656453,
    },
  ],
  // Žažina: DGU Zagrebačka 13 matches the photographed Mlin i pekare store 421.
  [
    storeKey("trgovina-krk", "126421"),
    {
      address: "Zagrebacka 13",
      city: "Lekenik",
      lat: 45.51611,
      lon: 16.247058,
    },
  ],
  // Dubrovnik: OSM node 3039374055; audit of shared pins, 2026-12-27.
  [
    storeKey("tisak", "921440"),
    {
      address: "Frana Supila 5",
      city: "Dubrovnik",
      lat: 42.6419395,
      lon: 18.113592,
    },
  ],
  // Dubrovnik: OSM node 2344668690; audit of shared pins, 2026-12-27.
  [
    storeKey("tisak", "902350"),
    {
      address: "Bana Josipa Jelačića 1",
      city: "Dubrovnik",
      lat: 42.6469416,
      lon: 18.093946,
    },
  ],
  // Dubrovnik: DGU address point; audit of shared pins, 2026-12-27.
  [
    storeKey("ribola", "098"),
    {
      address: "Obala Stjepana Radića 25",
      city: "Dubrovnik",
      lat: 42.6571771,
      lon: 18.088708,
    },
  ],
  // Dubrovnik: DGU address point; audit of shared pins, 2026-12-27.
  [
    storeKey("ribola", "099"),
    {
      address: "Žuljanska 1",
      city: "Dubrovnik",
      lat: 42.6519335,
      lon: 18.0873595,
    },
  ],
  // Makarska: OSM node 4396583389; audit of shared pins, 2026-12-27.
  [
    storeKey("konzum", "0836"),
    {
      address: "Obala Kralja Tomislava 16",
      city: "Makarska",
      lat: 43.2953079,
      lon: 17.0166657,
    },
  ],
  // Makarska: DGU address point; audit of shared pins, 2026-12-27.
  [
    storeKey("bipa", "P-7425"),
    {
      address: "Obala kralja Tomislava 16",
      city: "Makarska",
      lat: 43.2952423,
      lon: 17.0166179,
    },
  ],
  // Makarska: DGU address point; audit of shared pins, 2026-12-27.
  [
    storeKey("ribola", "041"),
    {
      address: "Vukovarska 7",
      city: "Makarska",
      lat: 43.3014316,
      lon: 17.0164417,
    },
  ],
  // Imotski: OSM node 4181421264 "Tommy"; audit of shared pins, 2026-12-27.
  [
    storeKey("tommy", "10296"),
    {
      address: "Bruna Bušića 27",
      city: "Imotski",
      lat: 43.4434172,
      lon: 17.2218499,
    },
  ],
  // Split: OSM node 1390544169; audit of shared pins, 2026-12-27.
  [
    storeKey("ribola", "048"),
    {
      address: "Radnicka 1",
      city: "Split",
      lat: 43.5096392,
      lon: 16.4530993,
    },
  ],
  // Split: OSM node 7680437023; audit of shared pins, 2026-12-27.
  [
    storeKey("ribola", "049"),
    {
      address: "Vukovarska 131",
      city: "Split",
      lat: 43.5142814,
      lon: 16.469398,
    },
  ],
  // Split: OSM node 7997375541; audit of shared pins, 2026-12-27.
  [
    storeKey("ribola", "052"),
    {
      address: "Rudera Boskovica 10",
      city: "Split",
      lat: 43.5055282,
      lon: 16.4660478,
    },
  ],
  // Split: OSM node 2991193878; audit of shared pins, 2026-12-27.
  [
    storeKey("ribola", "056"),
    {
      address: "Papandopulova 7",
      city: "Split",
      lat: 43.507546,
      lon: 16.472341,
    },
  ],
  // Split: OSM node 1612136973; audit of shared pins, 2026-12-27.
  [
    storeKey("ribola", "050"),
    {
      address: "Vinkovacka 60",
      city: "Split",
      lat: 43.5138877,
      lon: 16.4550269,
    },
  ],
  // Split: OSM node 1342546642; audit of shared pins, 2026-12-27.
  [
    storeKey("ribola", "054"),
    {
      address: "Dinka Simunovica 14B",
      city: "Split",
      lat: 43.5056499,
      lon: 16.4740788,
    },
  ],
  // Split: OSM node 1937278884; audit of shared pins, 2026-12-27.
  [
    storeKey("ribola", "057"),
    {
      address: "Mostarska 34",
      city: "Split",
      lat: 43.5231497,
      lon: 16.4679739,
    },
  ],
  // Solin: OSM node 1542010233; audit of shared pins, 2026-12-27.
  [
    storeKey("ribola", "011"),
    {
      address: "Petra kresimira IV 33",
      city: "Solin",
      lat: 43.5332738,
      lon: 16.4953709,
    },
  ],
  // Solin: OSM node 2612605239; audit of shared pins, 2026-12-27.
  [
    storeKey("ribola", "020"),
    {
      address: "Kralja Zvonimira 103",
      city: "Solin",
      lat: 43.5376741,
      lon: 16.4909495,
    },
  ],
  // Šibenik: DGU address point; audit of shared pins, 2026-12-27.
  [
    storeKey("djelo_vodice", "02053"),
    {
      address: "TRG DRAGE 2",
      city: "Šibenik",
      lat: 43.7323939,
      lon: 15.8934813,
    },
  ],
  // Šibenik: OSM node 10980629925; audit of shared pins, 2026-12-27.
  [
    storeKey("ribola", "025"),
    {
      address: "Ul.Stjepana Radića 77 a i b",
      city: "Šibenik",
      lat: 43.7329489,
      lon: 15.897192,
    },
  ],
  // Vodice: OSM node 2408629807; audit of shared pins, 2026-12-27.
  [
    storeKey("tisak", "909100"),
    {
      address: "Artina 1",
      city: "Vodice",
      lat: 43.7591642,
      lon: 15.7783217,
    },
  ],
  // Benkovac: DGU address point; audit of shared pins, 2026-12-27.
  [
    storeKey("studenac", "1457"),
    {
      address: "Ulica Kralja Tomislava 2A",
      city: "Benkovac",
      lat: 44.0334164,
      lon: 15.6080819,
    },
  ],
  // Zadar: OSM node 3770565016; audit of shared pins, 2026-12-27.
  [
    storeKey("pivac", "T031"),
    {
      address: "Put Murvice 33",
      city: "Zadar",
      lat: 44.1106358,
      lon: 15.2442942,
    },
  ],
  // Zadar: DGU address point; audit of shared pins, 2026-12-27.
  [
    storeKey("ribola", "094"),
    {
      address: "Ulica Krste Odaka 5 A",
      city: "Zadar",
      lat: 44.1135571,
      lon: 15.2624673,
    },
  ],
  // Starigrad: OSM way 589690419; audit of shared pins, 2026-12-27.
  [
    storeKey("konzum", "1617"),
    {
      address: "Franje Tuđmana 14D",
      city: "Starigrad",
      lat: 44.2882515,
      lon: 15.4468008,
    },
  ],
  // Pula: OSM node 2780136492; audit of shared pins, 2026-12-27.
  [
    storeKey("tisak", "916650"),
    {
      address: "Koparska 64",
      city: "Pula",
      lat: 44.8769408,
      lon: 13.8605564,
    },
  ],
  // Labin: DGU address point; audit of shared pins, 2026-12-27.
  [
    storeKey("plodine", "094"),
    {
      address: "Zelenice 46",
      city: "Labin",
      lat: 45.0961566,
      lon: 14.1158386,
    },
  ],
  // Nedešćina: DGU address point; audit of shared pins, 2026-12-27.
  [
    storeKey("plodine", "020"),
    {
      address: "Strmac 320",
      city: "Nedešćina",
      lat: 45.1201867,
      lon: 14.1200305,
    },
  ],
  // Malinska: OSM way 136706528; audit of shared pins, 2026-12-27.
  [
    storeKey("trgovina-krk", "111001"),
    {
      address: "Dubasljanska 80",
      city: "Malinska",
      lat: 45.1229381,
      lon: 14.5283048,
    },
  ],
  // Slavonski Brod: OSM node 2725731252; audit of shared pins, 2026-12-27.
  [
    storeKey("tisak", "929280"),
    {
      address: "S.Pl.Horvata 38",
      city: "Slavonski Brod",
      lat: 45.1545641,
      lon: 18.0237474,
    },
  ],
  // Lovran: DGU address point; audit of shared pins, 2026-12-27.
  [
    storeKey("trgovina-krk", "111421"),
    {
      address: "Zrtava fasizma bb",
      city: "Lovran",
      lat: 45.2925981,
      lon: 14.2758891,
    },
  ],
  // Lovran: DGU address point; audit of shared pins, 2026-12-27.
  [
    storeKey("trgovina-krk", "111486"),
    {
      address: "Liganj 42, Liganj",
      city: "Lovran",
      lat: 45.2874139,
      lon: 14.2591359,
    },
  ],
  // Rijeka: DGU address point; audit of shared pins, 2026-12-27.
  [
    storeKey("trgovina-krk", "111429"),
    {
      address: "Milutina Baraca 20 A",
      city: "Rijeka",
      lat: 45.3340475,
      lon: 14.4183239,
    },
  ],
  // Rijeka: DGU address point; audit of shared pins, 2026-12-27.
  [
    storeKey("trgovina-krk", "111434"),
    {
      address: "Ulica Udatnoga 10",
      city: "Rijeka",
      lat: 45.3425953,
      lon: 14.3981672,
    },
  ],
  // Rijeka: DGU address point; audit of shared pins, 2026-12-27.
  [
    storeKey("trgovina-krk", "111490"),
    {
      address: "Dure Catti 6",
      city: "Rijeka",
      lat: 45.3440039,
      lon: 14.3644563,
    },
  ],
  // Rijeka: DGU address point; audit of shared pins, 2026-12-27.
  [
    storeKey("trgovina-krk", "111493"),
    {
      address: "Svilno 82 A, Svilno",
      city: "Rijeka",
      lat: 45.3527043,
      lon: 14.4668804,
    },
  ],
  // Opatija: DGU address point; audit of shared pins, 2026-12-27.
  [
    storeKey("trgovina-krk", "111406"),
    {
      address: "Marsala Tita 90",
      city: "Opatija",
      lat: 45.3376083,
      lon: 14.3082161,
    },
  ],
  // Opatija: DGU address point; audit of shared pins, 2026-12-27.
  [
    storeKey("trgovina-krk", "111407"),
    {
      address: "Marsala Tita 82 9",
      city: "Opatija",
      lat: 45.3385879,
      lon: 14.3086747,
    },
  ],
  // Opatija: OSM node 12546728170; audit of shared pins, 2026-12-27.
  [
    storeKey("trgovina-krk", "111488"),
    {
      address: "Ivana Poscica 10",
      city: "Opatija",
      lat: 45.3527625,
      lon: 14.3208841,
    },
  ],
  // Glina: DGU address point; audit of shared pins, 2026-12-27.
  [
    storeKey("pivac", "T188"),
    {
      address: "Stjepana i Antuna Radića 5",
      city: "Glina",
      lat: 45.3386437,
      lon: 16.0900767,
    },
  ],
  // Čavle: DGU address point; audit of shared pins, 2026-12-27.
  [
    storeKey("trgovina-krk", "111436"),
    {
      address: "Cavja 5",
      city: "Čavle",
      lat: 45.3555912,
      lon: 14.485941,
    },
  ],
  // Čavle: DGU address point; audit of shared pins, 2026-12-27.
  [
    storeKey("trgovina-krk", "111447"),
    {
      address: "Rakovo selo 1, Buzdohanj",
      city: "Čavle",
      lat: 45.3531174,
      lon: 14.4827876,
    },
  ],
  // Čavle: DGU address point; audit of shared pins, 2026-12-27.
  [
    storeKey("trgovina-krk", "111451"),
    {
      address: "Cernik 61,Cernik",
      city: "Čavle",
      lat: 45.3503701,
      lon: 14.4950931,
    },
  ],
  // Čavle: DGU address point; audit of shared pins, 2026-12-27.
  [
    storeKey("trgovina-krk", "111457"),
    {
      address: "Ravan 43, Mavrinci",
      city: "Čavle",
      lat: 45.345996,
      lon: 14.4989527,
    },
  ],
  // Čavle: DGU address point; audit of shared pins, 2026-12-27.
  [
    storeKey("trgovina-krk", "111505"),
    {
      address: "Buzdohanj 41",
      city: "Čavle",
      lat: 45.3438722,
      lon: 14.4803752,
    },
  ],
  // Sisak: OSM node 2391778121; audit of shared pins, 2026-12-27.
  [
    storeKey("tisak", "907560"),
    {
      address: "A.I S. Radića 33",
      city: "Sisak",
      lat: 45.4890645,
      lon: 16.3727189,
    },
  ],
  // Osijek: OSM way 73992969; audit of shared pins, 2026-12-27.
  [
    storeKey("tifon", "017T"),
    {
      address: "Svetog Leopolda Bogdana Mandića 50",
      city: "Osijek",
      lat: 45.5499903,
      lon: 18.6680507,
    },
  ],
  // Daruvar: OSM node 9122522945; audit of shared pins, 2026-12-27.
  [
    storeKey("tisak", "902790"),
    {
      address: "Trg Kralja Tomislava 17",
      city: "Daruvar",
      lat: 45.592379,
      lon: 17.2238476,
    },
  ],
  // Čačinci: DGU address point; audit of shared pins, 2026-12-27.
  [
    storeKey("konzum", "0248"),
    {
      address: "Trg Dr. Franje Tuđmana 2",
      city: "Čačinci",
      lat: 45.6004834,
      lon: 17.8673121,
    },
  ],
  // Slatina: OSM node 1342206133; audit of shared pins, 2026-12-27.
  [
    storeKey("ntl", "20206"),
    {
      address: "TRG SV. JOSIPA 2",
      city: "Slatina",
      lat: 45.7023481,
      lon: 17.700467,
    },
  ],
  // Zagreb: OSM way 1385649839; audit of shared pins, 2026-12-27.
  [
    storeKey("tisak", "901770"),
    {
      address: "Savska Cesta 198",
      city: "Zagreb",
      lat: 45.7856709,
      lon: 15.9530398,
    },
  ],
  // Zagreb: OSM node 556059870; audit of shared pins, 2026-12-27.
  [
    storeKey("tisak", "929960"),
    {
      address: "Pakoštanska 5",
      city: "Zagreb",
      lat: 45.789585,
      lon: 15.9293687,
    },
  ],
  // Zagreb: OSM node 10905415711; audit of shared pins, 2026-12-27.
  [
    storeKey("tisak", "927500"),
    {
      address: "Rudeška Cesta 169 A",
      city: "Zagreb",
      lat: 45.7906132,
      lon: 15.9134119,
    },
  ],
  // Zagreb: OSM node 13647307238; audit of shared pins, 2026-12-27.
  [
    storeKey("tisak", "930030"),
    {
      address: "Rudeška Cesta 169A",
      city: "Zagreb",
      lat: 45.7907749,
      lon: 15.913154,
    },
  ],
  // Zagreb: OSM node 6324847996; audit of shared pins, 2026-12-27.
  [
    storeKey("pivac", "T318"),
    {
      address: "Lastovska 38",
      city: "Zagreb",
      lat: 45.7909361,
      lon: 15.9993286,
    },
  ],
  // Zagreb: OSM node 1670880919; audit of shared pins, 2026-12-27.
  [
    storeKey("lidl", "217"),
    {
      address: "Lastovska Ulica 42",
      city: "Zagreb",
      lat: 45.7909654,
      lon: 15.9990704,
    },
  ],
  // Zagreb: OSM way 695750695; audit of shared pins, 2026-12-27.
  [
    storeKey("tisak", "917540"),
    {
      address: "Trešnjevački Trg 2",
      city: "Zagreb",
      lat: 45.7996681,
      lon: 15.9532823,
    },
  ],
  // Zagreb: OSM way 875818617; audit of shared pins, 2026-12-27.
  [
    storeKey("tisak", "920230"),
    {
      address: "Trg Kralja Tomislava 12",
      city: "Zagreb",
      lat: 45.8052947,
      lon: 15.978414,
    },
  ],
  // Zagreb: OSM node 7858404367, the Dubec terminus stop; audit of shared pins, 2026-12-27.
  [
    storeKey("tisak", "930940"),
    {
      address: "Dubrava 240",
      city: "Zagreb",
      lat: 45.8279178,
      lon: 16.0779512,
    },
  ],
  // Virovitica: DGU address point; audit of shared pins, 2026-12-27.
  [
    storeKey("trgovina-krk", "121321"),
    {
      address: "Pejaceviceva 5",
      city: "Virovitica",
      lat: 45.8285177,
      lon: 17.3817275,
    },
  ],
  // Virovitica: DGU address point; audit of shared pins, 2026-12-27.
  [
    storeKey("trgovina-krk", "121324"),
    {
      address: "Osjecka 50",
      city: "Virovitica",
      lat: 45.8212667,
      lon: 17.414358,
    },
  ],
  // Virovitica: DGU address point; audit of shared pins, 2026-12-27.
  [
    storeKey("trgovina-krk", "121328"),
    {
      address: "Strosmajerova 65",
      city: "Virovitica",
      lat: 45.8351449,
      lon: 17.375432,
    },
  ],
  // Zagreb: DGU address point; audit of shared pins, 2026-12-27.
  [
    storeKey("trgovina-krk", "125062"),
    {
      address: "FRATERSCICA 115",
      city: "Zagreb",
      lat: 45.8349808,
      lon: 15.9290804,
    },
  ],
  // Zagreb: DGU address point; audit of shared pins, 2026-12-27.
  [
    storeKey("trgovina-krk", "125073"),
    {
      address: "ERDEDYJEVA 12A",
      city: "Zagreb",
      lat: 45.8067548,
      lon: 15.988113,
    },
  ],
  // Zagreb: DGU address point; audit of shared pins, 2026-12-27.
  [
    storeKey("trgovina-krk", "125107"),
    {
      address: "D. DEZELICA 37",
      city: "Zagreb",
      lat: 45.8104174,
      lon: 15.9643114,
    },
  ],
  // Zagreb: DGU address point; audit of shared pins, 2026-12-27.
  [
    storeKey("trgovina-krk", "125178"),
    {
      address: "Ogrizoviceva 33",
      city: "Zagreb",
      lat: 45.8020391,
      lon: 15.9573872,
    },
  ],
  // Stubičke Toplice: OSM node 4771500058; audit of shared pins, 2026-12-27.
  [
    storeKey("tisak", "919400"),
    {
      address: "Viktora Šipeka 25",
      city: "Stubičke Toplice",
      lat: 45.9773053,
      lon: 15.9330094,
    },
  ],
  // Zabok: OSM way 97906975; audit of shared pins, 2026-12-27.
  [
    storeKey("konzum", "0738"),
    {
      address: "Prilaz Dr. Franje Tuđmana 9A",
      city: "Zabok",
      lat: 46.0182432,
      lon: 15.8940411,
    },
  ],
  // Pregrada: DGU address point; audit of shared pins, 2026-12-27.
  [
    storeKey("trgocentar", "P171"),
    {
      address: "Ulica Janka Leskovara 36-5",
      city: "Pregrada",
      lat: 46.1511842,
      lon: 15.7591223,
    },
  ],
  // Pregrada: DGU address point; audit of shared pins, 2026-12-27.
  [
    storeKey("plodine", "161"),
    {
      address: "Janka Leskovara 12 2",
      city: "Pregrada",
      lat: 46.1571962,
      lon: 15.7541818,
    },
  ],
  // Bjelovar: OSM way 1055248856; audit of shared pins, 2026-12-28.
  [
    storeKey("tisak", "929460"),
    {
      address: "Južna Obilaznica 2A",
      city: "Bjelovar",
      lat: 45.8911143,
      lon: 16.8536061,
    },
  ],
  // Sisak: OSM node 2050264257; audit of shared pins, 2026-12-28.
  [
    storeKey("trgovina-krk", "126004"),
    {
      address: "Kralja Zvonimira 24",
      city: "Sisak",
      lat: 45.4957614,
      lon: 16.3699462,
    },
  ],
  // Kunovec, per NTL's own shop list: DGU Address.2192027028; audit of shared pins, 2026-12-28.
  [
    storeKey("ntl", "34112"),
    {
      address: "Matije Gupca 4",
      city: "Koprivnički Ivanec",
      lat: 46.2012675,
      lon: 16.7764904,
    },
  ],
  // Split: DGU Address.2155860890; audit of shared pins, 2026-12-28.
  [
    storeKey("inovine", "531"),
    {
      address: "Pujanke 24-2",
      city: "Split",
      lat: 43.5167997,
      lon: 16.4729098,
    },
  ],
  // Rovinj: DGU Address.2127013243; audit of shared pins, 2026-12-28.
  [
    storeKey("inovine", "979"),
    {
      address: "Maršala Tita 12 A",
      city: "Rovinj",
      lat: 45.0823988,
      lon: 13.6342819,
    },
  ],
  // Bjelovar: OSM way 917118609; audit of shared pins, 2026-12-28.
  [
    storeKey("lidl", "232"),
    {
      address: "Slavonska Cesta 12",
      city: "Bjelovar",
      lat: 45.8913359,
      lon: 16.8527292,
    },
  ],
  // Podvinje: Tisak's own finder; audit of shared pins, 2026-12-28.
  [
    storeKey("tisak", "907870"),
    {
      address: "Trg Svetog Antuna 4",
      city: "Podvinje",
      lat: 45.190383,
      lon: 18.028461,
    },
  ],
  // Sveta Nedelja: Tisak's own finder; audit of shared pins, 2026-12-28.
  [
    storeKey("tisak", "919830"),
    {
      address: "Rimski Trg 2",
      city: "Sveta Nedelja",
      lat: 45.768661,
      lon: 15.8036099,
    },
  ],
  // Virovitica: Tisak's own finder; audit of shared pins, 2026-12-28.
  [
    storeKey("tisak", "929600"),
    {
      address: "Trg Franje Tuđmana 2",
      city: "Virovitica",
      lat: 45.832774,
      lon: 17.387405,
    },
  ],
  // Split: Tisak's own finder, its street checked in OpenStreetMap; 205 m off before, 2026-12-28.
  [
    storeKey("tisak", "908460"),
    {
      address: "Spinčićeva 1",
      city: "Split",
      lat: 43.50450516,
      lon: 16.45662117,
    },
  ],
  // Novi Marof: Tisak's own finder, its street checked in OpenStreetMap; 210 m off before, 2026-12-28.
  [
    storeKey("tisak", "909900"),
    {
      address: "Zagorska Ulica 9",
      city: "Novi Marof",
      lat: 46.1653595,
      lon: 16.3345242,
    },
  ],
  // Zadar: Tisak's own finder, its street checked in OpenStreetMap; 15783 m off before, 2026-12-28.
  [
    storeKey("tisak", "910820"),
    {
      address: "Jurja Barakovića 6",
      city: "Zadar",
      lat: 44.1143498,
      lon: 15.228953,
    },
  ],
  // Pakrac: Tisak's own finder, its street checked in OpenStreetMap; 760 m off before, 2026-12-28.
  [
    storeKey("tisak", "914260"),
    {
      address: "Bolnička 2",
      city: "Pakrac",
      lat: 45.430625,
      lon: 17.189781,
    },
  ],
  // Koprivnica: Tisak's own finder, its street checked in OpenStreetMap; 190 m off before, 2026-12-28.
  [
    storeKey("tisak", "914920"),
    {
      address: "Zrinski Trg 1",
      city: "Koprivnica",
      lat: 46.163368,
      lon: 16.83004,
    },
  ],
  // Koprivnica: Tisak's own finder, its street checked in OpenStreetMap; 978 m off before, 2026-12-28.
  [
    storeKey("tisak", "915040"),
    {
      address: "Križevačka 31",
      city: "Koprivnica",
      lat: 46.159678,
      lon: 16.820376,
    },
  ],
  // Ogulin: Tisak's own finder, its street checked in OpenStreetMap; 162 m off before, 2026-12-28.
  [
    storeKey("tisak", "915250"),
    {
      address: "Ulica Bernadina Frankopana 2",
      city: "Ogulin",
      lat: 45.266491,
      lon: 15.225218,
    },
  ],
  // Varaždin: Tisak's own finder, its street checked in OpenStreetMap; 157 m off before, 2026-12-28.
  [
    storeKey("tisak", "918830"),
    {
      address: "Miroslava Krleže 1",
      city: "Varaždin",
      lat: 46.2979851,
      lon: 16.3380737,
    },
  ],
  // Đakovo: Tisak's own finder, its street checked in OpenStreetMap; 3924 m off before, 2026-12-28.
  [
    storeKey("tisak", "920830"),
    {
      address: "Ulica Ante Starčevića 1",
      city: "Đakovo",
      lat: 45.3111084,
      lon: 18.41047363,
    },
  ],
  // Varaždin: Tisak's own finder, its street checked in OpenStreetMap; 760 m off before, 2026-12-28.
  [
    storeKey("tisak", "921190"),
    {
      address: "Jalkovečka 1",
      city: "Varaždin",
      lat: 46.297096,
      lon: 16.328033,
    },
  ],
  // Virovitica: Tisak's own finder, its street checked in OpenStreetMap; 313 m off before, 2026-12-28.
  [
    storeKey("tisak", "921580"),
    {
      address: "Trg Bana Josipa Jelačića 1",
      city: "Virovitica",
      lat: 45.8321304,
      lon: 17.3839092,
    },
  ],
  // Split: Tisak's own finder, its street checked in OpenStreetMap; 288 m off before, 2026-12-28.
  [
    storeKey("tisak", "924900"),
    {
      address: "Obala Hrv.Nar. Preporoda 12",
      city: "Split",
      lat: 43.507883,
      lon: 16.438508,
    },
  ],
  // Split: Tisak's own finder, its street checked in OpenStreetMap; 4605 m off before, 2026-12-28.
  [
    storeKey("tisak", "925270"),
    {
      address: "Kralja Zvonimira 87",
      city: "Split",
      lat: 43.53630858,
      lon: 16.49029731,
    },
  ],
  // Zadar: Tisak's own finder, its street checked in OpenStreetMap; 156 m off before, 2026-12-28.
  [
    storeKey("tisak", "926350"),
    {
      address: "Ante Starčevića 3",
      city: "Zadar",
      lat: 44.106843,
      lon: 15.241034,
    },
  ],
  // Novalja: Tisak's own finder, its street checked in OpenStreetMap; 330 m off before, 2026-12-28.
  [
    storeKey("tisak", "926580"),
    {
      address: "Braće Radića 15",
      city: "Novalja",
      lat: 44.557051,
      lon: 14.882423,
    },
  ],
  // Kaštel Štafilić: Tisak's own finder, its street checked in OpenStreetMap; 11739 m off before, 2026-12-28.
  [
    storeKey("tisak", "926640"),
    {
      address: "Cesta Dr Franje Tuđmana 96",
      city: "Kaštel Štafilić",
      lat: 43.536675,
      lon: 16.29945,
    },
  ],
  // Pula: Tisak's own finder, its street checked in OpenStreetMap; 7890 m off before, 2026-12-28.
  [
    storeKey("tisak", "927040"),
    {
      address: "Valturska 75",
      city: "Pula",
      lat: 44.875824,
      lon: 13.865852,
    },
  ],
  // Zagreb: Tisak's own finder, its street checked in OpenStreetMap; 293 m off before, 2026-12-28.
  [
    storeKey("tisak", "927070"),
    {
      address: "Slavonska Avenija 11",
      city: "Zagreb",
      lat: 45.800322,
      lon: 16.042428,
    },
  ],
  // Velika Gorica: Tisak's own finder, its street checked in OpenStreetMap; 3409 m off before, 2026-12-28.
  [
    storeKey("tisak", "927870"),
    {
      address: "Zagrebačka Cesta 19",
      city: "Velika Gorica",
      lat: 45.715425,
      lon: 16.071843,
    },
  ],
  // Zadar: Tisak's own finder, its street checked in OpenStreetMap; 304 m off before, 2026-12-28.
  [
    storeKey("tisak", "929870"),
    {
      address: "Ulica Bleiburških Žrtava 17",
      city: "Zadar",
      lat: 44.1160058,
      lon: 15.2519426,
    },
  ],
  // Petrinja: Tisak's own finder, its street checked in OpenStreetMap; 174 m off before, 2026-12-28.
  [
    storeKey("tisak", "930070"),
    {
      address: "Ulica Sajmište 1",
      city: "Petrinja",
      lat: 45.437358,
      lon: 16.268045,
    },
  ],
  // Tribunj: Tisak's own finder, its street checked in OpenStreetMap; 226 m off before, 2026-12-28.
  [
    storeKey("tisak", "930150"),
    {
      address: "Ribarska Ulica 14A",
      city: "Tribunj",
      lat: 43.75731,
      lon: 15.74309,
    },
  ],
  // Rijeka: Tisak's own finder, its street checked in OpenStreetMap; 158 m off before, 2026-12-28.
  [
    storeKey("tisak", "930390"),
    {
      address: "Zvonimirova 3",
      city: "Rijeka",
      lat: 45.33786946,
      lon: 14.40821115,
    },
  ],
  // Varaždin: Tisak's own finder, its street checked in OpenStreetMap; 1329 m off before, 2026-12-28.
  [
    storeKey("tisak", "930620"),
    {
      address: "Ulica Grada Lipika 15, Donji Kneginec",
      city: "Varaždin",
      lat: 46.26503,
      lon: 16.37511,
    },
  ],
  // Sisak: Tisak's own finder, its street checked in OpenStreetMap; 580 m off before, 2026-12-28.
  [
    storeKey("tisak", "930850"),
    {
      address: "Zagrebačka Ulica 49",
      city: "Sisak",
      lat: 45.49648,
      lon: 16.359134,
    },
  ],
  // Vrbovec: Tisak's own finder, its street checked in OpenStreetMap; 159 m off before, 2026-12-28.
  [
    storeKey("tisak", "930860"),
    {
      address: "Zagrebačka 115",
      city: "Vrbovec",
      lat: 45.88082,
      lon: 16.39827,
    },
  ],
  // Prelog: Tisak's own finder, its street checked in OpenStreetMap; 234 m off before, 2026-12-28.
  [
    storeKey("tisak", "930930"),
    {
      address: "Ulica Franje Glada 13",
      city: "Prelog",
      lat: 46.34174,
      lon: 16.61151,
    },
  ],
  // Vrana: the chain's own finder; 2026-12-28.
  [
    storeKey("bakmaz", "3801"),
    {
      address: "Marina 1",
      city: "Vrana",
      lat: 43.9555262,
      lon: 15.5474406,
    },
  ],
  // Maslenica: the chain's own finder; 2026-12-28.
  [
    storeKey("bakmaz", "5271"),
    {
      address: "Gojka Šuška 35",
      city: "Maslenica",
      lat: 44.2218472,
      lon: 15.5397024,
    },
  ],
  // Turanj: the chain's own finder; 2026-12-28.
  [
    storeKey("bakmaz", "5831"),
    {
      address: "Turanj 33",
      city: "Turanj",
      lat: 43.9688548,
      lon: 15.4087455,
    },
  ],
  // Benkovac: the chain's own finder; 2026-12-28.
  [
    storeKey("bakmaz", "6191"),
    {
      address: "Poljana Zrinskih Frankopana 21",
      city: "Benkovac",
      lat: 44.0316635,
      lon: 15.6157896,
    },
  ],
  // Rokovci: the chain's own finder; 2026-12-28.
  [
    storeKey("boskovic", "54"),
    {
      address: "Vinkovačka 32",
      city: "Rokovci",
      lat: 45.2316508,
      lon: 18.7450132,
    },
  ],
  // Čista Velika: the chain's own finder; 2026-12-28.
  [
    storeKey("djelo", "02022"),
    {
      address: "Čista Velika 1/3",
      city: "Čista Velika",
      lat: 43.8895213,
      lon: 15.7714437,
    },
  ],
  // Karlovac: the chain's own finder; 2026-12-28.
  [
    storeKey("inovine", "409"),
    {
      address: "Trg Dr. Franje Tuđmana bb",
      city: "Karlovac",
      lat: 45.1148371,
      lon: 15.5859892,
    },
  ],
  // Belišće: the chain's own finder; 2026-12-28.
  [
    storeKey("ntl", "20507"),
    {
      address: "K.TOMISLAVA 193",
      city: "Belišće",
      lat: 45.6891793,
      lon: 18.3999324,
    },
  ],
  // Slavonski Brod: the chain's own finder; 2026-12-28.
  [
    storeKey("ntl", "20644"),
    {
      address: "J.Hilisica 65",
      city: "Slavonski Brod",
      lat: 45.1653249,
      lon: 18.03213,
    },
  ],
  // Apatovec: the chain's own finder; 2026-12-28.
  [
    storeKey("robin", "8"),
    {
      address: "Brežanci 4a",
      city: "Apatovec",
      lat: 46.1478198,
      lon: 16.5717978,
    },
  ],
  // Korčula: Tisak's own finder, read from a home connection; 2026-12-28.
  [
    storeKey("tisak", "902230"),
    {
      address: "Porat 2",
      city: "Korčula",
      lat: 42.9588623,
      lon: 17.1351746,
    },
  ],
  // Vela Luka: Tisak's own finder, read from a home connection; 2026-12-28.
  [
    storeKey("tisak", "902250"),
    {
      address: "Obala 3",
      city: "Vela Luka",
      lat: 42.9614176,
      lon: 16.7162109,
    },
  ],
  // Križevci: Tisak's own finder, read from a home connection; 2026-12-28.
  [
    storeKey("tisak", "902770"),
    {
      address: "Ivana Z. Dijankovečkog 3",
      city: "Križevci",
      lat: 46.0249557,
      lon: 16.5456982,
    },
  ],
  // Duga Resa: Tisak's own finder, read from a home connection; 2026-12-28.
  [
    storeKey("tisak", "903510"),
    {
      address: "Josipa Jeruzalema 2",
      city: "Duga Resa",
      lat: 45.450834,
      lon: 15.499654,
    },
  ],
  // Našice: Tisak's own finder, read from a home connection; 2026-12-28.
  [
    storeKey("tisak", "904890"),
    {
      address: "Pejačevićev Trg 12",
      city: "Našice",
      lat: 45.49051,
      lon: 18.09243,
    },
  ],
  // Našice: Tisak's own finder, read from a home connection; 2026-12-28.
  [
    storeKey("tisak", "904910"),
    {
      address: "Pejačevićev Trg 3",
      city: "Našice",
      lat: 45.49052,
      lon: 18.09402,
    },
  ],
  // Našice: Tisak's own finder, read from a home connection; 2026-12-28.
  [
    storeKey("tisak", "904960"),
    {
      address: "Bana Jelačića 23",
      city: "Našice",
      lat: 45.48927,
      lon: 18.09798,
    },
  ],
  // Čepin: Tisak's own finder, read from a home connection; 2026-12-28.
  [
    storeKey("tisak", "905730"),
    {
      address: "Kralja Tomislava 1",
      city: "Čepin",
      lat: 45.523525,
      lon: 18.576869,
    },
  ],
  // Belišće: Tisak's own finder, read from a home connection; 2026-12-28.
  [
    storeKey("tisak", "905790"),
    {
      address: "Vijenac S.H. Gutmanna 13",
      city: "Belišće",
      lat: 45.6856117,
      lon: 18.4081039,
    },
  ],
  // Rijeka: Tisak's own finder, read from a home connection; 2026-12-28.
  [
    storeKey("tisak", "906730"),
    {
      address: "Fiorella La Guardia 24",
      city: "Rijeka",
      lat: 45.330569,
      lon: 14.434345,
    },
  ],
  // Petrinja: Tisak's own finder, read from a home connection; 2026-12-28.
  [
    storeKey("tisak", "907640"),
    {
      address: "Strossmayerovo Šetalište 1",
      city: "Petrinja",
      lat: 45.4421387,
      lon: 16.276123,
    },
  ],
  // Trogir: Tisak's own finder, read from a home connection; 2026-12-28.
  [
    storeKey("tisak", "908750"),
    {
      address: "Ulica Hrvatskih Mučenika Bb",
      city: "Trogir",
      lat: 43.517782,
      lon: 16.250325,
    },
  ],
  // Vinkovci: Tisak's own finder, read from a home connection; 2026-12-28.
  [
    storeKey("tisak", "910170"),
    {
      address: "Trg K. Tomislava-A. Starčevića",
      city: "Vinkovci",
      lat: 45.299867,
      lon: 18.802896,
    },
  ],
  // Zadar: Tisak's own finder, read from a home connection; 2026-12-28.
  [
    storeKey("tisak", "910980"),
    {
      address: "Antuna Gustava Matoša 1",
      city: "Zadar",
      lat: 44.1315346,
      lon: 15.2108126,
    },
  ],
  // Kneževi Vinogradi: Tisak's own finder, read from a home connection; 2026-12-28.
  [
    storeKey("tisak", "911810"),
    {
      address: "Glavna 10",
      city: "Kneževi Vinogradi",
      lat: 45.749757,
      lon: 18.733192,
    },
  ],
  // Vukovar: Tisak's own finder, read from a home connection; 2026-12-28.
  [
    storeKey("tisak", "913090"),
    {
      address: "Hr. Zrakoplovstva-K. Zvonimira",
      city: "Vukovar",
      lat: 45.376612,
      lon: 18.957854,
    },
  ],
  // Cavtat: Tisak's own finder, read from a home connection; 2026-12-28.
  [
    storeKey("tisak", "913400"),
    {
      address: "Magistrala 66",
      city: "Cavtat",
      lat: 42.5773682,
      lon: 18.2387777,
    },
  ],
  // Gospić: Tisak's own finder, read from a home connection; 2026-12-28.
  [
    storeKey("tisak", "915260"),
    {
      address: "Smiljanska Bb",
      city: "Gospić",
      lat: 44.548828,
      lon: 15.368598,
    },
  ],
  // Žminj: Tisak's own finder, read from a home connection; 2026-12-28.
  [
    storeKey("tisak", "916990"),
    {
      address: "9. Rujna 1",
      city: "Žminj",
      lat: 45.143907,
      lon: 13.909891,
    },
  ],
  // Mlini: Tisak's own finder, read from a home connection; 2026-12-28.
  [
    storeKey("tisak", "917150"),
    {
      address: "Gornja Čibača 8",
      city: "Mlini",
      lat: 42.6306396,
      lon: 18.1652771,
    },
  ],
  // Đakovo: Tisak's own finder, read from a home connection; 2026-12-28.
  [
    storeKey("tisak", "917480"),
    {
      address: "Ulica Kralja Tomislava 1",
      city: "Đakovo",
      lat: 45.309989,
      lon: 18.410218,
    },
  ],
  // Zagreb: Tisak's own finder, read from a home connection; 2026-12-28.
  [
    storeKey("tisak", "920280"),
    {
      address: "Grgura Ninskog Bb",
      city: "Zagreb",
      lat: 45.8036995,
      lon: 15.977479,
    },
  ],
  // Zagreb: Tisak's own finder, read from a home connection; 2026-12-28.
  [
    storeKey("tisak", "920290"),
    {
      address: "Grgura Ninskog Bb",
      city: "Zagreb",
      lat: 45.8037186,
      lon: 15.9774189,
    },
  ],
  // Zabok: Tisak's own finder, read from a home connection; 2026-12-28.
  [
    storeKey("tisak", "920540"),
    {
      address: "Bračak Bb",
      city: "Zabok",
      lat: 46.0177765,
      lon: 15.9389324,
    },
  ],
  // Vukovar: Tisak's own finder, read from a home connection; 2026-12-28.
  [
    storeKey("tisak", "920720"),
    {
      address: "Županijska 54",
      city: "Vukovar",
      lat: 45.358134,
      lon: 18.995045,
    },
  ],
  // Gospić: Tisak's own finder, read from a home connection; 2026-12-28.
  [
    storeKey("tisak", "921930"),
    {
      address: "Ulica 118 Brigade Hrvatske Vojske",
      city: "Gospić",
      lat: 44.543479,
      lon: 15.378285,
    },
  ],
  // Vela Luka: Tisak's own finder, read from a home connection; 2026-12-28.
  [
    storeKey("tisak", "924590"),
    {
      address: "Obala 2",
      city: "Vela Luka",
      lat: 42.962679,
      lon: 16.7174418,
    },
  ],
  // Supetar: Tisak's own finder, read from a home connection; 2026-12-28.
  [
    storeKey("tisak", "925740"),
    {
      address: "Ulica Hrv. Velikana 3",
      city: "Supetar",
      lat: 43.384998,
      lon: 16.556677,
    },
  ],
  // Milna: Tisak's own finder, read from a home connection; 2026-12-28.
  [
    storeKey("tisak", "925780"),
    {
      address: "Riva Bb",
      city: "Milna",
      lat: 43.326295,
      lon: 16.449091,
    },
  ],
  // Jelsa: Tisak's own finder, read from a home connection; 2026-12-28.
  [
    storeKey("tisak", "925930"),
    {
      address: "Jelsa Ulaz 4",
      city: "Jelsa",
      lat: 43.1620819,
      lon: 16.6910115,
    },
  ],
  // Vodice: Tisak's own finder, read from a home connection; 2026-12-28.
  [
    storeKey("tisak", "926190"),
    {
      address: "Herfordska 26",
      city: "Vodice",
      lat: 43.758431,
      lon: 15.776492,
    },
  ],
  // Rovinj: Tisak's own finder, read from a home connection; 2026-12-28.
  [
    storeKey("tisak", "926770"),
    {
      address: "Carrera 69",
      city: "Rovinj",
      lat: 45.081002,
      lon: 13.638082,
    },
  ],
  // Velika Gorica: Tisak's own finder, read from a home connection; 2026-12-28.
  [
    storeKey("tisak", "926880"),
    {
      address: "Trg K.P.Krešomira Iv",
      city: "Velika Gorica",
      lat: 45.711257,
      lon: 16.076802,
    },
  ],
  // Umag: Tisak's own finder, read from a home connection; 2026-12-28.
  [
    storeKey("tisak", "927880"),
    {
      address: "Novigradska Bb",
      city: "Umag",
      lat: 45.423359,
      lon: 13.527187,
    },
  ],
  // Fažana: Tisak's own finder, read from a home connection; 2026-12-28.
  [
    storeKey("tisak", "927910"),
    {
      address: "Vradimira Gortana Bb",
      city: "Fažana",
      lat: 44.925859,
      lon: 13.804729,
    },
  ],
  // Pula: Tisak's own finder, read from a home connection; 2026-12-28.
  [
    storeKey("tisak", "928380"),
    {
      address: "Giardini Bb",
      city: "Pula",
      lat: 44.868883,
      lon: 13.848182,
    },
  ],
  // Pula: Tisak's own finder, read from a home connection; 2026-12-28.
  [
    storeKey("tisak", "928440"),
    {
      address: "Santorieva Bb",
      city: "Pula",
      lat: 44.866825,
      lon: 13.858234,
    },
  ],
  // Pula: Tisak's own finder, read from a home connection; 2026-12-28.
  [
    storeKey("tisak", "928460"),
    {
      address: "Giardini Bb",
      city: "Pula",
      lat: 44.86962,
      lon: 13.848355,
    },
  ],
  // Ivankovo: Tisak's own finder, read from a home connection; 2026-12-28.
  [
    storeKey("tisak", "928680"),
    {
      address: "Bošnjaci Bb",
      city: "Ivankovo",
      lat: 45.288589,
      lon: 18.68434,
    },
  ],
  // Zadar: Tisak's own finder, read from a home connection; 2026-12-28.
  [
    storeKey("tisak", "928830"),
    {
      address: "A.Starčevića",
      city: "Zadar",
      lat: 44.10797,
      lon: 15.243905,
    },
  ],
  // Zadar: Tisak's own finder, read from a home connection; 2026-12-28.
  [
    storeKey("tisak", "928930"),
    {
      address: "Liburnska Obala",
      city: "Zadar",
      lat: 44.1176333,
      lon: 15.22575,
    },
  ],
  // Kastav: Tisak's own finder, read from a home connection; 2026-12-28.
  [
    storeKey("tisak", "929210"),
    {
      address: "Juričići 61",
      city: "Kastav",
      lat: 45.368581,
      lon: 14.351201,
    },
  ],
  // Čakovec: Tisak's own finder, read from a home connection; 2026-12-28.
  [
    storeKey("tisak", "929920"),
    {
      address: "Stjepana Radića Bb",
      city: "Čakovec",
      lat: 46.388772,
      lon: 16.444957,
    },
  ],
  // Vodice: Tisak's own finder, read from a home connection; 2026-12-28.
  [
    storeKey("tisak", "930490"),
    {
      address: "Obala Vladimira Nazora Bb",
      city: "Vodice",
      lat: 43.755656,
      lon: 15.774291,
    },
  ],
  // Petrinja: Tisak's own finder, read from a home connection; 2026-12-28.
  [
    storeKey("tisak", "930820"),
    {
      address: "Vinogradi Iv Bb",
      city: "Petrinja",
      lat: 45.435211,
      lon: 16.258826,
    },
  ],
  // Sošići: coordinates confirmed by Coral Croatia by email, 2026-12-28.
  [
    storeKey("shell", "111025"),
    {
      address: "Okreti 1A",
      city: "Sošići",
      lat: 45.113525,
      lon: 13.807369,
    },
  ],
  // Ninski Stanovi: point checked against the shop on the chain site, a listing or street view; 2026-12-29.
  [
    storeKey("bakmaz", "5491"),
    {
      address: "Ninski Stanovi 16",
      city: "Ninski Stanovi",
      lat: 44.2185947,
      lon: 15.2178535,
    },
  ],
  // Debeljak: point checked against the shop on the chain site, a listing or street view; 2026-12-29.
  [
    storeKey("bakmaz", "6141"),
    {
      address: "Debeljak 93/a",
      city: "Debeljak",
      lat: 44.0467805,
      lon: 15.3638265,
    },
  ],
  // Gorica: point checked against the shop on the chain site, a listing or street view; 2026-12-29.
  [
    storeKey("bakmaz", "6161"),
    {
      address: "Gorica 54",
      city: "Gorica",
      lat: 44.0404914,
      lon: 15.4149594,
    },
  ],
  // Gorica: register point, shop confirmed on the chain site, a listing or street view; 2026-12-29.
  [
    storeKey("bakmaz", "6351"),
    {
      address: "Gorica 32",
      city: "Gorica",
      lat: 44.0403294,
      lon: 15.4130994,
    },
  ],
  // Podgorač: register point, shop confirmed on the chain site, a listing or street view; 2026-12-29.
  [
    storeKey("boskovic", "81"),
    {
      address: "J. J. Strossmayera 48",
      city: "Podgorač",
      lat: 45.4523544,
      lon: 18.2232978,
    },
  ],
  // Nuštar: register point, shop confirmed on the chain site, a listing or street view; 2026-12-29.
  [
    storeKey("boskovic", "94"),
    {
      address: "Bana Jelačića 35/1",
      city: "Nuštar",
      lat: 45.330381,
      lon: 18.8432209,
    },
  ],
  // Šibenik: point checked against the shop on the chain site, a listing or street view; 2026-12-29.
  [
    storeKey("djelo_vodice", "02026"),
    {
      address: "OBALA DR.FRANE TUĐMANA 2A",
      city: "Šibenik",
      lat: 43.7335046,
      lon: 15.8920349,
    },
  ],
  // Šibenik: point checked against the shop on the chain site, a listing or street view; 2026-12-29.
  [
    storeKey("djelo_vodice", "02038"),
    {
      address: "STJEPANA RADIĆA 6A",
      city: "Šibenik",
      lat: 43.7325236,
      lon: 15.8975258,
    },
  ],
  // Primošten: register point, shop confirmed on the chain site, a listing or street view; 2026-12-29.
  [
    storeKey("djelo_vodice", "02078"),
    {
      address: "BRATSKI DOLAC 3C",
      city: "Primošten",
      lat: 43.5860207,
      lon: 16.0130156,
    },
  ],
  // Sisak: point checked against the shop on the chain site, a listing or street view; 2026-12-29.
  [
    storeKey("gavranovic", "463"),
    {
      address: "Matije Gupca bb",
      city: "Sisak",
      lat: 45.4891001,
      lon: 16.3779823,
    },
  ],
  // Sisak: point checked against the shop on the chain site, a listing or street view; 2026-12-29.
  [
    storeKey("gavranovic", "464"),
    {
      address: "Marijana Celjaka bb",
      city: "Sisak",
      lat: 45.4978187,
      lon: 16.3741229,
    },
  ],
  // Zagreb: point checked against the shop on the chain site, a listing or street view; 2026-12-29.
  [
    storeKey("inovine", "624"),
    {
      address: "Držićeva-Vukovarska bb",
      city: "Zagreb",
      lat: 45.800707,
      lon: 15.9952903,
    },
  ],
  // Magadenovac: point checked against the shop on the chain site, a listing or street view; 2026-12-29.
  [
    storeKey("ntl", "20561"),
    {
      address: "K.ZVONIMIRA 0, Kucanci",
      city: "Magadenovac",
      lat: 45.656604,
      lon: 18.134285,
    },
  ],
  // Radoboj: register point, shop confirmed on the chain site, a listing or street view; 2026-12-29.
  [
    storeKey("studenac", "1389"),
    {
      address: "Radoboj 13",
      city: "Radoboj",
      lat: 46.165668,
      lon: 15.9215517,
    },
  ],
  // Pazenatički: register point, shop confirmed on the chain site, a listing or street view; 2026-12-29.
  [
    storeKey("studenac", "1591"),
    {
      address: "Gradski Trg 6 S.Lovreč",
      city: "Pazenatički",
      lat: 45.1762743,
      lon: 13.7426856,
    },
  ],
  // Janjina: point checked against the shop on the chain site, a listing or street view; 2026-12-29.
  [
    storeKey("studenac", "T288"),
    {
      address: "Janjina 52",
      city: "Janjina",
      lat: 42.9249193,
      lon: 17.4303242,
    },
  ],
  // Čakovec: register point, shop confirmed on the chain site, a listing or street view; 2026-12-29.
  [
    storeKey("trgovina-krk", "121503"),
    {
      address: "Zrinskih 26 , Stefanec",
      city: "Čakovec",
      lat: 46.3735804,
      lon: 16.4944733,
    },
  ],
  // Našice: register point, shop confirmed on the chain site, a listing or street view; 2026-12-29.
  [
    storeKey("trgovina-krk", "126275"),
    {
      address: "Brace Radic 18",
      city: "Našice",
      lat: 45.4909775,
      lon: 18.0965005,
    },
  ],
  // Pleternica: register point, shop confirmed on the chain site, a listing or street view; 2026-12-29.
  [
    storeKey("trgovina-krk", "126302"),
    {
      address: "Brodski Drenovac 59",
      city: "Pleternica",
      lat: 45.2155853,
      lon: 17.7372646,
    },
  ],
  // Pleternica: register point, shop confirmed on the chain site, a listing or street view; 2026-12-29.
  [
    storeKey("trgovina-krk", "126304"),
    {
      address: "Ratkovica 9",
      city: "Pleternica",
      lat: 45.2305162,
      lon: 17.7303744,
    },
  ],
  // Novi Marof: register point, shop confirmed on the chain site, a listing or street view; 2026-12-29.
  [
    storeKey("trgovina-krk", "126386"),
    {
      address: "Presecno138B",
      city: "Novi Marof",
      lat: 46.2001992,
      lon: 16.3448348,
    },
  ],
  // Sveti Ivan Žabno: register point, shop confirmed on the chain site, a listing or street view; 2026-12-29.
  [
    storeKey("trgovina-krk", "126398"),
    {
      address: "Sveti Ivan Zabno 86",
      city: "Sveti Ivan Žabno",
      lat: 45.9465564,
      lon: 16.6206929,
    },
  ],
]);

/** The override's point, when it passes the same checks as every source. */
export function usableOverride(
  overrides: Map<string, IPinOverride>,
  key: string,
  location: { address: string | null; city: string | null },
): { lat: number; lon: number } | null {
  const override = overrides.get(key);

  if (!override) return null;
  if (
    override.address !== undefined &&
    cleanUpstreamAddress(override.address) !==
      cleanUpstreamAddress(location.address)
  )
    return null;
  if (
    override.city !== undefined &&
    normalizeCity(override.city) !== normalizeCity(location.city)
  )
    return null;
  return sanitizeCoordinates(override.lat, override.lon);
}
