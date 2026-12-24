import {
  type IHeldPrices,
  readHeld,
  readPriceFile,
} from "@/lib/offline/prices/files/price-files-store";
import {
  findPrices,
  type INearbyPrice,
} from "@/lib/offline/prices/lookup/find-prices";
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

const SHOWN_FOR_MS = 14 * 24 * 60 * 60 * 1000;

// Prices of a phone that could not update for weeks would mislead more than none.
function isTooOld({ day }: IHeldPrices): boolean {
  return Date.now() - Date.parse(day) > SHOWN_FOR_MS;
}

async function findIn(
  held: IHeldPrices,
  keys: string[],
): Promise<INearbyProduct[] | null> {
  const names = await openNameFiles(held.names);
  if (!names) return null;

  const products = keys.flatMap((askedKey) => {
    const product = findName(names, askedKey);

    return product ? [{ askedKey, product }] : [];
  });
  if (products.length === 0) return [];

  const wanted = new Set(products.map(({ product }) => product.id));
  const prices: INearbyPrice[] = [];

  for (const name of held.prices) {
    const content = await readPriceFile(name);
    if (!content) return null;

    prices.push(...findPrices(content, wanted));
  }

  return products.map(({ askedKey, product }) => ({
    askedKey,
    product,
    prices: prices.filter(({ productId }) => productId === product.id),
  }));
}

/** Each product the kept files know, with its price in every kept store that sells it. */
export async function findNearby(keys: string[]): Promise<INearbyProduct[]> {
  // A download can replace the files while they are read; the second time it finds the new ones complete.
  for (let attempt = 0; attempt < 2; attempt++) {
    const held = await readHeld();
    if (!held || isTooOld(held)) return [];

    const found = await findIn(held, keys);
    if (found) return found;
  }

  return [];
}
