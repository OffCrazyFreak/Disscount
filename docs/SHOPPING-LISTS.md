# PingAI: Shopping Lists (Popisi za kupnju)

A reference for how shopping lists work: how a list and its items are stored, how an added product merges into a row already there, how ticking works offline, how the list is priced, grouped by aisle or store and charted, and where it links out to the map. Written for someone new to the code, so the concepts are explained as they come up. Keep it up to date as the feature changes.

Sharing a list (link access levels, the one route that serves owners and link visitors, live polling, the privacy decisions) has its own reference, [SHARING.md](SHARING.md). This doc links there instead of repeating it.

> **Mental model in one sentence:** a list is a title plus rows the Spring backend stores; a row is either a catalogue product (it has an EAN, so the app can look up its live prices from the cijene API) or a plain text item (no EAN, no prices); the frontend prices, groups and charts the rows in the browser, and every write is optimistic and queues offline so ticking items off works with no signal in the shop.

---

## 1. Quick reference

| Thing            | Value                                                                                                                                                                                                                          |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Routes           | `/shopping-lists` (login required), `/shopping-lists/<id>` (owner, or anyone holding the link when it is shared)                                                                                                               |
| Modals           | `?modal=shopping-list/new`, `shopping-list/edit&id=`, `shopping-list/copy&id=`, `shopping-list/share&id=`, `shopping-list-actions&id=`, `add-to-list&ean=` (optionally `&list=`), `add-plain-item` (optionally `&item=`)       |
| Backend packages | `pingai.shoppinglist` (lists, access, copy, items, merging)                                                                                                                                                                    |
| Tables           | `shopping_list`, `shopping_list_item` (both soft delete with `deleted_at`)                                                                                                                                                     |
| Limits           | 50 lists per person and 50 items per list ([BACKEND.md §7.1](BACKEND.md#71-per-user-limits)), title 3 to 100 characters (the backend checks the 100), item amount 1 to 999, item text fields 255 characters (the column width) |
| Who adds items   | only the owner, on the server and in the UI                                                                                                                                                                                    |
| Prices           | live from the cijene API per EAN; a ticked item keeps the prices captured when it was ticked                                                                                                                                   |
| Offline          | lists and items are cached on the device; create, rename, delete, add, tick and remove queue and replay                                                                                                                        |
| Env vars         | none of its own                                                                                                                                                                                                                |
| Frontend tests   | `pnpm test` (Vitest)                                                                                                                                                                                                           |
| Backend tests    | `mvn -B verify` (needs Docker, [TESTING.md](TESTING.md))                                                                                                                                                                       |

---

## 2. How a list flows

```mermaid
flowchart TD
    A[Stvori popis za kupnju, or a new list from the add to list modal] -->|"PUT /api/shopping-lists/{id}, queued"| L[shopping_list row]
    P[Product page or quick add suggestion] --> M["?modal=add-to-list&ean="]
    Q[Quick add: typed text plus Enter] --> MG
    N[Product search with no results] --> PI["?modal=add-plain-item&item="]
    M --> MG{"Same product in this device's cached copy of the list? (findMergeTarget)"}
    PI --> MG
    MG -->|yes| AM["PATCH /api/shopping-lists/{id}/items/{itemId}, queued: amount raised, capped at 999"]
    MG -->|no| R["PUT /api/shopping-lists/{id}/items/{itemId}, queued: new shopping_list_item row"]
    AM --> D["/shopping-lists/{id}"]
    R --> D
    D --> PR[Live prices per EAN from the cijene API]
    PR --> V[Products tab: by aisle, A to Z, or by store]
    PR --> S[Stores tab: nearby stores, or chains ranked]
    PR --> H[Price history tab: chart]
    V -->|tick| T["PATCH /api/shopping-lists/{id}/items/{itemId}"]
    T -->|offline| O[Queued change, stored in IndexedDB, sent on reconnect]
```

Step by step:

1. **Create.** A list is created from `/shopping-lists` ("Stvori popis za kupnju" opens `?modal=shopping-list/new`) or from the list picker inside the add to list modals, which first creates the list and then adds to it. The device makes the list id (`crypto.randomUUID()`) and the server keeps it.
2. **Add.** Items arrive through four doors: the product page's "Dodaj na popis za kupnju" (`?modal=add-to-list&ean=`), the quick add field at the top of a list, the plain item modal that product search offers when nothing matches, and the watchlist's "turn the discounted items into a list" button. The first three go through the offline queue: a new row is sent as `PUT /api/shopping-lists/{id}/items/{itemId}`, and a duplicate raises the row already there on the device ([§7](#7-optimistic-updates-and-the-offline-queue)). The watchlist button still sends `POST /api/shopping-lists/{id}/items`, where the backend merges a duplicate ([§5](#5-adding-items-and-merging-duplicates)).
3. **Price.** The list page looks up every catalogue item's live prices by EAN. Plain items have no EAN and so no live prices, only one you type ([§8](#8-prices-on-the-list-page)).
4. **Shop.** In the shop, the user picks a chain per item and ticks items off. A tick captures the prices of that moment onto the row ([§6](#6-ticking-items-off-and-captured-prices)), and it works offline ([§7](#7-optimistic-updates-and-the-offline-queue)). If edit access changes to shopping access while a change waits offline, the server can keep a tick and skip other fields. The sender compares the saved row with the submitted fields, names any unsaved fields and completes the change so it never repeats the tick.

---

## 3. Data model

### Backend entities

Entities live in `backend/src/main/java/pingai/shoppinglist/`. The tables come from the Flyway files in `backend/src/main/resources/db/migration`; Hibernate only validates them ([INFRASTRUCTURE.md](INFRASTRUCTURE.md#103-backend-tables-and-flyway)).

#### `shopping_list` (entity `ShoppingList`)

| Column        | Type                | Notes                                                                                                                                  |
| ------------- | ------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `id`          | UUID, primary key   | Generated by the server (`GenerationType.UUID`), unlike digital cards                                                                  |
| `owner_id`    | UUID, FK `app_user` | Not null, lazy                                                                                                                         |
| `title`       | varchar             | Not null, `@NotBlank`, `@Size(max = 100)` on create, rename and copy. The 3 character minimum is the frontend form's only              |
| `link_access` | varchar(16), null   | `VIEW`, `SHOP`, `EDIT`, or null for "not shared". Read through `resolvedLinkAccess()`, see [SHARING.md](SHARING.md#9-gotchas)          |
| `aisle_order` | varchar[], null     | Aisle ids in the order the list's members walk them, null for the default order ([§9](#9-grouping-by-aisle-or-store-and-the-map-link)) |
| `created_at`  | timestamp           | Stamped through `Timestamps.nowUtc()` in `@PrePersist`                                                                                 |
| `updated_at`  | timestamp           | Moves on a rename and on every item write (`touchList`), which is what orders the lists index                                          |
| `deleted_at`  | timestamp, null     | Soft delete marker                                                                                                                     |

#### `shopping_list_item` (entity `ShoppingListItem`)

| Column                      | Type                      | Notes                                                                                                                                                                   |
| --------------------------- | ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`                        | UUID, primary key         | Generated by the server                                                                                                                                                 |
| `shopping_list_id`          | UUID, FK `shopping_list`  | Not null, lazy                                                                                                                                                          |
| `ean`                       | varchar(255), null        | The product's barcode number. Null for a plain item typed by the user; a blank EAN is stored as null                                                                    |
| `brand`, `quantity`, `unit` | varchar(255), null        | A snapshot of the product's catalogue fields, taken when it was added                                                                                                   |
| `name`                      | varchar(255)              | Not null, `@NotBlank`, stored stripped of outer whitespace                                                                                                              |
| `amount`                    | integer                   | Not null, default 1. The request allows 1 to 999 and a merge caps the sum at 999                                                                                        |
| `is_checked`                | boolean                   | Not null, default false. "Bought"                                                                                                                                       |
| `chain_code`                | varchar(255), null        | The chain the item is bought at, a cijene slug such as `konzum`. Only the format is validated (`^[a-z0-9_-]+$`), never a fixed list, so new upstream chains never break |
| `avg_price`                 | numeric(10,4), null       | The average across chains, captured at the tick                                                                                                                         |
| `store_price`               | numeric(10,4), null       | The price at `chain_code`, captured at the tick                                                                                                                         |
| `updated_by_user_id`        | UUID, FK `app_user`, null | The account that last wrote the row. Sent to the owner only, see [SHARING.md](SHARING.md#7-privacy-decisions)                                                           |
| `created_at`, `updated_at`  | timestamp                 | `Timestamps.nowUtc()`                                                                                                                                                   |
| `deleted_at`                | timestamp, null           | Soft delete marker                                                                                                                                                      |

The API refuses a negative `avgPrice` or `storePrice`, or one above 999999.9999, with a form error. Extra decimals are allowed, because the app sends unrounded averages and the column rounds them to four places.

There is no position column: the page sorts rows itself ([§9](#9-grouping-by-aisle-or-store-and-the-map-link)).

### Wire format and the frontend schemas

The DTOs (`ShoppingListDto`, `ShoppingListItemDto`) are built in one place, `ShoppingListMapper`, so the owner's view and a link visitor's view cannot drift apart. Deleted lists and items never load (`@SQLRestriction`, [AUTH.md 7.3](AUTH.md#73-soft-delete-and-the-erasure-ledger)), and the mapper still drops an item deleted earlier in the same request, nulls `ownerId`, `linkAccess` and every `updatedByUserId` for anyone but the owner, and echoes the caller's resolved access as `myAccess`.

On the frontend the contract lives in two zod files:

- `lib/api/schemas/lists/shopping-list.ts`: `shoppingListRequestSchema` (form rules: title trimmed, then 3 to 100 characters; the backend checks only the 100), `shoppingListDtoSchema` (the response), `shoppingListCopyRequestSchema`, and the `LinkAccess` and `ListAccess` enums.
- `lib/api/schemas/lists/shopping-list-item.ts`: `shoppingListItemRequestSchema` (name required, amount an integer from 1 to `MAX_SHOPPING_LIST_ITEM_AMOUNT`, defaulting to 1) and `shoppingListItemDtoSchema`.

Request and response schemas are separate objects on purpose. The request schemas carry form rules the backend does not enforce, so inheriting them into the response would make a row the server considers valid (saved before a limit existed) fail to parse. The response schemas require every key, because the backend always sends every key with null for "unset" (PR #462, require the response DTO keys Spring always sends).

**Responses are parsed at the service boundary** since #481 (parse shopping list and watchlist responses): every fetcher in `lib/api/shopping-lists/queries.ts` runs the body through `shoppingListDtoSchema.parse` or `shoppingListItemDtoSchema.parse` before React Query sees it. A drifted response therefore fails as a `ZodError` instead of reaching a screen as `undefined`. The shared query defaults never retry a `ZodError` and report it to Sentry, and a failed background refetch keeps the cached list on screen.

---

## 4. API

Errors are RFC 9457 `ProblemDetail` bodies whose messages are `error.shoppingList.*`, `error.shoppingListItem.notFound` and `validation.*` codes, resolved in the request's language from the five `messages*.properties` files (see [I18N.md](I18N.md)). Swagger UI at `/api/swagger-ui/index.html` lists every route.

| Method and path                                  | Chain          | What it does                                                                                                                                                                                                                                                 |
| ------------------------------------------------ | -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `POST /api/shopping-lists`                       | authenticated  | Create a list. Body `{title, linkAccess?}`; the caller is the owner                                                                                                                                                                                          |
| `GET /api/shopping-lists/me`                     | authenticated  | The caller's active lists with their items, newest `updatedAt` first (one query, items fetch joined)                                                                                                                                                         |
| `GET /api/shopping-lists/items`                  | authenticated  | Every item on the caller's active lists, flattened. Feeds the watchlist suggestions                                                                                                                                                                          |
| `GET /api/shopping-lists/{id}`                   | optional token | One list, for the owner or a link visitor                                                                                                                                                                                                                    |
| `PUT /api/shopping-lists/{id}`                   | optional token | Create the list under this id when it is new (any signed-in caller becomes its owner), otherwise rename (`EDIT` or owner) and change `linkAccess` (owner only); signed in, or 401. A deleted id answers 404, so a replay never revives a list                |
| `PATCH /api/shopping-lists/{id}`                 | optional token | Change only the fields sent: `title` and `aisleOrder` (`EDIT` or owner; an empty order resets it to the default) and `linkAccess` (owner only). Never creates; an unknown or deleted id answers 404                                                          |
| `DELETE /api/shopping-lists/{id}`                | optional token | Soft delete. Owner only; signed in, or 401. A repeat delete by the owner answers 204; an unknown id or a list the caller cannot see 404, and a link visitor 403                                                                                              |
| `POST /api/shopping-lists/{id}/copy`             | optional token | Copy into a new list the caller owns, in one transaction ([§12](#12-copying-deleting-and-sharing))                                                                                                                                                           |
| `POST /api/shopping-lists/{id}/items`            | optional token | Add an item, merging into a matching row. Owner only                                                                                                                                                                                                         |
| `PUT /api/shopping-lists/{id}/items/{itemId}`    | optional token | Update an item. `SHOP` may change the in-shop fields, `EDIT` everything. An unknown id creates the item, owner only, with the amount as sent and no merge ([§5](#5-adding-items-and-merging-duplicates)); a deleted id, or one on another list, answers 404  |
| `PATCH /api/shopping-lists/{id}/items/{itemId}`  | optional token | Change only the fields sent, so a tick sends `{isChecked}` alone. An explicit null clears `brand`, `quantity`, `unit`, `chainCode` and the prices; a null `name`, `amount`, `isChecked` or `ean` is ignored. Same levels as `PUT`; an unknown id answers 404 |
| `DELETE /api/shopping-lists/{id}/items/{itemId}` | optional token | Soft delete an item. `EDIT` or owner. A repeat delete on the same list answers 204; an unknown id, or one on another list, 404                                                                                                                               |

"Optional token" is the `@Order(1)` chain in `SecurityConfig` (`optionalAuthShoppingListChain`), which matches these routes (plus `HEAD` on the single list read, for link unfurlers) by method plus a UUID shaped id. Every write on it still needs a signed-in caller: `ShoppingListGuard` checks visibility first, so a hidden or unknown list answers 404 to anyone; on a list the anonymous caller can see, `requireWriteUser` answers 401 with `error.shoppingList.signInToChange`. The access rules per level, why an unknown or hidden list answers 404 rather than 403, and why anonymous callers are capped at `VIEW` are all in [SHARING.md §4](SHARING.md#4-backend). The one exception is a `PUT` that creates: an unknown list id lets a signed-in caller through (`canPut`), and an unknown item id on a list the caller owns is created there. The short version for this doc: `ShoppingListGuard` checks every by-id method before it runs, then the method loads the list through `ShoppingListService.findVisible` and asks `ShoppingListAccessService.resolve` what the caller may do.

---

## 5. Adding items and merging duplicates

The `PUT`, `PATCH` and `DELETE` routes above are safe to repeat, which the offline queue relies on (issue #80, Audit offline functionality and test it end to end): a device gives each new list and item its id, and the same `PUT` sent twice leaves one row. The two `POST` routes are not: a repeated create makes a second list, and a repeated add merges and raises the amount again. They stay for installed apps that have not updated yet, and the server gives those rows a random id.

Adding a product that is already on the list does not create a second row. `ShoppingListItemService.addItemToShoppingList` asks `ShoppingListItemMatcher.findMergeTarget` for a row to merge into, among the list's active items:

| Adding          | Merges into                                                                                           |
| --------------- | ----------------------------------------------------------------------------------------------------- |
| A product (EAN) | The row with the same EAN; else a plain row (no EAN) with the same name, which the product takes over |
| A plain item    | Any row with the same name, product or plain                                                          |

"Same name" ignores case and outer whitespace (`strip().toLowerCase(Locale.ROOT)`). Matching runs in Java over the loaded rows, not in SQL, so Croatian letters fold the same way on Postgres (whose `lower()` depends on the database collation) and on H2 in the tests. Two different products that share a name stay two rows, because products match by EAN first.

On a merge:

- The amounts add up, capped at 999, the same limit the request enforces.
- When the add carries an EAN, the row's EAN and name are overwritten with the request's. That is how a product takes over a plain row (linking it to live prices from then on), and it also refreshes the name of a row with the same EAN.
- `brand`, `quantity`, `unit`, `chainCode`, `avgPrice` and `storePrice` are overwritten only when the request carries them.
- `is_checked` is left as it was: adding more of something already bought does not untick it.

Without a match, a new row is created with the request's values. Either way the list's `updatedAt` is bumped (`touchList`), which moves it to the top of the lists index.

**A create by `PUT` never merges** (owner decision of 2026-10-13): two devices that add the same product offline give two rows, and each device sends the final amount it shows, so a replay cannot double it.

**The device applies the same rule before sending:** `findMergeTarget` in `lib/api/shopping-lists/item-merge.ts` picks the row and `list-changes.ts` queues a `PATCH` that raises its amount, because a `PUT` never merges on the server. Keep it and `ShoppingListItemMatcher` in step.

**Accepted limits.** Two people who change the same field of the same item while offline keep one value, the one the server receives last; an amount is sent as the final number the device shows, so two people who each add 1 to 2 leave 3, not 4. An edit made offline against an item someone else deleted is refused with 404 and the delete stays.

### The add paths

- **Add to list modal** (`?modal=add-to-list&ean=`, from the product page and from quick add suggestions): picks a list or creates one, an amount, and optionally marks the item as already bought. What it sends is described in [PRODUCTS.md §10](PRODUCTS.md#10-shopping-list-integration).
- **Quick add** (`shopping-list-quick-add.tsx`, hook `use-quick-add-item.ts`): a field at the top of a list, shown to the owner only. Typing two or more characters searches the catalogue after a 300 ms debounce and shows up to eight products. Enter or the Dodaj button adds the typed text as a plain item (`{name, amount: 1, isChecked: false}`); picking a suggestion instead opens the add to list modal for that product, with the product seeded into the React Query cache first so the modal works offline. The suggestion list does not highlight on hover, so a pointer resting on a suggestion cannot turn Enter into opening it. The new row shows at once, and a visually hidden status line announces "Dodano: <name>".
- **Plain item modal** (`?modal=add-plain-item&item=`, `products/components/forms/add-plain-item-modal.tsx`): offered by product search through `results/add-plain-item-button.tsx`: in every empty state (no match, filters hiding the results, no price in the picked places) and under the last result once the whole list is shown, so a thing the catalogue does not carry, or one the results only come close to, can still go on a list. It has the same list picker and amount as the add to list modal.
- **Discounted items from the watchlist** (`watchlist/components/create-discounted-list-button.tsx`): creates a dated list, then adds each product on offer with its own request and its shop saved ([WATCHLIST.md](WATCHLIST.md#8-the-watchlist-page)). If some adds fail it deletes the list again, or keeps it and says so if the delete fails too.

---

## 6. Ticking items off and captured prices

An item row (`detail/components/items/item/shopping-list-item.tsx`) has a checkbox, a store select, the amount controls and a remove button. Each control is enabled by the access the server resolved (`resolveShoppingListAccess` in `utils/shopping-list-access.ts`, which mirrors the backend's `ListAccess`): ticking and the store select need `SHOP`, the amount and remove need `EDIT`. A disabled control points at the access banner with `aria-describedby`.

**A tick captures prices.** `useShoppingListItemMutations.handleUpdateItem` builds the request from the cached row plus the change, and when the item becomes ticked it adds:

- `avgPrice`: the item's live average across chains, when known.
- `storePrice`: the live price at the item's chain, when it is priced there.

The chain sent is the saved `chainCode`, or when there is none, the cheapest chain the store select shows as its placeholder. That default is derived in render and never saved by opening the list (`StoreChainSelect` has no effect, and keeps the default out of its `value` so picking that same chain still counts as a change): only picking a chain or ticking the item writes it, an untick sends the saved chain only, so viewing a list, including someone else's shared one, sends no request, and an unsaved default follows whichever chain is cheapest today. A ticked item never borrows the default.

An untick clears both, so a row unticked and ticked again at another shop never keeps the first shop's price. These snapshots are what "Potrošeno" and "Ušteđeno" in the info table are computed from, and they are why a bought item keeps its price after the live price moves.

**What a `SHOP` caller can change.** `applyItemUpdate` on the server always applies `isChecked`, `chainCode`, `avgPrice` and `storePrice`, and applies `ean`, `brand`, `name`, `quantity`, `unit` and `amount` only for `EDIT` or the owner. A fuller payload from a `SHOP` caller is ignored rather than refused. An update that omits the EAN never unlinks a product from its row. Every add, update and delete stamps `updated_by_user_id` and bumps the list's `updatedAt`.

A plain item has no prices to choose between, so its row offers every chain the app knows (`ALL_CHAIN_CODES`), with no suggestion, and a field where you type its price per piece in place of "Bez cijene" (`items/plain-item/`, #720). The price is saved on leaving the field, read with a decimal comma or point, and stored as the item's `storePrice`; unticking keeps it, because nobody else can supply it again, while a catalogue item's prices are cleared on unticking and captured again on the next tick. Owners and `EDIT` members get a pencil beside the name that renames the item in a small dialog; `SHOP` members can set the store and price but not the name, the same split as `applyItemUpdate` above. Viewers see the price as text.

---

## 7. Optimistic updates and the offline queue

"Optimistic" means the screen changes before the server answers. "The offline queue" is the durable queue in `lib/offline/queue/`: every change is stored in its own IndexedDB database the moment it is made and sent in order when the connection allows. The general machinery is in [PWA.md §5](PWA.md#5-offline-reads-caching-and-persistence); this section is what shopping lists add to it.

### Reads

The query roots `shoppingLists` and `shoppingListItems` (`lib/api/shopping-lists/keys.ts`) are on the persisted allowlist in `lib/offline/cache/cached-query-keys.ts`, so a list loaded once opens offline, with a "last synced" label. The keys:

| Key                           | Holds                                                    |
| ----------------------------- | -------------------------------------------------------- |
| `["shoppingLists", "me"]`     | The lists index                                          |
| `["shoppingLists", <id>]`     | One list, for the owner and link visitors alike          |
| `["shoppingListItems", "me"]` | Every item on the caller's lists (watchlist suggestions) |

`useGetShoppingListById` sets `staleTime` to 30 seconds and refetches on window focus. A shared list also polls; the rules are in [SHARING.md §5](SHARING.md#5-the-route).

### Writes

Every list and item change goes through the durable queue in `lib/offline/queue/` ([PWA.md §6](PWA.md#6-offline-writes-queue-and-replay)), online too. The screens call `useListChanges()` from `lib/api/shopping-lists/hooks.ts`; each call applies the change to the cache, stores it on the device and resolves, then the queue sends it:

| Change              | Sent as                                      | Note                                                                                    |
| ------------------- | -------------------------------------------- | --------------------------------------------------------------------------------------- |
| Create list         | `PUT /api/shopping-lists/{id}`, new id       | shows at once; its items can be added straight away, offline too                        |
| Rename              | `PUT /api/shopping-lists/{id}`               |                                                                                         |
| Share, aisle order  | `PATCH /api/shopping-lists/{id}`             | only the field that changed                                                             |
| Delete list         | `DELETE /api/shopping-lists/{id}`            | the page leaves at once; a 404 counts as done                                           |
| Add item            | `PUT /api/shopping-lists/{id}/items/{id}`    | a product already on the list gets its amount raised instead (`PATCH`, `item-merge.ts`) |
| Tick, store, amount | `PATCH /api/shopping-lists/{id}/items/{id}`  | only the fields that changed                                                            |
| Remove item         | `DELETE /api/shopping-lists/{id}/items/{id}` | a 404 counts as done                                                                    |

The changes of one list are sent one at a time, in the order they were made, so a tick and a delete of the same item can no longer collide. A change waiting to be sent shows nothing; one the server refused is told once and dropped ([PWA.md §6](PWA.md#6-offline-writes-queue-and-replay)).

**Merging an add.** The server keeps an item created by `PUT` as sent and never merges by name (see above), so the device merges instead: `findMergeTarget` in `lib/api/shopping-lists/item-merge.ts` mirrors the server's `ShoppingListItemMatcher`, and an add that matches a row on the cached list (the same product first, then the same name) raises that row's amount, capped at 999, and writes what the server's merge wrote: a product taking over a plain row sets its EAN and name, and every detail the add sends (brand, quantity, unit, store, prices) is copied. The add toasts say "quantity increased" from that answer.

**The queue on every fetch.** The list, index and items query functions layer the waiting changes on the server's answer, so a refetch or a poll never hides a change still in the queue. A list made on this device answers 404 until its create is sent; its detail query then builds it from the queue.

Copying a list and the watchlist's "create a list from discounted products" button still use `POST` directly, so they are not queued: they fail offline.

**Polling yields to the queue.** `useGetShoppingListById` pauses a shared list's polling while that list has changes waiting (`useListHasPendingChanges`). Layering makes a poll safe anyway; the pause saves requests that would only repeat what is on screen. `ShoppingListUpdateStatus` reads the same queue, plus the time this device last sent a change to the list, so it does not announce the device's own change as someone else's.

**The create and edit modal close at once.** `use-shopping-list-modal.ts` closes the modal on submit, online or offline, and offline also shows a "will sync when back online" toast. The modal reopens with an error only when the device could not store the change.

### The limit dialog

A create refused at a per-user limit ([BACKEND.md §7.1](BACKEND.md#71-per-user-limits)) opens one dialog, `components/custom/limit-reached/limit-reached-dialog.tsx`, for lists, items, watchlist entries, cards and product photos alike. It says the limit in one sentence and has a button that opens the contact form (`?modal=contact`). The query client's `MutationCache.onError` (`lib/api/query-client-defaults.ts`) opens it through a small module store (`lib/limits/limit-reached-store.ts`), so a create replayed from the offline queue after a reload opens it too. The call sites skip their own toast or reopened form for that error (`isLimitReached`), and the typed draft stays saved. A queued create past the limit is refused with 409: the queue opens the same dialog, and the change is dropped.

---

## 8. Prices on the list page

`useShoppingListData` (`detail/hooks/use-shopping-list-data.ts`) is the one read for the page. It loads the list, then runs one product lookup per unique catalogue EAN (`catalogEans`) with `useQueries`, using `productLookupQuery` (`detail/utils/product-lookup-query.ts`): the shared `["cijene", ...]` product key, a six hour `staleTime`, one retry, and never a retry or refetch for a 404, since upstream answers 404 for an EAN it does not carry and asking again cannot change that.

The lookups of a list travel together: `getProductByEan` (`lib/cijene-api/price-api/product-lookup.ts`) gathers those made at the same moment into one `GET /v1/products?keys=` per 100 products, and each still fills its own cache entry, so the product page and a scanned barcode find it in the browser; the page's own HTML is still made on the server. The watchlist and its suggestions go through the same function. A product alone keeps its own address, whose answer Cloudflare may already hold. An unknown product, and every product when the shared request fails, asks alone; when the price API gave no answer at all, our own `/api/cijene` route is asked first, and only its answer pauses the price API, so a dead connection still reaches the prices the service worker saved; a busy answer (429) fails them all, and each then retries once, together again. On dev on 2026-12-27, 20 separate lookups took 608 ms, because the backend answers two at a time, while one query read the chain prices of 40 products in about 30.

From each lookup it derives, per item: the cheapest chain (pinned stores preferred), the average price, the price at every chain, and a price state (`detail/utils/item-price-state.ts`):

| State      | Meaning                                             | The row shows                                                                        |
| ---------- | --------------------------------------------------- | ------------------------------------------------------------------------------------ |
| `loading`  | the lookup has not answered                         | a skeleton in place of the store select                                              |
| `ready`    | prices known, or the item is ticked                 | the store select                                                                     |
| `failed`   | the lookup failed                                   | "Cijene se nisu učitale", plus one list banner with a retry for only the failed EANs |
| `offline`  | React Query paused the lookup and nothing was saved | "Cijene nisu spremljene za rad bez interneta"                                        |
| `noPrices` | upstream 404, or no chain prices the product        | "Nema cijena u trgovinama"                                                           |

A ticked item is always `ready`, because it shows the prices saved with it. A plain item has no lookup and no price state at all. The full offline behaviour of these states is described in [PWA.md](PWA.md) under the shopping list item price states.

**The info table** (`shopping-list-info-table.tsx`, maths in `utils/shopping-list-stats-utils.ts`) shows the created and updated dates, the list total, what is left to spend, what was spent and what was saved:

- The total and "left to spend" are the sum of each item's live average times its amount. Their low and high ends are that average minus and plus 10 percent, an estimate, not the real cheapest and dearest chains.
- "Spent" is the sum of the captured `storePrice` of ticked items; "saved" is their captured `avgPrice` minus their `storePrice`, shown as "Preplaćeno" (overpaid) when it is negative.
- A plain item with a typed price adds exactly that price, with no 10 percent spread, to the total and to "left to spend", and once ticked to "spent". It never counts towards "saved": it has no market average to beat, so "saved" and its colour compare only the catalogue items' spend (`catalogSpent`) with their averages. This was the owner's decision on #720.
- Plain items with no price and unpriced products add nothing, and the table counts them (`countUnpricedItems`) so the total does not look complete when it is not.
- Products whose price did not load (`failed` or `offline`, `unloadedItemIds`, ticked ones included) are not counted among those without a price. When nothing else makes up a sum, it shows a dash instead of 0,00 €, because zero would be a claim (#1023, the app says nothing exists when data only failed to load). Only the banner on the products tab says how many are missing (owner, 2026-12-27: "Only the banner").

---

## 9. Grouping by aisle or store and the map link

The Proizvodi tab (`detail/components/items/shopping-list-item-views.tsx`) has a "Prikaz" menu (`shopping-list-view-picker.tsx`) with three views: "Po odjelima" (one card per aisle), "Abecedno" (A to Z with Croatian collation, `compareHr`) and "Po trgovinama" (one card per chain). The view is a device setting, remembered per list in local storage (`shoppingListsPreferences[<id>].groupBy`, `utils/browser/storage/shopping-lists.ts`). A list nobody picked a view for opens by aisle; a list saved with the old "Po trgovinama" switch keeps by store when it was on and A to Z when it was turned off (owner, 2026-12-13). Grouping waits until the product lookups have loaded, because until then no item knows its cheapest chain or its aisle.

**By aisle.** Each product lookup (`GET /v1/products/{key}`) carries `aisleId`, the aisle the category pages list the product under, which is set only for a checked label or a sure guess, the same rule as the category pages ([SEO.md §6](SEO.md); owner, 2026-12-13: "For now make it all the same, we are adding labels day by day"). `groupByAisle` (`lib/aisles/group-by-aisle.ts`, shared with the watchlist) puts the items, A to Z inside each aisle, into the list's aisle order, with a last card "Ostalo" for plain items and products no label places. On 2026-12-13, 152 of the 162 items on production's lists had such a label. Each card header (`components/custom/aisles/aisle-group-header.tsx`) shows the aisle and how many of its items are bought.

**The aisle order** is the list's own, so everyone sharing a list walks the same groups (owner, 2026-12-13: "Per list"; AnyList moved to this after per-user orders showed shared lists in different orders). It is stored in `shopping_list.aisle_order`; null means the default order, `DEFAULT_AISLE_ORDER` in `lib/aisles/aisle-order.ts`: the taxonomy's order with meat, fish, deli, ready meals, dairy and frozen moved to the end of the food, so chilled and frozen food is picked up last (owner, 2026-12-13). `walkOrder` drops ids the app no longer knows and appends aisles added since, so a taxonomy change never hides a group. A test checks the default order against `worker/src/catalogue/taxonomy-v2.json` and the `aisles` messages.

The arrows button beside the menu, shown in the aisle view to the owner and `EDIT` links only, opens "Redoslijed odjela" (`detail/components/aisles/aisle-order-button.tsx`): every aisle in a row with a drag handle (`motion`'s `Reorder`) and up and down buttons, because WCAG 2.2's rule on dragging (2.5.7) asks for a way to reorder without dragging and `Reorder` announces nothing to screen readers. Each move is announced in a polite live region ("Pekarski proizvodi: 1. od 29"), and a button that becomes disabled at the end hands focus to the other one. "Zadani redoslijed" resets the draft. Saving sends `PATCH /api/shopping-lists/{id}` through the offline queue with the order alone, or an empty order when it equals the default, which the server stores as null. The share settings use the same `PATCH`, so neither brings back a title another member changed meanwhile.

`groupItemsByStore` (`detail/utils/stores/group-items-by-store.ts`) puts each item under the chain its store select shows: its saved `chainCode`, else, for an unticked item, the suggested cheapest chain (`suggestedChain`, the same rule the select and the share text use), else a last group called "Ostalo". That last group holds every plain item with no store picked and any item ticked with no saved chain, which its select shows with no store. Chains run A to Z by their display label, items A to Z within a chain. Each group gets a subtotal: a ticked item counts at its captured price, an unticked one at today's price at that chain, and a plain item at the price typed for it. When some item has no known price there, the group is partial and its header reads "najmanje" ("at least") before the subtotal; a partial group with no known price at all shows no subtotal.

**"Na karti".** Each chain's group header (`store-group-header.tsx`) has a "Na karti" link to the stores map:

- When the signed-in user has a favourite store of that chain, it opens that store: `/map?store=<chain>:<code>&chain=<chain>`.
- Otherwise it opens every store of the chain: `/map?chain=<chain>`.

The chain always travels with the store, because on the map a `?store=` link alone lets a signed-in user's pinned chains become the filter, which can hide the very store the link points at. The map side is in [MAP.md](MAP.md).

---

## 10. The stores tab

"Cijene po trgovinama" (short label "Trgovine", `detail/components/stores/shopping-list-stores-list.tsx`) has two views. With a position it lists real stores nearby (below); without one it compares chains for the items still to buy (`itemsToCompare`: unticked catalogue items). For each chain it shows how many of those items it carries, its price range, which items are cheapest or dearest there, and a per chain table of the items with unavailable ones badged. Items whose price did not load are left out of the comparison and counted in one line above it, because a card would otherwise call them unavailable at that chain.

The sort (`use-store-optimize-mode.ts`, comparator `compareStoreChains` in `utils/store-sorting-utils.ts`) has four modes, saved across all lists in local storage (`storeOptimizeMode`):

| Mode       | Ranks by                                                                                             |
| ---------- | ---------------------------------------------------------------------------------------------------- |
| `products` | how many of the items the chain carries (the default)                                                |
| `basket`   | items carried, then average price                                                                    |
| `total`    | how many items are cheapest there, then average price, for a shopper willing to visit several stores |
| `distance` | the nearest 0.5 km band, then items carried, then price                                              |

Pinned chains come first in every mode except `distance`, which is about where the shopper stands. Picking `distance` is the way into the nearby view. The nearby view opens by itself when the browser already allows location or the shopper has a saved place, whatever mode was saved, so opening a list never prompts for location; `distance` is saved only once it worked.

Stores without coordinates stay out of distance rankings. A notice explains the gap when the store directory has unlocated entries. A saved basket shows the oldest offer date used at each store.

**Nearby stores** (#277, owner 2026-12-19: "Replace chain ranking"; `detail/components/stores/nearby/`). Once `useStoreOptimizeMode` has an origin (a location fix, a picked town or a saved place), the tab asks `POST /api/cijene/basket-plans` ([PRODUCTS.md](PRODUCTS.md), [BACKEND.md](BACKEND.md) `price`) where the items still to buy cost least, and shows up to 10 stores within 1, 3, 5 or 10 km (3 km by default, owner: "3 km"): chain, address, distance, the total, how much more than the first store, and an amber "Nema 2 od 12" when items are missing. Opening a card lists each item's unit price and line total there. When a second store saves at least 10 EUR or 10%, a green card on top names both stops and what to buy at each. `basketPlanRequest` rounds the position to three decimals before it leaves the browser; the answer lives in the in-memory `basketPlans` query, which the offline cache never persists, and the backend neither logs nor stores the position. Without a connection, or while the server cannot answer, `useBasketPlanOrPhone` ranks the stores from the prices the phone keeps ([PWA.md](PWA.md#5d-prices-without-signal)) by the same rules, without the two-store card; when no kept store is within the distance, the tab says that stores load with a connection. The header names the origin, offers the town picker ("Promijeni") and the distance select.

Online and saved prices rank the nearest 300 eligible stores by coverage, total and distance. Each product has one quantity across the plan. Cards show a price difference only for identical sets of product keys. An incomplete first basket leads on coverage. When handwritten items or the request limit exclude part of the list, a complete match covers only the compared products.

The price range bar compares only chains that carry every item (`store-chain-completeness.ts`), because a partial basket measures a different set of products.

---

## 11. The price history chart

"Povijest cijena" (`shopping-list-price-history.tsx`, hook `use-shopping-list-price-history.ts`) charts each catalogue item's price over a chosen period, one line per product, using recharts through the shadcn chart wrapper.

1. The list's EANs are split into pages of 100 (`historyPages`), the backend's limit, and each page is one request built by `priceHistoryQuery` (`lib/cijene-api/price-history-queries.ts`), from the period's first Zagreb day. The product page's chart uses the same builder, so a list of one product shares its cache entry ([PRODUCTS.md](PRODUCTS.md), price history).
2. `historyDays` turns each answer into one row per day per product, each chain's average held until it changes and absent on a day its chain had no file or a partial one.
3. `buildChartData` (`detail/utils/price-history/price-history-chart-data.ts`) averages, per product and day, the prices of the selected chains, rounded to cents. Lines are steps that break on a day no selected chain had a price. Each row keeps the raw `YYYY-MM-DD` date; the shared chart shell formats it for the axis and the tooltip.
4. `calculateTotalPriceChange` compares the first and the last day, counting only products priced on both, so a product priced on one side only cannot show a price change no price made.

The period and the selected chains are remembered per list in local storage (`priceHistoryPeriod`, `priceHistoryChains`). The first time, the chain selection is the user's pinned chains that appear in the data, else every chain; it waits until every lookup has settled, so a half loaded list cannot save a wrong default.

**Periods** are 1M, 3M, 1Y and ALL, 3M by default; a stored period that no longer exists, such as the old one week, reads as the default (`toPeriodOption`).

The "Cijene po trgovinama" and "Povijest cijena" tabs only appear when the list has items (`shopping-list-sections.tsx`).

---

## 12. Copying, deleting and sharing

- **All windows about one list** read it with `useKnownShoppingList` (`hooks/use-known-shopping-list.ts`): the list's own answer, or the copy from the overview while that is missing. Only a 404 says the list is gone; any other failure says it did not load, and only when there is no saved copy to work with.
- **Copy** (`?modal=shopping-list/copy&id=`, `use-copy-list-modal.ts`): one request, `POST /api/shopping-lists/{id}/copy`, handled by `ShoppingListCopyService` in a single transaction, so a failure cannot leave a half filled copy behind. The copy button is shown on the list page only to a signed-in caller (`showCopyButton={isSignedIn}`). The modal asks what to carry: the products (on by default), the shopping progress (ticks, chosen chains and captured prices, which move together or not at all; off by default; an item typed by name always keeps the store and price typed for it, since those are part of the item, the owner's call on #720), and the sharing setting (off by default, owner only, enforced on the server). The name is prefilled with a "(Kopija)" suffix that always fits inside the 100 character limit. The details are in [SHARING.md §9](SHARING.md#9-gotchas).
- **Delete** (owner only): soft deletes the list. `useShoppingListMutations.confirmDelete` queues the delete, which hides the list from the index at once, and goes to `/shopping-lists`. A refused delete is told once and the list comes back. Items of a deleted list are left as they are; the list is simply never loaded again.
- **Share**: the owner gets the share modal (`?modal=shopping-list/share&id=`); anyone else passes on the list's URL and a plain text version through the OS share sheet or the clipboard (`shareOrCopy`, `formatShoppingListForSharing`). The text names each item's store the way its store select shows it: the saved chain, else for an unticked item the suggested cheapest one (`suggestedChain`, `hooks/use-list-share-text.ts`), with no marker telling the two apart. The suggestion is read from the product cache, never fetched, because sharing runs inside a tap and a network wait can outlast the browser's permission to open the share sheet; shared from a screen that loaded no prices (a card's long press menu after the cache expired), an unpicked item goes out with no store, as it shows there. Everything about access levels is in [SHARING.md](SHARING.md).

---

## 13. Screens and modals

| Screen or modal                  | File                                                                                                                                        | Notes                                                                                                                                                                     |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Lists index `/shopping-lists`    | `shopping-lists/components/shopping-lists-client.tsx`                                                                                       | Login required. Search by title (`?q=`), newest `updatedAt` first (`sortShoppingListsByRecency`), "Stvori popis za kupnju". A failed load says so and offers to try again |
| List card actions                | `shopping-lists/components/shopping-list-actions-sheet.tsx`, outlet `app/[locale]/components/modal-router/shopping-list-actions-outlet.tsx` | `?modal=shopping-list-actions&id=`, the long press sheet on mobile                                                                                                        |
| List page `/shopping-lists/<id>` | `shopping-lists/detail/components/shopping-list-detail-client.tsx`                                                                          | Access banner, header with actions, info table, then the Proizvodi, Cijene po trgovinama and Povijest cijena tabs                                                         |
| Unavailable list                 | `detail/components/shopping-list-unavailable.tsx`                                                                                           | A 404 (deleted or no longer shared) says so; any other error with nothing cached says the list did not load. Otherwise the list stays on screen                           |
| Create and edit                  | `shopping-lists/components/forms/shopping-list-modal.tsx`                                                                                   | Title only; a localStorage draft (see [STATE-PERSISTENCE.md](STATE-PERSISTENCE.md))                                                                                       |
| Copy                             | `shopping-lists/components/forms/copy-list-modal.tsx`                                                                                       | [§12](#12-copying-deleting-and-sharing)                                                                                                                                   |
| Share                            | `shopping-lists/components/forms/share-list-modal.tsx`                                                                                      | [SHARING.md](SHARING.md)                                                                                                                                                  |
| Add to list                      | `products/components/forms/add-to-shopping-list-form.tsx`                                                                                   | [PRODUCTS.md §10](PRODUCTS.md#10-shopping-list-integration)                                                                                                               |
| Add plain item                   | `products/components/forms/add-plain-item-modal.tsx`                                                                                        | [§5](#5-adding-items-and-merging-duplicates)                                                                                                                              |

The whole `/shopping-lists` subtree is wrapped in `data-sentry-block` (`app/[locale]/(user)/shopping-lists/layout.tsx`), so Sentry Replay never records a list's contents; see [SHARING.md §7](SHARING.md#7-privacy-decisions).

---

## 14. Key files

Frontend paths are under `frontend/src/`. `shopping-lists/` means `features/shopping-lists/`, `detail/` means `features/shopping-lists/detail/` and `products/` means `features/products/`; the pages and the layout stay in `app/[locale]/(user)/shopping-lists/`. Backend paths are under `backend/src/main/java/pingai/`.

| Path                                             | Role                                                                              |
| ------------------------------------------------ | --------------------------------------------------------------------------------- |
| `shoppinglist/ShoppingListMapper.java`           | The one place lists and items become DTOs, with the owner only redaction          |
| `shoppinglist/item/ShoppingListItemMatcher.java` | The merge rule                                                                    |
| `lib/api/shopping-lists/hooks.ts`                | React Query hooks; attaches the mutation keys and the optimism                    |
| `lib/offline/queue/`                             | The durable queue for list, item and watch changes                                |
| `constants/shopping-list.ts`                     | `MAX_SHOPPING_LIST_ITEM_AMOUNT` (999), `MAX_SHOPPING_LIST_ITEM_NAME_LENGTH` (255) |
| `lib/api/shopping-lists/item-merge.ts`           | The device's copy of the merge rule, applied before a queued add                  |
| `shopping-lists/utils/shopping-list-access.ts`   | Client mirror of `ListAccess`                                                     |
| `lib/aisles/`                                    | Default aisle order, the saved order merge (`walkOrder`) and `groupByAisle`       |
| `detail/components/aisles/`                      | Aisle groups and the "Redoslijed odjela" dialog                                   |

---

## 15. Config and env vars

Shopping lists need **no environment variables of their own**. They use what the rest of the app uses: the backend URL and the JWT setup ([AUTH.md](AUTH.md)), the cijene API proxy for prices ([PRODUCTS.md](PRODUCTS.md)), and `NEXT_PUBLIC_APP_URL`, which `shareListUrl` reads through `appUrl()` to build the link it shares.

Fixed settings worth knowing, all in code:

| Setting                            | Value                                                                                         | Where                                           |
| ---------------------------------- | --------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| List read `staleTime`              | 30 s, refetch on focus                                                                        | `lib/api/shopping-lists/hooks.ts`               |
| Shared list polling                | 5 s, then 30 s                                                                                | `lib/api/shopping-lists/shared-list-polling.ts` |
| Product lookup `staleTime`         | 6 h                                                                                           | `detail/utils/product-lookup-query.ts`          |
| Quick add debounce, minimum, limit | 300 ms, 2 characters, 8                                                                       | `detail/hooks/use-quick-add-item.ts`            |
| History periods                    | 1M, 3M (default), 1Y, all                                                                     | `constants/price-history.ts`                    |
| Service worker page cache          | none per list; offline every list address gets the stored list page                           | [PWA.md](PWA.md)                                |
| Response headers                   | `X-Robots-Tag: noindex, nofollow`, `Referrer-Policy: no-referrer` on `/shopping-lists/:path*` | `frontend/next.config.ts`                       |

---

## 16. Libraries

Versions are in `frontend/package.json` and `backend/pom.xml`. The ones whose role is not obvious from the name:

- `@tanstack/react-query-persist-client`, `@tanstack/query-async-storage-persister`: persisting the cache. `idb-keyval`: the list queue's own IndexedDB store.
- `idb-keyval`: the IndexedDB store under the persister.
- `recharts`: the price history chart.
- `@base-ui/react`: the quick add autocomplete (`components/reui/autocomplete.tsx`).

---

## 17. What's automatic vs manual

| Thing                                    | Automatic or manual                                                                            |
| ---------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Merging a duplicate add                  | Automatic: on the device for queued adds, on the server for the legacy POST                    |
| Capturing prices at a tick               | Automatic                                                                                      |
| Choosing a chain per item                | Automatic default: the select shows the cheapest chain, saved only on a pick or a tick         |
| Sending queued changes                   | Automatic at start, on reconnect, on return to the app and after each change                   |
| Live updates on a shared list            | Automatic polling ([SHARING.md §5](SHARING.md#5-the-route))                                    |
| Schema changes                           | A new Flyway file, applied by the `flyway` job on deploy; dropping a column takes two releases |
| Cleaning up soft deleted lists and items | Nothing does it; the rows stay                                                                 |

---

## 18. Tests

Not covered by an automated test: the info table maths against real prices, and the stores tab ranking against live data. Those are checked in the browser.

---

## 19. Gotchas & lessons learned

| Gotcha                                                       | Why it bites, and the fix                                                                                                                                                                                                                     |
| ------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **The merge rule lives in two places**                       | `ShoppingListItemMatcher` merges legacy `POST` adds on the server, `item-merge.ts` merges queued adds on the device. Change both together                                                                                                     |
| **Only the owner adds items**                                | The backend refuses every other level (`error.shoppingList.ownerOnlyAddItems`), and the quick add field is hidden for them. Do not offer an add path to link visitors until membership exists ([SHARING.md §10](SHARING.md#10-not-built-yet)) |
| **The title minimum is the frontend's**                      | The server checks `@NotBlank` and at most 100 characters, so a request from outside the app can store a one or two character title. Titles saved before the 100 limit may be longer, which is why the response schema has no length rule      |
| **Item text is capped at the column width**                  | Every item text field is 255 characters wide. The request refuses longer text with a form error (#703, limits for long text and pins), and the frontend caps the inputs with `MAX_SHOPPING_LIST_ITEM_NAME_LENGTH`. Keep the two equal         |
| **Renaming a query root stops offline persistence**          | `shoppingLists` and `shoppingListItems` must match `cached-query-keys.ts`, or a saved list no longer opens offline                                                                                                                            |
| **Every list change goes through the queue**                 | A write sent around `useListChanges` skips the per-list order, the message about a refusal and the layering on fetches, so a poll could hide it                                                                                               |
| **Ticked items keep old prices**                             | By design: a tick is a receipt. Group subtotals and "Potrošeno" read the captured prices, unticked rows read today's                                                                                                                          |
| **The totals' low and high ends are estimates**              | They are the average minus and plus 10 percent, not real chain prices                                                                                                                                                                         |
| **History keys and `staleTime` must match the product page** | Build them only with `priceHistoryQuery`, or the two charts fetch the same history twice                                                                                                                                                      |
| **Account deletion keeps the lists, not their links**        | `UserService.deleteAccount` anonymises the profile and keeps the lists (owner, 2026-11-11), and `ShoppingListService.onAccountErased` switches every link off, so a link visitor gets the 404 of an unknown list (`AccountErasureTest`)       |
| **Deleting a list leaves its items**                         | Only the list gets `deleted_at`; the items stay live rows, but every route reaches them through their hidden list and answers 404 (`ShoppingListSoftDeleteTest`)                                                                              |
| **The watchlist's discounted list is not transactional**     | It is a create plus one add per product from the browser, unlike the copy endpoint; it cleans up after a partial failure itself                                                                                                               |

---

## 20. Future improvements & TODOs

- [ ] #182 (shared lists live updates): polling shipped in #358; the issue stays open for the push option, Server Sent Events from Spring turned into `invalidateQueries`, quiet when nothing changes.
- [ ] #416 (plain item follow-ups): an optimistic row for quick add and one name matching rule shared by frontend and backend. The server side name length limit came with #703 (limits for long text and pins).
- [ ] #277 (where a whole list is cheapest near you, and what a second store would save) and #270 (a store to store route for a list, in the app and in Google or Apple Maps).
- [ ] #168 (store select blank when price data fails): the price states in [§8](#8-prices-on-the-list-page) replace the blank select with a reason, which may resolve it; unverified in a browser.
- [ ] #154 and #155 (personalise lists with images and colours), #61 (switchable, personalised list views).
- [ ] Membership, adding through a link, attribution in the UI: see [SHARING.md §10](SHARING.md#10-not-built-yet).
