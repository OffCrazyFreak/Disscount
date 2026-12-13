import {
  updateCard,
  upsertCard,
} from "@/lib/api/digital-cards/optimistic-cards";
import type {
  DigitalCardDto,
  ShoppingListDto,
  ShoppingListItemDto,
  ShoppingListItemRequest,
  WatchlistItemDto,
} from "@/lib/api/types";
import type { IQueuedChange } from "@/lib/offline/queue/queued-change";

// Pure and repeatable: the same change applied twice gives the same data, so the queue can be layered on any fetch.

function stamp(entry: IQueuedChange) {
  return new Date(entry.queuedAt).toISOString();
}

function newItem(
  entry: IQueuedChange,
  listId: string,
  itemId: string,
  data: ShoppingListItemRequest,
): ShoppingListItemDto {
  return {
    id: itemId,
    shoppingListId: listId,
    name: data.name,
    amount: data.amount,
    isChecked: data.isChecked,
    ean: data.ean ?? null,
    brand: data.brand ?? null,
    quantity: data.quantity ?? null,
    unit: data.unit ?? null,
    chainCode: data.chainCode ?? null,
    avgPrice: data.avgPrice ?? null,
    storePrice: data.storePrice ?? null,
    createdAt: stamp(entry),
    updatedAt: stamp(entry),
    updatedByUserId: entry.identity,
  };
}

/** Items of every list, or of one; a change for another list leaves them alone. */
export function applyToItems(
  items: ShoppingListItemDto[],
  entry: IQueuedChange,
): ShoppingListItemDto[] {
  const { change } = entry;

  switch (change.kind) {
    case "itemPut": {
      const exists = items.some((item) => item.id === change.itemId);
      const put = newItem(entry, change.listId, change.itemId, change.data);
      return exists
        ? items.map((item) =>
            item.id === change.itemId
              ? { ...put, createdAt: item.createdAt }
              : item,
          )
        : [...items, put];
    }
    case "itemPatch":
      return items.map((item) =>
        item.id === change.itemId ? { ...item, ...change.data } : item,
      );
    case "itemDelete":
      return items.filter((item) => item.id !== change.itemId);
    case "listDelete":
      return items.filter((item) => item.shoppingListId !== change.listId);
    default:
      return items;
  }
}

/** As the server stores it: an empty order is a reset to the default, kept as null. */
function storedAisleOrder(order: string[] | undefined) {
  if (order === undefined) return undefined;

  return order.length > 0 ? [...new Set(order)] : null;
}

function placeholderList(entry: IQueuedChange): ShoppingListDto | undefined {
  const { change } = entry;
  if (change.kind !== "listPut" || !change.isNew) return undefined;

  return {
    id: change.listId,
    title: change.data.title,
    ownerId: entry.identity,
    linkAccess: change.data.linkAccess ?? "NONE",
    myAccess: "OWNER",
    aisleOrder: storedAisleOrder(change.data.aisleOrder) ?? null,
    createdAt: stamp(entry),
    updatedAt: stamp(entry),
    items: [],
  };
}

/** One list's detail; undefined stays undefined unless the change creates it. */
export function applyToList(
  list: ShoppingListDto | undefined,
  entry: IQueuedChange,
): ShoppingListDto | undefined {
  const { change } = entry;
  if (!("listId" in change)) return list;

  const target = list ?? placeholderList(entry);
  if (!target || target.id !== change.listId) return list;

  if (change.kind === "listPut") {
    return {
      ...target,
      title: change.data.title,
      // Only when sent, so a rename does not unshare the list.
      ...(change.data.linkAccess === undefined
        ? {}
        : { linkAccess: change.data.linkAccess }),
      ...(change.data.aisleOrder === undefined
        ? {}
        : { aisleOrder: storedAisleOrder(change.data.aisleOrder) }),
    };
  }

  // A deleted list stays readable here; the screens that delete it navigate away.
  if (change.kind === "listDelete") return target;

  return { ...target, items: applyToItems(target.items, entry) };
}

/** The list index: a new list goes first, as the index sorts by last change. */
export function applyToLists(
  lists: ShoppingListDto[],
  entry: IQueuedChange,
): ShoppingListDto[] {
  const { change } = entry;
  if (!("listId" in change)) return lists;
  if (change.kind === "listDelete") {
    return lists.filter((list) => list.id !== change.listId);
  }

  const existing = lists.find((list) => list.id === change.listId);
  if (existing) {
    return lists.map((list) =>
      list.id === change.listId ? (applyToList(list, entry) ?? list) : list,
    );
  }

  const created = applyToList(undefined, entry);
  return created ? [created, ...lists] : lists;
}

/** Every watch, or one product's when `productApiId` is given. */
export function applyToWatchlist(
  watches: WatchlistItemDto[],
  entry: IQueuedChange,
  productApiId?: string,
): WatchlistItemDto[] {
  const { change } = entry;

  if (change.kind === "watchDelete") {
    return watches.filter((watch) => watch.id !== change.watchId);
  }
  if (change.kind !== "watchPut") return watches;
  if (productApiId !== undefined && change.data.productApiId !== productApiId) {
    return watches;
  }

  const existing = watches.find((watch) => watch.id === change.watchId);
  if (existing) {
    return watches.map((watch) =>
      watch.id === change.watchId
        ? { ...watch, ...change.data, updatedAt: stamp(entry) }
        : watch,
    );
  }

  return [
    ...watches,
    {
      id: change.watchId,
      userId: entry.identity,
      ...change.data,
      createdAt: stamp(entry),
      updatedAt: null,
    },
  ];
}

/** Zone-less like the server's card dates, so parseServerDate reads it back. */
function cardStamp(entry: IQueuedChange) {
  return stamp(entry).replace("Z", "");
}

export function applyToCards(
  cards: DigitalCardDto[],
  entry: IQueuedChange,
): DigitalCardDto[] {
  const { change } = entry;

  switch (change.kind) {
    case "cardPut":
      // An edit of a card this device no longer has would bring back one deleted elsewhere.
      if (!change.isNew && !cards.some((card) => card.id === change.cardId)) {
        return cards;
      }
      return upsertCard(cards, change.cardId, change.data, cardStamp(entry));
    case "cardDelete":
      return cards.filter((card) => card.id !== change.cardId);
    case "cardPin":
      return updateCard(cards, change.cardId, {
        pinnedAt: change.pinned ? cardStamp(entry) : null,
      });
    case "cardArchive":
      return updateCard(cards, change.cardId, {
        archivedAt: change.archived ? cardStamp(entry) : null,
      });
    default:
      return cards;
  }
}
