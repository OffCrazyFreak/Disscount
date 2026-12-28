const GTIN_8 = 8;
const GTIN_13 = 13;
const GTIN_14 = 14;

// prices.product.key allows 50 characters, as cijene.dev's products.ean does.
const MAX_KEY_LENGTH = 50;

// GS1 in-store prefixes, judged on the padded form; the backend's CanonicalBarcode.isRestrictedCirculation.
function isRestrictedCirculation(digits: string): boolean {
  const code = digits.replace(/^0+/, "");

  if (code.length <= GTIN_8) {
    const first = code.padStart(GTIN_8, "0")[0];
    return first === "0" || first === "2";
  }

  const prefix =
    code.length <= GTIN_13
      ? code.padStart(GTIN_13, "0").slice(0, 2)
      : code.padStart(GTIN_14, "0").slice(1, 3);

  return prefix === "02" || prefix === "04" || prefix[0] === "2";
}

// One spelling per barcode, checked against contracts/barcode-vectors.json like the backend and the frontend.
export function canonicalBarcode(barcode: string): string {
  const code = barcode.trim();

  if (!/^[0-9]{8,}$/.test(code)) {
    return code;
  }

  const stripped = code.replace(/^0+/, "");

  return stripped === "" || isRestrictedCirculation(stripped) ? code : stripped;
}

// Barcodes several chains put on unrelated products: a code one chain uses for products without a barcode.
const PLACEHOLDER_BARCODES = new Set(["9999999999994"]);

/**
 * An in-store number (GS1 prefixes 02, 04 and 20 to 29) or a placeholder names a different product in every chain, so
 * its product goes by the chain's own code (owner, 2026-12-08: "Chain-scoped keys").
 */
export function isChainScopedBarcode(barcode: string): boolean {
  const code = barcode.trim();

  return (
    /^[0-9]{8,}$/.test(code) &&
    (PLACEHOLDER_BARCODES.has(code.replace(/^0+/, "")) ||
      isRestrictedCirculation(code))
  );
}

// A product link cannot carry a slash or a space (owner, 2026-12-12: "Safe key at import"), so each run becomes a dash.
function chainScopedKey(chain: string, code: string): string {
  return `${chain}:${code.trim().replace(/[\s/]+/g, "-")}`;
}

// Only this Boso code has the dog food barcode on a two-litre Ožujsko listing.
export const BOSO_BEER = {
  code: "001608",
  listed: "4003024001608",
  actual: "3850131001608",
};

// The app's product key: the canonical barcode, or the chain and its own code for a product without a barcode that is
// the same product in every chain.
export function productKey(
  chain: string,
  code: string,
  barcode: string | null,
): string | null {
  const trimmed = (barcode ?? "").trim();

  let key: string;

  if (trimmed.includes(":")) {
    const colon = trimmed.indexOf(":");

    key = chainScopedKey(trimmed.slice(0, colon), trimmed.slice(colon + 1));
  } else if (/^[0-9]{8,}$/.test(trimmed) && !isChainScopedBarcode(trimmed)) {
    key = canonicalBarcode(trimmed);
    if (
      chain === "boso" &&
      code.trim() === BOSO_BEER.code &&
      key === BOSO_BEER.listed
    )
      key = BOSO_BEER.actual;
  } else if (code.trim() !== "") {
    key = chainScopedKey(chain, code);
  } else {
    return null;
  }

  return key.length <= MAX_KEY_LENGTH ? key : null;
}
