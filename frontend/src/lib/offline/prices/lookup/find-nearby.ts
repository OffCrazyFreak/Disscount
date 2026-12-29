import {
  type IHeldPrices,
  readHeld,
  readPriceFile,
} from "@/lib/offline/prices/files/price-files-store";
import {
  findPrices,
  type INearbyPrice,
} from "@/lib/offline/prices/lookup/find-prices";
import { isTooOld, priceDay } from "@/lib/offline/prices/lookup/is-too-old";
import {
  type INamedProduct,
  NameIndex,
} from "@/lib/offline/prices/lookup/name-index";

export interface INearbyProduct {
  /** As it was asked for, which may be another barcode of the product */
  askedKey: string;
  product: INamedProduct;
  prices: INearbyPrice[];
}

// Reading a names file takes longer than a search in it, so they stay open while the app does.
const openNames = new Map<string, NameIndex>();

// Null when a download replaced the files meanwhile.
async function openNameFiles(names: string[]): Promise<NameIndex[] | null> {
  const files: NameIndex[] = [];

  for (const name of names) {
    let file = openNames.get(name);

    if (!file) {
      const content = await readPriceFile(name);
      if (!content) return null;

      file = new NameIndex(content);
    }
    files.push(file);
  }

  openNames.clear();
  names.forEach((name, index) => openNames.set(name, files[index]));

  return files;
}

function findName(files: NameIndex[], key: string): INamedProduct | null {
  for (const file of files) {
    const found = file.find(key);

    if (found) return found;
  }

  return null;
}

export async function pricesOf(
  files: string[],
  wanted: Set<number>,
): Promise<Map<number, INearbyPrice[]> | null> {
  const prices = new Map<number, INearbyPrice[]>();

  for (const name of files) {
    const content = await readPriceFile(name);
    if (!content) return null;

    for (const price of findPrices(content, wanted)) {
      const known = prices.get(price.productId);

      if (known) known.push(price);
      else prices.set(price.productId, [price]);
    }
  }

  return prices;
}

type Lookup = (
  held: IHeldPrices,
  names: NameIndex[],
) => Promise<INearbyProduct[] | null>;

/** Runs a lookup over the kept files, unless they are missing or too old. */
export async function findHeld(lookup: Lookup): Promise<INearbyProduct[]> {
  // A download can replace the files while they are read; the second time it finds the new ones complete.
  for (let attempt = 0; attempt < 2; attempt++) {
    const started = priceDay(new Date());
    const held = await readHeld();
    if (!held || isTooOld(held)) return [];

    const names = await openNameFiles(held.names);
    if (!names) continue;

    const found = await lookup(held, names);
    // The ranking and the offers may have been decoded on different sides of midnight.
    if (found && started === priceDay(new Date())) return found;
  }

  throw new Error("the kept files could not be read");
}

/** Each product the kept files know, with its price in every kept store that sells it. */
export function findNearby(keys: string[]): Promise<INearbyProduct[]> {
  return findHeld(async (held, names) => {
    const products = keys.flatMap((askedKey) => {
      const product = findName(names, askedKey);

      return product ? [{ askedKey, product }] : [];
    });
    if (products.length === 0) return [];

    const prices = await pricesOf(
      held.prices,
      new Set(products.map(({ product }) => product.id)),
    );

    return (
      prices &&
      products.map((found) => ({
        ...found,
        prices: prices.get(found.product.id) ?? [],
      }))
    );
  });
}
