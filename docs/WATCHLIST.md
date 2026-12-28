# PingAI: Watchlist and price alerts

A reference for the watchlist (`/watchlist`, "Praćeni proizvodi" in Croatian): how a user follows a product, how the app decides a watched product is cheap, where that shows up, and what the backend does and does not do. Written for someone still learning the codebase.

> **Mental model in one sentence:** the backend stores the rule ("tell me when this EAN is at least 10 % off"), the price worker compares each new price list with what the product usually costs in the person's shops and keeps the result, and the bell, the watchlist page and the Praćenje badge all show that one result. While the app is closed, push and a weekly email tell people who turned them on ([PUSH.md](PUSH.md), [EMAIL.md](EMAIL.md)).

---

## 1. Quick reference

| Thing                  | Value                                                                                                                                                                                                      |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Page                   | `/watchlist`, login required (logged out users see a sign-in prompt, not a redirect)                                                                                                                       |
| Rule modal             | `?modal=watchlist&ean=<ean>` (optional `&type=percentage\|absolute`), opened from a product                                                                                                                |
| Backend table          | `watchlist_item`, soft deleted                                                                                                                                                                             |
| Limit                  | 50 entries per person, counted when a new entry is added ([BACKEND.md §7.1](BACKEND.md#71-per-user-limits))                                                                                                |
| Backend endpoints      | `POST /api/watchlist`, `PUT /api/watchlist/{id}`, `GET /api/watchlist/me`, `GET /api/watchlist/product/{ean}`, `DELETE /api/watchlist/{id}`; `GET /api/notifications/me`, `PUT /api/notifications/me/seen` |
| Where offers are found | On the server, by the price worker, every 10 minutes from 8:00 to 23:50 ([Section 7](#7-alerts-found-on-the-server))                                                                                       |
| Where offers appear    | The header bell, the Praćenje nav badge (header, sidebar, bottom nav), the watchlist page                                                                                                                  |
| Copy                   | `frontend/src/i18n/messages/<locale>/watchlist.json`                                                                                                                                                       |

---

## 2. How it works end to end

```mermaid
flowchart LR
  U[User on a product] -->|?modal=watchlist| M[Rule modal]
  M -->|PUT /api/watchlist/id| B[(watchlist_item)]
  B --> K[Price worker, every 10 minutes]
  H[(Price history)] --> K
  K --> S[(watch_state: today's and usual price)]
  K --> N[(notification: running offers)]
  S --> E[GET /api/notifications/me]
  N --> E
  E --> L[Bell, watchlist page, Praćenje badge]
```

1. The user opens a product and sets a rule. The modal saves it through the offline queue, and Spring stores it against their account.
2. The price worker judges every rule against the product's own usual price and keeps two things: today's and the usual price of every watched product, and one open row per running offer, with a price for every shop.
3. `useBellQuery` (`lib/api/notifications/hooks.ts`) loads both in one answer, read in one snapshot, so no two places in the app can show different prices.
4. `useWatchedProducts` (`features/watchlist/hooks/use-watched-products.ts`) still loads each watched product, now only for its name, brand, aisle and photo.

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
- An `ABSOLUTE` rule stays under the product's average price of today, for the buttons and for typing (`watchlistLimits`), because an alert for a saving as big as the price would never come (owner, 2026-12-24). With no price known only the fixed range holds, a product at 0.10 € or less can still have the least rule, and rules saved before stay as they are.
- `parseThreshold` accepts the whole string or nothing, so "10abc" is invalid rather than read as 10.
- The product page's watchlist toggle (`features/products/components/info/watchlist-action-button.tsx`) opens the modal; the watchlist page's own button (`features/watchlist/components/item/watchlist-action-button.tsx`) edits or removes.

---

## 5. When a rule fires

The price worker decides, see [Section 7](#7-alerts-found-on-the-server): a rule fires when the chain's average price today is at least the person's percent or euros under the usual price of the last 30 days in their shops. The browser repeats only the last comparison, in `features/watchlist/utils/is-rule-met.ts`, to colour the badge of each rule on its card.

Every stated percent uses the chain's average price, as the rule does. The price shown is the chain's cheapest store, with "od" in front when its stores differ (`components/custom/price/shop-price-text.tsx`), so the two shown prices can differ by more than the stated percent.

---

## 6. Where alerts show up

**The bell** (`components/custom/notifications/notifications-popover.tsx`, owner 2026-12-24). It answers which shop is worth going to, so it groups by shop (`lib/notifications/group-by-shop.ts`): the shop with the most offers first, and a product on offer in two shops under both. Each shop shows its two biggest savings and "i još N", and the whole block is one link to the watchlist page with that shop first. With nothing pinned every chain counts, so the first five shops show, the rest open with a tap, and a line invites the person to choose their shops. The landing page can open the bell through `requestOpenBell` ([LANDING.md](LANDING.md)).

**New.** An offer is new until the person has looked. Opening the bell, or having the offer listed on `/watchlist` with the tab visible, marks it as seen (`use-mark-news-seen.ts`); offers behind the suggestions tab, a search or a spinner stay new. The app sends the row's id with the `newsAt` it showed, because a further price fall is news again under the same id, and only that news is marked. It waits for the server's fresh answer, so nothing is marked offline. The number clears at once on this device and on the others with their next answer. When the server never hears of it, the next answer brings the number back. The "novo" marks stay until the bell closes.

**Ending cards** (`expiring-cards-list.tsx`) stand above the shops in a section of their own, because a busy day would push them out of sight while opening the bell counts them as seen (owner, 2026-12-24: "A: on top"). The device counts the days from the date, so a bell saved offline stays right, and a tap opens the card. With a card and no offer, one line says that nothing is cheaper, or that nothing is watched yet. The number on the bell counts new products and new cards.

**The Praćenje badge** shows the number of new products (`useNewPriceDrops`, `lib/notifications/use-new-price-drops.ts`), and `price-drop-status.tsx` announces a change of it.

---

## 7. Alerts found on the server

The first server-side step of #942 (price alerts reach shoppers while the app is closed): the price worker works out who should hear about what, and stores it. The bell and the watchlist page show what it stored.

**When.** `node dist/alerts/main.js` runs in the worker's container every 10 minutes from 8:00 to 23:50, apart from the import, with its own lock. It does nothing while an import still writes, because an import commits its prices before it joins changed barcodes, and when the newest price version is already in `alert_run` it only gives new and changed watches their first price.

**The rule** (`worker/src/alerts/`, owner 2026-12-23). For each watch it takes the cheapest chain average among the person's pinned chains, or among all chains when nothing is pinned, and compares it with the middle value of the same number over the 30 days before. With under 14 days of prices there is no usual price and no alert. Any one of a product's rules is enough. An old and a new barcode of one product are one watch, with the rules of both.

**Before delivery.** Push and weekly email compare the current watch rules and pinned chains with those used to calculate the offer. If they differ when the message is claimed, the offer waits for recalculation, and the weekly email waits as a whole so that offer is not passed over. A missing or inactive offer cannot go out.

**One alert per offer.** An offer is news when it starts, at the earliest 7 days after the last alert for that product, or at any time when the price is 5% under the last alert. A new watch, or one whose rules or pinned stores changed, starts from the prices shown at that moment, and an offer that was already running is never news. The very first run did this for everyone. A chain missing from a day's file keeps its last price, so a missing file neither starts nor ends an offer.

**One table for every message** (owner, 2026-12-24: "A general list of messages"). `notification` holds what the bell, push and email will show, one row per message with a `kind`: `PRICE_DROP`, written by the worker, and `CARD_EXPIRY`, written by the backend. A row is open while it is true, and at most one is open per person, kind and `subject` (the product's main key, or the card's id and date).

- A watch on offer has an open row with the usual price and every shop on offer in `data`: `{ name, sizeAmount, sizeUnit, usualCents, priceDate, shops: [{ chain, avgCents, lowestCents, isSale }] }`, cheapest shop first. Each new price version refreshes it.
- `news_at` says when it last became news. It is empty when the row opened silently, and while it is empty the row does not count as new and is not sent. A silent row becomes news when the price falls 5% under the last alert, or under the price the watch started from. News empties `seen_at` and `pushed_on`; a silent refresh keeps them.
- `ended_at` closes a row when the offer ends, when no shop sells the product any more, when the watch is removed, and when its barcode is joined to another. Removed watches are found on every run, so usually within 10 minutes during the day, or once a running import is done. When a sold out product returns at the same price, a new row opens silently.
- Closed rows are deleted 90 days after they closed.
- A run reads and writes in one snapshot, so it starts again, up to three times, when a person marks a row seen meanwhile.

| Table          | Holds                                                                                                                                                  |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `watch_state`  | one row per person and product: today's best and usual price, whether an offer runs, the last alert, and a hash of the settings it was worked out with |
| `notification` | one row per message, as above                                                                                                                          |
| `alert_run`    | one row per price version worked through                                                                                                               |

The worker's login may read who watches what and at which chains and every notification, never a person's name or address (`db/database-roles.sql`), and logs only counts. Deleting an account deletes its rows in both tables at once (`NotificationErasure`). Which chains a pinned store stands for is decided twice, in the app and in the worker, and `contracts/pinned-chain-cases.json` tests both.

**Saved cards** (`CardExpiryNotices`, owner 2026-12-24: a warning 7 days ahead, once, for every card with a date). The backend writes these rows, because the worker cannot read cards.

- A row is open from 7 days before the card's date until the end of that day in Croatia, for a card that is not archived. The bell hides it at midnight by its date; the hourly job closes the row after that. Its subject is the card's id and date, so a new date is a new message.
- `CardExpiryJob` runs hourly and opens rows as news. Saving a card or taking it out of the archive checks that person's cards at once and opens that card's row silently, because they have the card in front of them; another card that is due is still news. Both only change what differs, so a missed run repairs itself.
- A closed row opens again as seen, so an archived card that comes back is not news twice. Deleting a card deletes its rows, because they hold its name.
- Writes take the same lock as every card write. The job deletes them 90 days after they end, because the worker, which clears every old row, does not run everywhere; `find-alerts.test.ts` checks that it leaves an open one alone.

**Reading it.** `GET /api/notifications/me` (`BellService`) answers `priceDrops`, the open rows of offers, `expiringCards`, the open rows of cards, and `watchedPrices`, today's best and the usual price per watched barcode. Offers and prices are joined to the person's live watches, so a removed one is gone at once, and a joined barcode answers under the one the person watches. A watch without a price has not been checked yet. `PUT /api/notifications/me/seen` takes at most 500 pairs of `id` and `newsAt`, and marks the caller's own rows whose news is still that one.

---

## 8. The watchlist page

`app/[locale]/(user)/watchlist/page.tsx` is a server component that only sets metadata and reads `?q=`; everything else is `WatchlistClient`.

- **Tabs.** A `SectionTabs` bar with "Praćeni" (the user's products) and, only once there are any, "Prijedlozi" (suggestions), so a loading section never flashes an empty tab.
- **Search.** The search bar filters by product name and brand through the shared matcher ([SEARCH.md](SEARCH.md)); it is disabled while the list is empty.
- **Failed load.** With nothing saved to show, the page says loading failed and offers to try again, and leaves out the suggestions, which could name products already watched.
- **Header.** A "last synced" time (when the prices were last loaded) and the "Stvori popis" button (`create-discounted-list-button.tsx`). It makes a dated shopping list and adds each product on offer with its own request, with a shop saved on it (`pick-shop.ts`): the shop tapped in the bell when the product is on offer there, else its cheapest shop on offer (owner, 2026-12-24: "All three, split by shop"). It is not transactional, so when some adds fail it deletes the new list again, or keeps it and says so when that delete fails too ([SHOPPING-LISTS.md](SHOPPING-LISTS.md)).
- **One shop first.** `?shop=<chain>` (`utils/links/watchlist-links.ts`), which the bell links to, puts that shop's offers on top with its own prices, and every other product under "Ostali praćeni proizvodi" (`split-by-shop.ts`). A shop with nothing on offer leaves the normal page.
- **The price on a card** (`watched-price.tsx`). Today's best price in the person's shops, with the percent when it is an offer, and the usual price under it. It says so when the product was not checked yet, when there are under 14 days of prices, and when none of their shops sells it. With nothing pinned the card asks for the shops in place of the price (owner, 2026-12-24: "Keep Postavi preference"), except in the view of one shop.
- **Order.** Once every product has loaded, the list is grouped by aisle (`watchlist-aisle-groups.tsx`, `groupByAisle` in `lib/aisles/group-by-aisle.ts`) in the default walk order, with "Ostalo" last for products no checked label or sure guess places (owner, 2026-12-12: "Group by aisle too"). Inside each aisle `sortWatchedItems` puts products on offer first, then the biggest saving against the usual price. Until then the list shows in that order ungrouped.
- **Suggestions.** `use-watchlist-suggestions.ts` takes every EAN on the user's shopping lists (`GET /api/shopping-lists/items`) that is not watched yet, loads each product, and ranks them by search relevance first, then by how many list rows carry the EAN, then by name. Nobody watches them, so they have no usual price and show only today's price in the person's shops (`suggestion-price.tsx`).
- **Failures.** Prices and products that fail to refresh keep what was loaded before. A product or price that never loaded says so ("Proizvod se nije učitao" in place of the name, "Nije učitano" in gray in place of the price), with one line and a retry above the list; only a 404 says "Proizvod nije dostupan". The watch window uses the saved watchlist when its own check fails, and says so when there is none (`haveWatchesFailed`).

---

## 9. Offline and caching

- The `watchlist` and `notifications` query roots are persisted to IndexedDB (`lib/offline/cache/cached-query-keys.ts`), so the page and the bell render offline from the last answer. Names and photos come from the persisted `cijene` cache ([PRODUCTS.md](PRODUCTS.md#11-caching-and-offline)).
- Adding, changing and removing a watch go through the durable list queue (`useWatchlistChanges` in `lib/api/watchlist/hooks.ts`, [PWA.md §6](PWA.md#6-offline-writes-queue-and-replay)), from the product modal and the watchlist page alike. The watch shows at once, and a refusal by the server is told once, then the change is dropped.
- Removing the last rule of a product takes its offer out of the saved bell at once, unless the offer is still watched under another barcode.
- A new watch gets its id on the device and is sent as `PUT /api/watchlist/{id}`. Saving the same product and type again reuses the id already on screen. When the server answers another id, because that product and type were already watched, the queue takes that id over at once, in the waiting changes and in the cache, so a removal queued after it reaches the right row.
- The watchlist query functions layer waiting changes on every answer, and a sent change invalidates the whole `["watchlist"]` and `["notifications"]` roots. Saving other pinned shops refetches the bell too.

---

## 10. What is automatic vs manual

| Task                                         | Automatic or manual                                                                                                                               | Notes                                                                           |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| Finding offers                               | Automatic                                                                                                                                         | The price worker, every 10 minutes ([Section 7](#7-alerts-found-on-the-server)) |
| Telling the user while the app is closed     | Push, at most one a day, for people who turned it on ([PUSH.md](PUSH.md)), and a weekly email for those who turned that on ([EMAIL.md](EMAIL.md)) |                                                                                 |
| Clearing the number on the bell and Praćenje | Automatic                                                                                                                                         | On opening the bell or a visible visit to `/watchlist`                          |
| Sending offline adds and removes             | Automatic                                                                                                                                         | The durable list queue, at start, on reconnect and on return to the app         |
| Purging soft-deleted rows                    | Not built                                                                                                                                         | Soft-deleted rules stay in the table                                            |
| Changing threshold ranges                    | Manual code change                                                                                                                                | `watchlist-thresholds.ts`; the backend only caps a percentage at 100            |

---

## 11. Key files

| Path                                                                        | Role                                                                          |
| --------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| `frontend/src/features/products/components/forms/watchlist/watchlist-*.tsx` | The rule modal, type picker and threshold input                               |
| `frontend/src/features/products/utils/watchlist-thresholds.ts`              | Ranges, defaults, threshold parsing                                           |
| `frontend/src/lib/notifications/group-by-shop.ts`                           | The bell's order: shops, and offers in each                                   |
| `worker/src/alerts/`                                                        | Finding alerts on the server: reading, the rule, one alert per offer, writing |
| `backend/src/main/java/pingai/notification/`                                | `BellService` and its endpoints, the entities and their erasure               |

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

`group-by-shop.test.ts` and `notifications-popover.test.tsx` cover the bell, `watchlist-list.test.tsx` every state of a card and the view of one shop, `create-discounted-list-button.test.tsx` the shop saved on each product, and `BellApiTest` the endpoints on a real Postgres. `worker/src/alerts/alert-rules.test.ts` covers the server's rule with plain numbers, and `find-alerts.test.ts` whole runs on a real Postgres. The threshold modal's ranges have no dedicated test.

---

## 14. Gotchas and lessons learned

| Gotcha                                                  | Why it bites                                                                                                                                                                           | What to do                                                                       |
| ------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| **A new watch has no price yet**                        | The worker writes the state on its next run, at most 10 minutes later during the day and at 8:00 after a night                                                                         | The card says prices are being checked; do not treat a missing price as an error |
| **New pinned shops change prices with a delay**         | Prices are stored per person by the worker, for the shops pinned at its last run, so the bell and the page show the old shops for up to 10 minutes, or until 8:00 after a night change | Expected; a pinned shop change refetches the bell but cannot speed up the worker |
| **Ranges are mostly frontend only**                     | The server accepts any positive number up to 100 for a percentage and any positive number in euros                                                                                     | A new client must apply `watchlistLimits` itself                                 |
| **Re-adding after a delete makes a new row**            | The upsert only matches live rows, so the soft-deleted one stays behind                                                                                                                | Expected; history is not reused                                                  |
| **One product query per watched EAN**                   | A long watchlist means many parallel calls on the watchlist page                                                                                                                       | Fine at the limit of 50; the bell no longer needs them                           |
| **The two shown prices do not give the stated percent** | The shown price is the cheapest store, the percent uses the chain's average                                                                                                            | Expected, see [Section 5](#5-when-a-rule-fires)                                  |

---

## 15. Future improvements and TODOs

- [x] #216 (email alerts and consent): the weekly email, see [EMAIL.md](EMAIL.md).
- [ ] #278: show sale prices.
- [ ] Sorting controls on the watchlist are part of the sorting rework noted in [SEARCH.md](SEARCH.md#12-future-improvements--todos).
