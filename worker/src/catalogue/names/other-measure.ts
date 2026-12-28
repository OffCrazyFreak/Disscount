/** A number with a unit as a chain's name writes it, both in capitals. */
export interface IStatedMeasure {
  number: string;
  unit: string;
  before: string;
  after: string;
}

// Only goods sold by length have a size in metres; "DIN 934 M 8", "ČARAPE 12-24M" and "OKVIR 2M" name a thread, an age and a width.
const LENGTH_GOODS =
  /(?<!\p{L})(?:KABE?L|KAB(?!\p{L})|KABLOV|CABLE|TRAK|TAPE|SELOTEJP|FOLI|ALUFOLI|CRIJ|ZAVOJ|BRTV|LANČIĆ|ROLIC|LED(?!\p{L})|LAMPIC|ŽARULJIC|METAR|MJERN|PAPIR|ALUFIX|NIT(?!\p{L})|FADEN|NAEHFADEN|KONAC|KONCI|GIRLAND|GRILAND|UŽE|UZE(?!\p{L})|KONOP|SAJL|PRODU[ŽZ]|PROD\.|CIJEV|MRE[ŽZ]|[ŽZ]IC[AE]|VRPC|FLA[KX]S?(?!\p{L})|[ŠS]PAG|LANAC|VODILIC|FLEXI|LAJSN|NAJLON|KREP|PLETIVO|IZOLIR|BUŽIR|ROLA|LASTI[KŠ]|LAŠTIK|ELASTIČN|CELOFAN|ŠTRIK|HDMI|USB|SCART|UTP|TUNJ|FLUOROCARBON|RAFIJ|TEFLON|FLASTER|HAN[SZ]APLAST|PRIJANJAJUĆ|PRIANJAJUĆ|RUKAV|(?:NEO)?PROFIL|PROF\.|LETV|GURTN|ALU(?!\p{L})|FOL(?!\p{L})|STOLNJAK|NADSTOLNJAK|POVODAC|PROSTIRK|TKANIN|VUNA|STRETCH|SAMOLJEP|KOREKTOR|RUBNJAK|KANALIC|PAP\. ZA PEČ)/u;
const LONGEST_ROLL = 5_000;

// The grams of a towel, sheet or shirt weigh a square metre of its cloth.
const TEXTILE =
  /^[^\p{L}]*(?:\d+\p{L} )?(?:RUČNI[KC]I?|JASTUK|POPLUN|JORGAN|POSTELJIN\p{L}*|DEK[AE]|MAJIC\p{L}*|PLAHT\p{L}*|PREKRIVAČ\p{L}*|NADMADRAC)(?!\p{L})/u;
const CLOTHING =
  /^[^\p{L}]*(?:MAJIC|GAĆ|HALJIN|ČARAP|HULAH|TAJIC|HLAČ|POTKOŠULJ|PIDŽAM)/u;
// Scales, trolleys and brackets state the weight they take.
const LOAD =
  /^[^\p{L}]*(?:VAG[AE]|KOLICA|NOSAČ\p{L}*|LJESTV\p{L}*|DRŽAČ\p{L}*|POLIC[AE]|DIZALIC\p{L}*|STALAK|KUK[AE])(?!\p{L})|NOSIVOST/u;
// "L" beside paper counts sheets ("listova"), and beside fairy lights lamps; a notebook's grams weigh a square metre.
const NOTEBOOK =
  /BILJ(?:E[ŽZ]NIC|\.(?=\s?[AB]\d))|BOJANK|PISANK|CRTANK|KOLEGIJ|ROKOVN|(?<!\p{L})(?:TEKA(?!\p{L})|BLOK ZA|AKVAREL BLOK|FLIPCHART)|^[^\p{L}]*NOTES/u;
const COUNTED =
  /(?<!\p{L})(?:BLOK(?!\p{L})|LAMP(?!\p{L})|UBRUS|SALVET)|TOA\p{L}*\.?\s*PAP/u;

const RANGE_START = /(?<!\d\p{L}{0,2})(?<!\d[.,])(\d+(?:[.,]\d+)?)\s?-\s?$/u;
const WIDEST_RANGE = 6;

function endsRange(before: string, upper: number): boolean {
  const start = RANGE_START.exec(before)?.[1];
  if (!start) return false;

  // "USB 2.0 - 3 M" and "0.0 - 0.33 L" name a version and the alcohol before the size.
  const isVersion =
    /^\d\.0$/.test(start) && (start === "0.0" || upper % 1 === 0);
  if (isVersion) return false;

  const lower = Number(start.replace(",", "."));

  return lower < upper && (lower === 0 || upper <= lower * WIDEST_RANGE);
}

/** Whether the number says something else than how much the pack holds, such as a load, an age or an article code. */
export function isOtherMeasure({
  number,
  unit,
  before,
  after,
}: IStatedMeasure): boolean {
  const amount = Number(number.replace(",", "."));
  const text = `${before}${number}${unit}${after}`;
  const isWhole = /^\d+$/.test(number);

  if (endsRange(before, amount) || /^0\d+$/.test(number)) return true;

  switch (unit) {
    case "M":
      // Lidl's unit column states a bare "15 m", with no product to judge by.
      return (
        /\p{L}/u.test(before + after) &&
        (!LENGTH_GOODS.test(text) || amount > LONGEST_ROLL)
      );
    case "G":
    case "GR":
      return (
        TEXTILE.test(text) ||
        NOTEBOOK.test(text) ||
        (/^\d{5,}$/.test(number) && amount % 100 > 0)
      );
    case "KG":
      return LOAD.test(text) || TEXTILE.test(text);
    case "L":
      return (
        CLOTHING.test(text) ||
        /^\s?\/\s?(?:H|S|M|MIN|X+L)(?!\p{L})/u.test(after) ||
        (isWhole &&
          (NOTEBOOK.test(text) ||
            COUNTED.test(text) ||
            /(?<!\p{L})(?:ART|N)\.?\s?$/u.test(before)))
      );
    default:
      return false;
  }
}
