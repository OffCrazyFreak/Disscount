import {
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

async function openNameFiles(names: string[]): Promise<NameIndex[]> {
  for (const name of openNames.keys()) {
    if (!names.includes(name)) openNames.delete(name);
  }

  for (const name of names) {
    const content = openNames.has(name) ? undefined : await readPriceFile(name);

    if (content) openNames.set(name, new NameIndex(content));
  }

  return names.flatMap((name) => openNames.get(name) ?? []);
}

function findName(files: NameIndex[], key: string): INamedProduct | null {
  for (const file of files) {
    const found = file.find(key);

    if (found) return found;
  }

  return null;
}

/** Each product the kept files know, with its price in every nearby store that sells it. */
export async function findNearby(keys: string[]): Promise<INearbyProduct[]> {
  const held = await readHeld();
  if (!held) return [];

  const names = await openNameFiles(held.names);
  const products = keys.flatMap((askedKey) => {
    const product = findName(names, askedKey);

    return product ? [{ askedKey, product }] : [];
  });
  if (products.length === 0) return [];

  const wanted = new Set(products.map(({ product }) => product.id));
  const prices: INearbyPrice[] = [];

  for (const name of held.prices) {
    const content = await readPriceFile(name);

    if (content) prices.push(...findPrices(content, wanted));
  }

  return products.map(({ askedKey, product }) => ({
    askedKey,
    product,
    prices: prices.filter(({ productId }) => productId === product.id),
  }));
}
