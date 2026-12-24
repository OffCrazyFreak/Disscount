# PingAI: Watchlist and price alerts

A reference for the watchlist (`/watchlist`, "Praćeni proizvodi" in Croatian): how a user follows a product, how the app decides a watched product is cheap, where that shows up, and what the backend does and does not do. Written for someone still learning the codebase.

> **Mental model in one sentence:** the backend stores only the rule ("tell me when this EAN is at least 10 % off"), while the browser fetches today's prices, checks every rule and shows the result, so an alert shows only while the app is open. The price worker already finds and stores alerts on the server too (section 7), but nothing shows or sends them yet.

---

## 1. Quick reference

| Thing                 | Value                                                                                                                                                                                                                 |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Page                  | `/watchlist`, login required (logged out users see a sign-in prompt, not a redirect)                                                                                                                                  |
| Rule modal            | `?modal=watchlist&ean=<ean>` (optional `&type=percentage\|absolute`), opened from a product                                                                                                                           |
| Backend table         | `watchlist_item`, soft deleted                                                                                                                                                                                        |
| Limit                 | 50 entries per person, counted when a new entry is added ([BACKEND.md §7.1](BACKEND.md#71-per-user-limits))                                                                                                           |
| Backend endpoints     | `POST /api/watchlist`, `PUT /api/watchlist/{id}`, `GET /api/watchlist/me`, `GET /api/watchlist/product/{ean}`, `DELETE /api/watchlist/{id}`                                                                           |
| Where alerts are made | In the browser, every time the watched products' prices load                                                                                                                                                          |
| Where alerts appear   | The header bell, the Praćenje nav badge (header, sidebar, bottom nav), the watchlist page                                                                                                                             |
| Server-side alerts    | Found by the price worker after each import and stored in `notification`; nothing shows or sends them yet (#942, price alerts reach shoppers while the app is closed), see [Section 7](#7-alerts-found-on-the-server) |
| Copy                  | `frontend/src/i18n/messages/<locale>/watchlist.json`                                                                                                                                                                  |

---

## 2. How it works end to end

```mermaid
flowchart LR
  U[User on a product] -->|?modal=watchlist| M[Rule modal]
  M -->|POST /api/watchlist| B[(watchlist_item)]
  B -->|GET /api/watchlist/me| W[useWatchedProducts]
  W -->|one query per EAN| C[cijene API proxy]
  C --> D[calculateDiscountInfo]
  D --> R{Rule reached?}
  R -->|yes| N[Bell notifications and the page's discounted list]
  W --> S[Price snapshot in localStorage]
  S --> P[Praćenje badge: drops since last visit]
```

1. The user opens a product and sets a rule. The modal posts it to Spring, which stores it against their account.
2. Anywhere the app needs alert state, `useWatchedProducts` (`lib/watchlist/use-watched-products.ts`) loads the user's rules, groups them by EAN, and runs one product query per EAN through the shared `productByEanQueryOptions`, so the product page, the modal and the watchlist reuse one cache entry.
3. `calculateDiscountInfo` turns each product's chain prices into a baseline and a best price; the threshold helpers compare them with the rule.
4. Two different signals come out of that data: "this product meets your rule" (the bell and the page) and "this product got cheaper since you last looked" (the nav badge). They are separate on purpose, see [Section 6](#6-where-alerts-show-up).

Product data itself (the proxy, caching, the product page) is covered in [PRODUCTS.md](PRODUCTS.md).

---

## 3. Storage and API

The backend stores the rule and never a price. Entity `WatchlistItem` (`backend/src/main/java/pingai/watchlist/WatchlistItem.java`), table `watchlist_item`:

| Column                     | Meaning                                                              |
| -------------------------- | -------------------------------------------------------------------- |
| `id`                       | UUID                                                                 |
| `user_id`                  | The owner (`app_user`)                                               |
| `product_api_id`           | The product's EAN, at most 255 characters (the column width)         |
| `watch_type`               | `PERCENTAGE` or `ABSOLUTE` (stored as a string)                      |
| `threshold_value`          | The number the user typed: percent, or euros                         |
| `created_at`, `updated_at` | Stamped with `Timestamps.nowUtc()` in `@PrePersist` and `@PreUpdate` |
| `deleted_at`               | Soft delete marker                                                   |

| Method and path                             | What it does                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /api/watchlist`                       | Upsert: if the caller already has a live rule of that type for that EAN, only its threshold changes; otherwise a new row                                                                                                                                                                                                                                                                                                                                                      |
| `PUT /api/watchlist/{id}`                   | Create or update under an id the device chose, so a replay lands once (issue #80, Audit offline functionality and test it end to end). The same rule holds: when the caller already watches that EAN with that type under another id, that row's threshold changes and the answer carries its id, which the device takes over. A deleted id or another user's id answers 404, so a replay never revives a removed rule. `POST` stays for installed apps that have not updated |
| `GET /api/watchlist/me`                     | The caller's live rules                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `GET /api/watchlist/product/{productApiId}` | The caller's live rules for one EAN (up to two, one per type)                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `DELETE /api/watchlist/{id}`                | Soft delete. A repeat delete answers 204: a native lookup bypasses `@SQLRestriction` and finds the already deleted row, whose `deleted_at` stays unchanged; another user's id answers 404 like an unknown one                                                                                                                                                                                                                                                                 |

All five need a signed-in session; the browser reaches them through the backend proxy ([BACKEND-PROXY.md](BACKEND-PROXY.md)). Every query in `WatchlistItemRepository` is scoped by `user.id`, and `WatchlistGuard` checks the item's owner before the delete runs ([BACKEND.md section 5.2](BACKEND.md#52-owner-scoped-methods-guard-beans)); `WatchlistItemOwnershipTest` pins both. The frontend parses every response through `watchlistItemDtoSchema` (`lib/api/schemas/lists/watchlist.ts`), so a changed field fails loudly at the service boundary.

**Account deletion keeps the rows.** `UserService.deleteAccount` anonymises the profile and leaves watchlist rules in place, as the owner decided on 2026-11-11 (#202); `AccountErasureTest` asserts the rule survives. The full erasure flow is in [AUTH.md](AUTH.md#13-gotchas-and-lessons).

---

## 4. Setting a rule

The rule modal (`features/products/components/forms/watchlist/watchlist-item-modal.tsx`, with `watchlist-type-picker.tsx`, `watchlist-threshold-input.tsx` and the hook `use-watchlist-item-form.ts`) offers two kinds of rule:

| Type         | Label idea               | Range enforced in the form | Default when not yet tracked                                       |
| ------------ | ------------------------ | -------------------------- | ------------------------------------------------------------------ |
| `PERCENTAGE` | "discount is at least %" | 1 to 99                    | 10                                                                 |
| `ABSOLUTE`   | "price drops by €"       | 0.1 to 999                 | 10 % of the average price, clamped to the range; 1 € with no price |

- A product can carry one rule of each type, so "10 % off or 0.50 € off" is two rows.
- The ranges and defaults live in `features/products/utils/watchlist-thresholds.ts`. The backend checks that the value is positive (`@Positive` on `WatchlistItemRequest`) and that a `PERCENTAGE` rule is at most 100 (`@PercentageAtMostHundred`, reported on `thresholdValue`, #703 limits for long text and pins). An `ABSOLUTE` rule has no upper limit on the server, so a client other than ours could store 5000 €.
- `parseThreshold` accepts the whole string or nothing, so "10abc" is invalid rather than read as 10.
- The product page's watchlist toggle (`features/products/components/info/watchlist-action-button.tsx`) opens the modal; the watchlist page's own button (`features/watchlist/components/watchlist-action-button.tsx`) edits or removes.

---

## 5. When a rule fires

All of this runs in the browser (`lib/watchlist/`).

1. **Scope.** If the user has pinned stores (Postavke, Preference), only those stores' chains count. Otherwise every chain counts. See [SETTINGS.md](SETTINGS.md#5-preference-pinned-stores-places-and-language).
2. **Baseline and best price.** `calculateDiscountInfo` (`watchlist-discount-utils.ts`) takes the mean of `avg_price` over every chain as the baseline, and the cheapest chain's `min_price` as today's price. Only today's price is limited to the scope above; the baseline always spans every chain.
3. **Compare.** `isWatchThresholdReached` (`watchlist-threshold-utils.ts`) fires when today's price is below the baseline and the saving is at least the threshold, in euros for `ABSOLUTE` or percent for `PERCENTAGE`. `isAnyWatchThresholdReached` treats a product as discounted when any one of its rules fires.

So "discount" here means "cheaper than the average across chains", not a sale price from the shop. Basing it on price history instead is #63.

---

## 6. Where alerts show up

There are two signals, and they answer different questions.

**Rule matches: the bell.** `useWatchlistNotifications` (`context/notifications/use-watchlist-notifications.ts`) calls `buildWatchlistNotifications` (`context/notifications/build-watchlist-notifications.ts`), which lists every product with a firing rule, the stores where it fires sorted by saving, and a summary (total saving and percent). The header bell (`components/custom/notifications/notifications-dropdown.tsx`) renders it. Every entry is marked new, because nothing stores read state. The landing page can open the bell through `requestOpenMenu` ([LANDING.md](LANDING.md)).

**Price drops since the last visit: the Praćenje badge.** `useWatchlistPriceDropCount` (`lib/watchlist/use-watchlist-price-drop-count.ts`) counts watched products whose best in-scope price is lower than when the user last opened `/watchlist` on this device. It does not look at the rules at all.

- The baseline is a per-user snapshot in localStorage (`watchlistPriceSnapshots` under the shared `pingai_app` key, helpers in `utils/browser/storage/watchlist.ts`), prices stored in whole cents so float noise never reads as a drop.
- Visiting `/watchlist` with the tab visible resets every baseline to today's price, so the badge clears. A change of pinned stores also resets it, since the prices are no longer comparable.
- A product seen for the first time gets a baseline without counting; a product whose price failed to load keeps its old one; an unwatched product is dropped.
- The snapshot is merged against a fresh localStorage read and listens to `storage` events, so two tabs do not overwrite each other's visit.
- It is not written until the user's pinned stores are known, because an unknown scope would read as "every chain" and rebase away drops not yet seen.
- Signing out or switching accounts deletes the snapshot through `lib/offline/cache/purge.ts`.
- The header, sidebar and bottom nav show the count as a badge. `PriceDropStatus` (`features/watchlist/components/price-drop-status.tsx`), mounted once in the locale layout, announces later changes in a polite status region; the first settled count after load or sign-in is silent.

The hook's own comment calls it a stand-in until the server inbox (#222) can return an unseen count shared across devices.

---

## 7. Alerts found on the server

The first server-side step of #942 (price alerts reach shoppers while the app is closed): the price worker works out who should hear about what, with a better rule than the browser's, and stores it. Until the bell reads these rows, users see only the browser's alerts of sections 5 and 6.

**When.** `node dist/alerts/main.js` runs in the worker's container every 10 minutes from 8:00 to 23:50, apart from the import, with its own lock. It does nothing while an import still writes, because an import commits its prices before it joins changed barcodes, and nothing when the newest price version is already in `alert_run`.

**The rule** (`worker/src/alerts/`, owner 2026-12-23). For each watch it takes the cheapest chain average among the person's pinned chains, or among all chains when nothing is pinned, and compares it with the middle value of the same number over the 30 days before. With under 14 days of prices there is no usual price and no alert. Any one of a product's rules is enough. An old and a new barcode of one product are one watch, with the rules of both.

**One alert per offer.** An offer is news when it starts, at the earliest 7 days after the last alert for that product, or at any time when the price is 5% under the last alert. A new watch, or one whose rules or pinned stores changed, starts from the prices shown at that moment, and an offer that was already running is never news. The very first run did this for everyone. A chain missing from a day's file keeps its last price, so a missing file neither starts nor ends an offer.

**One table for every message** (owner, 2026-12-24: "A general list of messages"). `notification` holds what the bell, push and email will show, one row per message with a `kind`: `PRICE_DROP` now, and `CARD_EXPIRY` once saved cards warn about their date. A row is open while it is true, and at most one is open per person, kind and `subject` (the product's main key).

- A watch on offer has an open row with the usual price and every shop on offer in `data`: `{ name, sizeAmount, sizeUnit, usualCents, priceDate, shops: [{ chain, avgCents, lowestCents, isSale }] }`, cheapest shop first. Each new price version refreshes it.
- `news_at` says when it last became news. It is empty when the row opened silently, and while it is empty the row does not count as new and is not sent. A silent row becomes news when the price falls 5% under the last alert, or under the price the watch started from. News empties `seen_at` and `pushed_on`; a silent refresh keeps them.
- `ended_at` closes a row when the offer ends, when no shop sells the product any more, when the watch is removed, and when its barcode is joined to another. Removed watches are found on every run, so usually within 10 minutes during the day, or once a running import is done. When a sold out product returns at the same price, a new row opens silently.
- Closed rows are deleted 90 days after they closed.
- A run reads and writes in one snapshot, so it starts again, up to three times, when a person marks a row seen meanwhile.
- `price_alert`, the table before this one, is empty and unused; a later release drops it.

| Table          | Holds                                                                                                                                                  |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `watch_state`  | one row per person and product: today's best and usual price, whether an offer runs, the last alert, and a hash of the settings it was worked out with |
| `notification` | one row per message, as above                                                                                                                          |
| `alert_run`    | one row per price version worked through                                                                                                               |

The worker's login may read who watches what and at which chains and every notification, never a person's name or address (`db/database-roles.sql`), and logs only counts. Deleting an account deletes its rows in both tables at once (`NotificationErasure`). Which chains a pinned store stands for is decided twice, in the app and in the worker, and `contracts/pinned-chain-cases.json` tests both.

---

## 8. The watchlist page

`app/[locale]/(user)/watchlist/page.tsx` is a server component that only sets metadata and reads `?q=`; everything else is `WatchlistClient`.

- **Tabs.** A `SectionTabs` bar with "Praćeni" (the user's products) and, only once there are any, "Prijedlozi" (suggestions), so a loading section never flashes an empty tab.
- **Search.** The search bar filters by product name and brand through the shared matcher ([SEARCH.md](SEARCH.md)); it is disabled while the list is empty.
- **Header.** Item count, a "last synced" time (the newest `dataUpdatedAt` among the product queries), and the "create a list from discounted items" button (`create-discounted-list-button.tsx`). That button makes a dated shopping list and adds each discounted product with its own request; it is not transactional, so when some adds fail it deletes the new list again, or keeps it and says so when that delete fails too ([SHOPPING-LISTS.md](SHOPPING-LISTS.md)).
- **Order.** Once every product has loaded, the list is grouped by aisle (`watchlist-aisle-groups.tsx`, `groupByAisle` in `lib/aisles/group-by-aisle.ts`) in the default walk order, with "Ostalo" last for products no checked label or sure guess places (owner, 2026-12-12: "Group by aisle too"). Inside each aisle `sortWatchlistItemsByDiscount` puts products that meet a rule first, then the biggest saving, using the pinned-store scope when there is one. Until then the list shows in that order ungrouped.
- **Suggestions.** `use-watchlist-suggestions.ts` takes every EAN on the user's shopping lists (`GET /api/shopping-lists/items`) that is not watched yet, loads each product, and ranks them by search relevance first, then by how many list rows carry the EAN, then by discount.
- **Failures.** A product whose refetch fails keeps its cached prices on screen; only a product with no data shows an error.

---

## 9. Offline and caching

- The `watchlist` query root is persisted to IndexedDB (`lib/offline/cache/cached-query-keys.ts`), so the list renders offline from the last fetch. Product prices come from the persisted `cijene` cache ([PRODUCTS.md](PRODUCTS.md#11-caching-and-offline)).
- Adding, changing and removing a watch go through the durable list queue (`useWatchlistChanges` in `lib/api/watchlist/hooks.ts`, [PWA.md §6](PWA.md#6-offline-writes-queue-and-replay)), from the product modal and the watchlist page alike. The watch shows at once, and the watched product gets a red "Nije spremljeno" chip if the server refuses it.
- A new watch gets its id on the device and is sent as `PUT /api/watchlist/{id}`. Saving the same product and type again reuses the id already on screen. When the server answers another id, because that product and type were already watched, the queue takes that id over at once, in the waiting changes and in the cache, so a removal queued after it reaches the right row.
- The watchlist query functions layer waiting changes on every answer, and a sent change invalidates the whole `["watchlist"]` root, which refreshes `me` and every by-product query.

---

## 10. What is automatic vs manual

| Task                                     | Automatic or manual       | Notes                                                                           |
| ---------------------------------------- | ------------------------- | ------------------------------------------------------------------------------- |
| Checking rules against prices            | Automatic, in the browser | Whenever the watched products load: any page with the bell or the badge         |
| Finding alerts on the server             | Automatic                 | The price worker, every 10 minutes ([Section 7](#7-alerts-found-on-the-server)) |
| Telling the user while the app is closed | Not built                 | No push or email; see [Section 15](#15-future-improvements-and-todos)           |
| Resetting the price-drop badge           | Automatic                 | On a visible visit to `/watchlist`, or a change of pinned stores                |
| Sending offline adds and removes         | Automatic                 | The durable list queue, at start, on reconnect and on return to the app         |
| Purging soft-deleted rows                | Not built                 | Soft-deleted rules stay in the table                                            |
| Changing threshold ranges                | Manual code change        | `watchlist-thresholds.ts`; the backend only caps a percentage at 100            |

---

## 11. Key files

| Path                                                                                                    | Role                                                                          |
| ------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| `frontend/src/features/products/components/forms/watchlist/watchlist-*.tsx`                             | The rule modal, type picker and threshold input                               |
| `frontend/src/features/products/utils/watchlist-thresholds.ts`                                          | Ranges, defaults, threshold parsing                                           |
| `frontend/src/context/notifications/use-watchlist-notifications.ts`, `build-watchlist-notifications.ts` | The bell's notification list and summary                                      |
| `worker/src/alerts/`                                                                                    | Finding alerts on the server: reading, the rule, one alert per offer, writing |
| `backend/src/main/java/pingai/notification/`                                                            | The notification and watch state entities and their erasure                   |
| `frontend/src/utils/browser/storage/watchlist.ts`                                                       | The localStorage snapshot store, cached for `useSyncExternalStore`            |

---

## 12. Config, env vars and libraries

No environment variables or feature flags. The watchlist uses the app's common stack, versions from `frontend/package.json`, the lockfile and `backend/pom.xml`:

| Library                      | Version                   | Used for                                    |
| ---------------------------- | ------------------------- | ------------------------------------------- |
| `@tanstack/react-query`      | `^5.108.4` (lock 5.108.6) | Rule and product queries, offline mutations |
| `react-hook-form`, `zod`     | `^7.90.0`, `^4.1.13`      | The rule modal and response parsing         |
| `spring-boot-starter-parent` | `4.2.1`                   | The backend                                 |

---

## 13. Tests

`build-watchlist-notifications.test.ts` covers the bell's grouping. `worker/src/alerts/alert-rules.test.ts` covers the server's rule with plain numbers, and `find-alerts.test.ts` whole runs on a real Postgres. The threshold modal's ranges have no dedicated test.

---

## 14. Gotchas and lessons learned

| Gotcha                                              | Why it bites                                                                                                        | What to do                                                                                               |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| **The badge and the bell measure different things** | The badge counts drops since the last visit; the bell lists rule matches. A product can be in one and not the other | Debug the right hook: `useWatchlistPriceDropCount` or `useWatchlistNotifications`                        |
| **Ranges are mostly frontend only**                 | The server accepts any positive number up to 100 for a percentage and any positive number in euros                  | A new client must apply `watchlistLimits` itself                                                         |
| **Re-adding after a delete makes a new row**        | The upsert only matches live rows, so the soft-deleted one stays behind                                             | Expected; history is not reused                                                                          |
| **One product query per watched EAN**               | A long watchlist means many parallel upstream calls on every page with the bell                                     | Fine at today's sizes; a batched endpoint upstream would fix it (#45 covers history, not current prices) |
| **The snapshot needs a known scope**                | Writing before pinned stores load would rebase against every chain                                                  | Keep the `isScopeKnown` guard                                                                            |

---

## 15. Future improvements and TODOs

- [ ] #222: move alerts to a server-side notification inbox with read state, shared by in-app, push and email. This is the planned replacement for both browser-only signals above.
- [ ] #221: deliver alerts as Web Push notifications. #216: build a compliant email alert path; push and email start switched off for everyone since V37. Both need a job that checks prices, which does not exist yet; the plan is in #942 (price alerts reach shoppers while the app is closed).
- [ ] #63: base discount detection on price history instead of the cross-chain average. #278: show sale prices.
- [ ] Sorting controls on the watchlist are part of the sorting rework noted in [SEARCH.md](SEARCH.md#12-future-improvements--todos).
