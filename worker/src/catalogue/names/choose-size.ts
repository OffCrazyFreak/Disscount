import {
  sizeFromColumns,
  unitPriceIsPerPack,
  type IColumns,
} from "./column-size.js";
import { hasPairCount } from "./pair-count.js";
import {
  containerCapacity,
  packCount,
  readPackSize,
  sizeFromQuantity,
  sizeInBase,
  type ISize,
} from "./size.js";

export type SizeSource = "name" | "quantity" | "unit_price" | "none";

export interface IChainProductText extends IColumns {
  name: string;
  barcode?: string | null;
  unitPriceSize: number | null;
}

// Name and unit price sizes agree within 3% for 91.7% of products (issue #871 research, 2026-12-13).
const AGREEMENT = 0.03;

export function agrees(size: ISize, implied: number): boolean {
  return Math.abs(size.amount - implied) / implied <= AGREEMENT;
}

/** The name's size, else the quantity column's; the chain's unit price picks between them and fills in when both fail. */
export function chooseSize(product: IChainProductText): {
  size: ISize | null;
  source: SizeSource;
} {
  const result = selectSize(product);
  if (
    (result.size?.unit === "kg" || result.size?.unit === "l") &&
    isWeighingScale(product.name)
  )
    return { size: null, source: "none" };
  // A glass can be sold in pieces even when both the title and quantity give its capacity.
  if (
    result.size?.unit === "l" &&
    (containerCapacity(product.name) || emptyPackaging(product))
  )
    return { size: null, source: "none" };
  if (
    result.size?.unit === "kom" &&
    (hasPairCount(product.name) || partsOfOneVessel(product.name, result.size))
  )
    return { size: null, source: "none" };
  if (
    result.size?.unit === "kg" &&
    implausibleWeight(product.name.toLocaleUpperCase("hr"), result.size.amount)
  )
    return { size: null, source: "none" };
  return result;
}

// A "3/1" shaker has three parts, and a sprayer's quantity column counts something else.
function partsOfOneVessel(name: string, size: ISize) {
  return (
    size.amount > 1 &&
    /SHAKER|PRSKALICA/iu.test(name) &&
    // Without a volume, "prskalica" is a sparkler sold in packs.
    /\d\s*(?:ML|CL|L)(?!\p{L})/iu.test(name) &&
    !/\d\s*(?:KOM|[X×*]\s*\d)/iu.test(name)
  );
}

// A trailing "vaga" on loose produce means sold by weight.
function isWeighingScale(name: string) {
  if (!/(?<!\p{L})VAGA(?!\p{L})/iu.test(name)) return false;
  return /(?:^GT\s+VAGA|^KUH\.\s*VAGA|VAGA\s+KUH(?:\.|INJ)|KUHINJ|OSOBNA|DIG(?:IT)?\.|DIGITAL|D[ŽZ]EPNA|MEHANI[ČC]KA|OVJESNA|PAMETNA|PODNA|VAGA\s+(?:KS|PS)[-\d])/iu.test(
    name,
  );
}

// A carrier tag on a drink is not enough to identify a deposit.
function emptyPackaging({ chain, name, barcode }: IChainProductText) {
  const title = name.trim().toLocaleUpperCase("hr");
  switch (chain) {
    case "plodine":
      return /^(?:DEPOZIT\s+(?:GAJBA|BOCA|PVC)|DEP\.\s*GAJBA)\b/.test(title);
    case "boso":
      return /^AMBAL\.?\s+GAJBA\b/.test(title);
    case "ktc":
      return title === "GAJBA STUDENAC 0.25L POV.";
    case "vrutak":
      return (
        title === "NOSILJKA 1,00L STUDENAC" || title === "NOSILJKA 0,50L STIEGL"
      );
    case "mueller":
      return (
        barcode === "4002942653036" && title === "SEIFENSPENDER 250ML FLOW BLAU"
      );
    default:
      return false;
  }
}

function selectSize(product: IChainProductText): {
  size: ISize | null;
  source: SizeSource;
} {
  const name = product.name.toLocaleUpperCase("hr");
  const reviewed = reviewedSize(product, name);
  if (reviewed) return reviewed;
  const stated = readPackSize(product.name);
  if (stated === "ambiguous") return { size: null, source: "none" };
  const quantity = sizeFromColumns(product);
  return (
    suspectMeasure(product, name, stated) ??
    retailerMeasure(product, name, stated, quantity) ??
    packMeasure(product, name, stated, quantity) ??
    priceCheckedMeasure(product, stated, quantity)
  );
}

type Selection = ReturnType<typeof chooseSize>;

/** Compare the store title with a selected quote after applying verified unit corrections. */
export function titleMeasure(product: IChainProductText): ISize | null {
  const stated = readPackSize(product.name);
  if (!stated || stated === "ambiguous") return null;
  const correction = suspectMeasure(
    product,
    product.name.toLocaleUpperCase("hr"),
    stated,
  );
  return correction ? correction.size : stated;
}

function suspectMeasure(
  product: IChainProductText,
  name: string,
  stated: ISize | null,
): Selection | undefined {
  const unknown = { size: null, source: "none" } as const;

  // Retailers can repeat the same erroneous weight in all three fields.
  if (/^AGROTEKSTIL\b/.test(name) && /\d\s*[X×]\s*\d+\s*M\b/.test(name))
    return unknown;
  if (stated?.unit !== "kg" || !implausibleWeight(name, stated.amount)) return;
  if (stated.amount > 100) return unknown;
  return correctedBakeryWeight(product, stated.amount) ?? unknown;
}

function implausibleWeight(name: string, amount: number) {
  return (
    (amount > 100 && /^ŠUNKA\b/.test(name)) ||
    (amount < 0.001 && /BAGET|JASTU[ČC]I[ĆC] SA SIROM|^KRUH\b/.test(name))
  );
}

function correctedBakeryWeight(
  product: IChainProductText,
  grams: number,
): Selection | undefined {
  const size: ISize = { amount: grams * 1000, unit: "kg" };
  const implied = product.unitPriceSize;
  if (implied && unitPriceIsPerPack(product.chain) && agrees(size, implied))
    return { size, source: "unit_price" };
}

function retailerMeasure(
  product: IChainProductText,
  name: string,
  stated: ISize | null,
  quantity: ISize | null,
): Selection | undefined {
  if (
    stated &&
    repeatsAmountAsPieces(product.chain, stated, quantity) &&
    /VINO|GRAŠEVINA|VRANAC|SOK |PFANNER|BRAŠNO/.test(name)
  )
    return { size: stated, source: "name" };
  if (
    product.chain === "plodine" &&
    stated?.unit === "kg" &&
    /^CAJ .* (30|40) G TEA ADORO$/.test(name)
  )
    return { size: stated, source: "name" };
}

function packMeasure(
  product: IChainProductText,
  name: string,
  stated: ISize | null,
  quantity: ISize | null,
): Selection | undefined {
  if (!stated) return;
  if (pricedByItem(stated, name, product.unitPriceSize))
    return { size: stated, source: "name" };
  if (stated.unit !== "kom") return;
  return slashPack(name, stated.amount, quantity, product.unit);
}

function pricedByItem(stated: ISize, name: string, implied: number | null) {
  if (stated.unit === "m" || !implied) return false;
  const count = packCount(name);
  return (
    count > 1 &&
    agrees({ amount: stated.amount / count, unit: stated.unit }, implied)
  );
}

function slashPack(
  name: string,
  amount: number,
  quantity: ISize | null,
  unit: string | null,
): Selection | undefined {
  if (
    quantity?.unit === "l" &&
    quantity.amount === amount &&
    /\d\s*\/\s*1\b/.test(name) &&
    /\b(?:VINO|VRANAC|OCAT|ULJE)\b/.test(name)
  )
    return { size: quantity, source: "quantity" };
  if (
    amount === 25 &&
    unit?.toLowerCase() === "kg" &&
    /^ŠEĆER (?:TEREOS )?BIJ\.KRISTAL 25\/1$/.test(name)
  )
    return { size: { amount: 25, unit: "kg" }, source: "name" };
}

function priceCheckedMeasure(
  product: IChainProductText,
  stated: ISize | null,
  quantity: ISize | null,
): Selection {
  const candidates: [ISize | null, SizeSource][] = [
    [stated, "name"],
    [quantity, "quantity"],
  ];
  const implied = unitPriceIsPerPack(product.chain)
    ? product.unitPriceSize
    : null;

  if (implied && implied > 0) {
    // Equal amounts can differ in unit (a 20 l bag sold as 20 pieces), so the unit column's own unit wins a tie.
    const column = sizeFromQuantity("1", product.unit)?.unit;
    const agreeing =
      candidates.find(
        ([size]) => size && agrees(size, implied) && size.unit === column,
      ) ?? candidates.find(([size]) => size && agrees(size, implied));
    if (agreeing) return { size: agreeing[0], source: agreeing[1] };

    const own = sizeInBase(implied, product.unit);
    if (own) return { size: own, source: "unit_price" };
  }

  const first = candidates.find(([size]) => size);

  return first
    ? { size: first[0], source: first[1] }
    : { size: null, source: "none" };
}

function reviewedSize(
  product: IChainProductText,
  name: string,
): Selection | undefined {
  if (
    product.barcode === "3856020236410" &&
    (name === "JUHA GOVEĐA S TJ. 65 G XXL" ||
      name === "GOVEĐA JUHA S TJ. 65G 3PAK, PODRAVKA")
  )
    return { size: { amount: 0.195, unit: "kg" }, source: "name" };
  if (product.chain === "zabac" && name === "COCA COLA ZERO 0,33ML LIM")
    return { size: { amount: 0.33, unit: "l" }, source: "name" };
}

function repeatsAmountAsPieces(
  chain: string,
  stated: ISize,
  quantity: ISize | null,
) {
  return (
    (chain === "pivac" || chain === "kaufland") &&
    (stated.unit === "kg" || stated.unit === "l") &&
    quantity?.unit === "kom" &&
    stated.amount === quantity.amount
  );
}
