import type { DirectoryStoreDto } from "@/lib/api/schemas";

function placeKey(chain: string, code: string): string {
  return `${chain} ${code}`;
}

/** Finds a store of the store list by its chain and code, in the form a store price names its store. */
export function storePlaces(stores: DirectoryStoreDto[]) {
  const places = new Map(
    stores.map((store) => [placeKey(store.chain, store.code), store]),
  );

  return function placeOf(chain: string, code: string) {
    const store = places.get(placeKey(chain, code));
    if (!store) return undefined;

    const { chain: _chain, locationSource: _source, ...place } = store;

    return { chain_id: 0, ...place };
  };
}
