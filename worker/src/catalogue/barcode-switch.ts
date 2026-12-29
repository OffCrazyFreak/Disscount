import { foldText } from "../search/fold.js";

import { chooseSize } from "./names/choose-size.js";
import { sizeFromColumns } from "./names/column-size.js";
import { sizeInBase, type ISize } from "./names/size.js";

const SIZE_TOLERANCE = 0.02;

// Vrutak's bakery numbers and prefix 986 pass the check digit without naming one product.
const UNRELIABLE_PREFIXES = ["4000000000", "986"];

// With only 12 digits, these are 13-digit Croatian and British barcodes that lost their last digit.
const CUT_OFF_PREFIXES = ["385", "500"];

const PACK_WORDS =
  /\d+\s*[x×*]\s*\d|(?<!\p{L})pac?k(?!\p{L})|\d\s*\/\s*1\b|-\d+\/\d+-|\(\d+\)|\b\d+\s*kom\b|stalak|\bdisplay\b|\bsort|\bmix\b|vrsta|gratis|\+\s*\d|\bset\b|poklon|asort|razn/iu;

/** A chain code's row on its old barcode beside its row on the new one. */
export interface ISwitch {
  chain: string;
  code: string;
  member: string;
  product: string;
  switchedOn: string;
  name: string;
  unit: string | null;
  quantity: string | null;
  unitPriceSize: number | null;
  newName: string;
  newUnit: string | null;
  newQuantity: string | null;
  newUnitPriceSize: number | null;
  /** What other chains selling the new barcode give as its size. */
  otherSizes: ISize[];
}

// The check digit weighs from the right, so the leading zeros a product key drops do not matter.
function isGtin(key: string): boolean {
  if (!/^\d{8,14}$/.test(key)) return false;

  const sum = [...key]
    .reverse()
    .reduce((total, d, i) => total + Number(d) * (i % 2 === 0 ? 1 : 3), 0);

  return sum % 10 === 0;
}

/** Whether a barcode is well formed and not of a kind known to stand for several products. */
export function namesOneProduct(key: string): boolean {
  const isCutOff =
    key.length === 12 && CUT_OFF_PREFIXES.some((p) => key.startsWith(p));

  return (
    isGtin(key) &&
    !isCutOff &&
    !UNRELIABLE_PREFIXES.some((p) => key.startsWith(p))
  );
}

// dm ends some names with a lone "T" that says nothing about the product.
function comparableName(name: string): string {
  return foldText(name).replace(/ t$/, "").replaceAll(" ", "");
}

// Sized here from the row's own columns, because a barcode replaced within one import never gets a stored size.
function sizeDiffers(s: ISwitch): boolean {
  const replacement = {
    chain: s.chain,
    name: s.newName,
    unit: s.newUnit,
    quantity: s.newQuantity,
    unitPriceSize: s.newUnitPriceSize,
  };
  const { size: next } = chooseSize(replacement);

  const { size: previous } = chooseSize(s);
  // A set with no publishable size can still carry evidence against a permanent link.
  const evidence = [s, replacement].flatMap((row) => [
    sizeFromColumns(row),
    sizeInBase(row.unitPriceSize ?? 0, row.unit),
  ]);
  const known = [
    next,
    previous,
    ...s.otherSizes,
    ...(!next || !previous ? evidence : []),
  ].filter((size) => size !== null);

  return known.some((a) =>
    known.some(
      (b) =>
        a.unit === b.unit && Math.abs(a.amount / b.amount - 1) > SIZE_TOLERANCE,
    ),
  );
}

/** Whether both barcodes are one product, for a switch whose day, price and codes already line up. */
export function isSameProduct(s: ISwitch): boolean {
  const name = comparableName(s.name);
  const isPackOfInStoreCode =
    s.member.includes(":") &&
    [s.name, s.newName].some((n) => PACK_WORDS.test(n));

  return (
    name !== "" &&
    name === comparableName(s.newName) &&
    namesOneProduct(s.product) &&
    !isPackOfInStoreCode &&
    !sizeDiffers(s)
  );
}
