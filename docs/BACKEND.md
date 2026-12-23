# PingAI: Spring Backend Guide

A reference for how the Spring Boot backend is laid out and which rules hold it together, written for someone new to Spring. It covers the package layout, the rules between packages, transactions, security, soft delete, errors and tests. Feature behaviour (cards, lists, photos) lives in each feature's own doc; this file is about the frame they share.

> **Mental model in one sentence:** the backend is one Java package per feature, split into topic folders when it grows, each hiding its internals behind package-private classes, talking to other features only through a few public classes and user ids, with security checked twice (a URL rule for admin routes, and a guard bean in front of every admin and owner-scoped service method) and every error answered as the same translated problem response.

The layout and its rules come from #429 (Spring backend restructure), built in steps R1 to R13. This doc describes the state after R11.

---

## 1. Quick reference

| Thing        | Value                                                                                                                                                                                     |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Source       | `backend/src/main/java/pingai/`                                                                                                                                                           |
| Framework    | Spring Boot 4.2 on Java 21, Hibernate 7.4, Spring Security 7 as an OAuth2 resource server                                                                                                 |
| Database     | PostgreSQL 17 in every environment, H2 in most tests                                                                                                                                      |
| Schema       | The `app` schema; Flyway SQL files in `src/main/resources/db/migration`, run by the one-shot `flyway` job as the migrator; Hibernate only validates                                       |
| Checks       | `mvn -B verify` in `backend/` (needs Docker for the PostgreSQL tests)                                                                                                                     |
| Who calls it | Only the Next.js server: its proxy turns the session cookie into a per-request token ([BACKEND-PROXY.md](BACKEND-PROXY.md)), and its own code reads the public `/v1/*` prices without one |
| Auth         | better-auth in Next.js signs the tokens, Spring only verifies them ([AUTH.md section 7](AUTH.md#7-the-spring-side-resource-server-and-profile-provisioning))                              |
| Settings     | `@ConfigurationProperties` records, one per concern ([section 9.1](#91-settings))                                                                                                         |
| API docs     | Public and read-only: Swagger UI at `/api/swagger-ui/index.html` and the description at `/api/v3/api-docs`, on every environment and through the proxy                                    |

---

## 2. Packages

One package per feature, so Java's package-private visibility can hide repositories, entities and helpers from every other feature. Past about 20 files, a feature splits into topic folders named by what the code does, such as `user/erasure` or `digitalcard/photo`, never into layer folders such as `dto` or `service` (#702). Package-private does not reach into a sub-package, so a class becomes `public` only when another folder uses it; a topic folder keeps that cost low because most of its classes are used only inside it.

A feature's public API, the classes other features may use, stays in its root folder. Its topic folders are internal: only the same feature reaches into them. A root class can also be public only for the feature's own topic folders, as `PricePageSlots` and `ProductLinks` are for `price/search`; no test stops another feature from using those, so a review has to. `shared` is the exception, because every feature imports it, so its topic folders are open to all.

| Package        | What it holds                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `user`         | Profiles, `ActiveUsers`, `AccountErased`, `AdminAuditLog`; `erasure` (account erasure, the ledger and replay), `admin` (the admin user endpoints and the audit rows)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `alert`        | Price alerts the worker stored for watched products, and their erasure                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `contact`      | Contact form messages and the admin contact tab                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `preferences`  | One folder each: `favoritestore`, `pinnedstore`, `pinnedplace`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `watchlist`    | Watchlist rules                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `price`        | Public `/v1/offers` and `/v1/products/{key}`: current prices, each store with its pin; `POST /v1/offers/nearby` keeps stores within a radius of a position sent in the body, rounded to three decimals, never logged or stored, and the backend answers it `no-store` (#870); and `/v1/price-history?keys=&from=` (up to 100 products): each chain's price on the first day (when it had one then; a chain that starts later begins at its first change point) plus its change points and the days a chain had no file or a partial one, all read from the worker's `prices` schema, which the backend may only read ([PRICE-WORKER.md](PRICE-WORKER.md)) A key linked to another product key (`catalogue.product_link`) answers with the prices of every key of that product and names its main key in `canonicalKey`. `search` holds `/v1/search?q=`, which searches our own products ([SEARCH.md §9](SEARCH.md#9-product-search-on-the-backend)), and the category pages under `/v1/categories`, which read the same search table. `basket` answers `POST /v1/basket-plans` (#277): for a list of keys and amounts near a position, the 10 stores among the 300 nearest that carry most of the list, each with its price line per item (most items first, then cheapest, then nearest; 404 when no key is a known product), and a second stop when splitting the list between two stores saves at least 10 € or 10%, with the same position rules as `nearby`. |
| `storename`    | Store name suggestions for custom cards                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `shoppinglist` | Lists, sharing and copying; `item` (the items on a list)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `digitalcard`  | The card wallet; `photo` (card photos and their file cleanup)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `productimage` | Product photos and their admin review; `catalog`, `openfoodfacts`, `render` (rendering and the renderer), `jobs` (scheduled jobs and the Open Food Facts seed)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `security`     | Filter chains, token purpose rules, the admin `AuthorizationManager`, method security                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `shared`       | Time, `@CurrentUser`, client IP, rate limiting, paging, validation constraints, `AfterCommit`; `errors` (the HTTP error exceptions, `UserLimit`, the problem handler), `photo` (photo storage and sanitising)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `config`       | Framework wiring with no business meaning (JSON, JPA, OpenAPI, scheduling, Sentry, upload limits, user foreign keys)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |

Inside a feature, a class is package-private unless another package needs it, such as `security`, another feature's public API, or a test in another package.

---

## 3. Dependency rules

```mermaid
flowchart TD
    F[other features] -->|ActiveUsers, AccountErased| U[user]
    F --> S[shared]
    U --> S
    SEC[security] --> U
    SEC --> S
    F -.->|public API only| F2[another feature]
```

1. A feature imports only `shared` and the public classes in another feature's root folder, never a class from its topic folders.
2. Features refer to another feature's rows by id (`UUID userId`), never by a `@ManyToOne` to its entity. The database foreign keys stay: the migrations hold the eight that point at `app_user`, and `SchemaDriftTest` fails if one goes missing.
3. `user` depends on no other feature. Features that hold per-user data react to the `AccountErased` event instead of `user` calling them.
4. `shared` imports no feature.

`DependencyRulesTest` reads the main sources (the owner chose no ArchUnit and no Spring Modulith) and checks rules 3 and 4, that no code reaches into another feature's topic folders, and that other features use only `ActiveUsers`, `AccountErased`, `AdminAuditLog` and `AdminAction` from `user`. The rest of rules 1 and 2 is mostly held by visibility: a package-private class from another feature does not compile.

### What other features know about users

`ActiveUsers` is the one door into `user`:

| Method                  | Use                                                                                                                                                                      |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `requireActive(userId)` | The caller's own account; answers `401 error.user.notFound` once it is gone, because a token outlives its account by minutes                                             |
| `lockActive(userId)`    | The same under a row lock held until commit, so a write racing account deletion lands first or is refused. Digital cards use it as their per-user mutex (`CardUserLock`) |
| `lockIfActive(userId)`  | The lock for work that should quietly do nothing once the account is gone                                                                                                |
| `isActiveAdmin(userId)` | The admin URL rule                                                                                                                                                       |

### Account erasure as an event

`UserService.deleteAccount` soft-deletes the profile, publishes `AccountErased(userId, loginEmail)` (the address read from better-auth, null once the login is gone) and writes an `erasure_ledger` tombstone, all in one transaction. The listeners are plain synchronous `@EventListener`s, so they run inside that transaction and a listener that throws rolls the whole erasure back:

| Order | Listener                                | Erases                                                                                                  |
| ----- | --------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| 10    | `DigitalCardService.onAccountErased`    | Cards (deleted ones too), their photo rows, and queues the photo files                                  |
| 20    | `StoreNameService.onAccountErased`      | Store name usages                                                                                       |
| 30    | `FavoriteStoreService.onAccountErased`  | Favourite stores                                                                                        |
| 40    | `ProductImageErasure.onAccountErased`   | The user's unconfirmed product photos and private originals; confirmed photos stay without their author |
| 50    | `ShoppingListService.onAccountErased`   | Switches off the share link of every list the user owns; the lists stay                                 |
| 60    | `ContactMessageService.onAccountErased` | Nulls name and email on the user's contact messages and on signed-out ones sent from the login address  |

The order is explicit because the bulk deletes clear the persistence context, and each of them flushes first; `AccountErasureTest` checks every listener's effect end to end. Writes that race the erasure take the owner's row lock, the lock the erasure holds, so they land before it or are refused: creating or copying a list (through the list quota) and every list update, where the owner gets 401 and a link visitor the 404 of an unknown list. `ShoppingList` is `@DynamicUpdate`, so an item edit that touches its list's `updatedAt` never writes back a link the erasure switched off. A signed-in contact message takes the sender's lock and gets 401 once the account is gone; a signed-out one from an address locks the account that signs in with it (`ActiveUsers.isErasedLoginAddress`) and is saved without name and email when that account was just erased (`AccountErasurePostgresTest`).

### Work after the commit

`shared/AfterCommit.run` runs a task once the current transaction commits, or at once when there is none. It is for work outside the database, such as object storage or the store name counter, and it logs a failure instead of throwing, because the commit already happened. The rule it serves: no remote I/O inside a write transaction. The card photo upload is the template, where the files are stored first, only the row write is transactional, and the stored files are removed again if that write fails.

---

## 4. Layers, records and transactions

| Layer      | Does                                                                   | Does not                                         |
| ---------- | ---------------------------------------------------------------------- | ------------------------------------------------ |
| Controller | Maps HTTP to one service call; reads the caller through `@CurrentUser` | Hold logic, open transactions, call repositories |
| Service    | Owns the transaction, takes ids and request records, checks rules      | Return entities to controllers                   |
| Repository | Package-private Spring Data interface                                  | Get called from another feature                  |
| Entity     | Row invariants only (`@PrePersist`, column rules)                      | Business rules                                   |

**Records and `from()`.** Requests and responses are Java records. A response with one source has a static `from(entity)` (for example `UserDto.from`, `WatchlistItemDto.from`). Three responses depend on who is asking or on several rows, and have a mapper instead: `ShoppingListMapper` (the caller's access level), `DigitalCardMapper` (the card with its photos) and `ProductImageViews` (public and admin views of a photo). There is no MapStruct.

**Transaction defaults.** Every service has `@Transactional(readOnly = true)` on the class and `@Transactional` on each write method. A write method that forgets its annotation then fails loudly instead of committing by accident. `ReadOnlyDefaultTest` proves it on PostgreSQL, because H2 ignores a read-only connection: a flushed write is refused by the database, and an unflushed one is never sent.

**`@CurrentUser`.** A controller parameter `@CurrentUser UUID userId` is the bearer token's subject, resolved by `CurrentUserArgumentResolver`. It is required by default. `@CurrentUser(required = false)` is null for an anonymous caller and appears only on the by-id shopping list routes and `POST /api/contact`. It carries `@Parameter(hidden = true)`, so the OpenAPI document does not grow a query parameter.

**Paged lists** answer the shared `PageDto` record, `{ items, page: { number, size, totalItems, totalPages } }`, with the page size capped at 100. A client `sort` is ignored (`Paging.withoutClientSort`), because each query fixes its own order and a client sort could order by a field the caller may not read.

**Open session in view** is off (`spring.jpa.open-in-view=false`, #429 R8). Each transaction gets its own persistence context, and nothing is loaded lazily after a service method returns, so a service maps its entities to records before the controller sees them.

---

## 5. Security

Authentication (which token, which purpose, profile provisioning) is in [AUTH.md section 7](AUTH.md#7-the-spring-side-resource-server-and-profile-provisioning). This section covers the two authorization layers.

CSRF protection is off in both filter chains because the browser never reaches Spring. The backend sits on a private Docker network, and its only caller is the Next.js server. Browser requests reach it only through the proxy there, which runs the CSRF checks itself (the `X-Pingai-Client` header, `Sec-Fetch-Site` and `Origin`, see [BACKEND-PROXY.md](BACKEND-PROXY.md)). Spring Security's CSRF guide recommends protection for any request a browser can send, so this holds only while the proxy stays the single entrance.

The API docs are open on every environment so anyone can read the API. Their paths are `permitAll` for GET only, and every route they describe keeps its own rule, so reading the docs unlocks nothing. springdoc leaves the actuator out of the description, and the spec names `/` as its server, so it never shows the internal backend host. `PublicApiDocsTest` boots main's own settings and pins both.

### 5.1 Admin routes: a URL rule and a guard bean

`SecurityConfig` sends every `/api/admin/**` request through `AdminAuthorizationManager`, which needs an ordinary session token whose subject is a live `ADMIN` profile. No admin controller checks again. The admin services check once more with the `adminGuard` bean (`security/AdminGuard.java`), so a method reached past the URL rule, from a future route, a job or a test, still needs a live admin: `UserService.updateAccountType`, `deleteUserAsAdmin` and `findAllActiveAsAdmin` carry `@PreAuthorize("@adminGuard.isAdmin(#adminUserId)")`, the six contact inbox methods `@PreAuthorize("@adminGuard.isAdmin(#adminId)")`, and `ProductImageAdminService` the same rule on the class, so a new method there without an `adminId` is refused instead of left open. Its false is a 403, which is what the URL rule answers anyway. The last-admin checks behind it are reached only by a caller who lost admin after passing the guard, so their tests call the service past it (`AopTestUtils.getTargetObject`). `AdminGatingTest` walks every mapped admin route (401 anonymous, 403 for each non-admin account type, 2xx for an admin) and fails when a mapped route is missing from its table. Demoting or deleting the last admin is refused with 409 ([AUTH.md 7.1](AUTH.md#71-admin-access)).

### 5.2 Owner-scoped methods: guard beans

`@EnableMethodSecurity` on `MethodSecurityConfig` turns on Spring's `@PreAuthorize`. Each owner-scoped feature has one guard bean, and every public service method of that feature that takes a resource id names it:

```java
@PreAuthorize("@digitalCardGuard.ownsCard(#userId, #id)")
@Transactional
public DigitalCardDto setPinned(UUID userId, UUID id, boolean pinned) { ... }
```

| Guard               | Methods                                                                           | Checks                                                                                                                                                                                                                                        |
| ------------------- | --------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DigitalCardGuard`  | 9 in `DigitalCardService` and `DigitalCardPhotoService`                           | `ownsCard`: a live card of this user. `ownsCardIncludingDeleted` (delete): deleted ones included, so a repeat delete stays 204. `mayWriteCard` (the create-or-replace PUT): no live card of someone else under this id                        |
| `WatchlistGuard`    | 2 in `WatchlistItemService`                                                       | `ownsItem`: an item of this user, deleted ones included, so a repeat delete stays 204. `mayWriteItem` (the create-or-update PUT): no live item of someone else under this id                                                                  |
| `ShoppingListGuard` | 10 in `ShoppingListService`, `ShoppingListItemService`, `ShoppingListCopyService` | `canView`, `canWrite`, `canCheckItems`, `canEditItems`, from the caller's access level; `canPut` lets a signed-in caller create an unknown id, `canDelete` passes the owner's own deleted list ([SHARING.md section 4](SHARING.md#4-backend)) |

The other features have no by-id methods a user owns: preferences are replaced as a whole list, the profile is always "me", and contact messages and photo moderation sit behind the admin URL rule and `adminGuard` ([5.1](#51-admin-routes-a-url-rule-and-a-guard-bean)).

How a guard answers:

- **Someone else's id looks unknown.** A guard never returns false for a foreign id. A false becomes a 403, which would confirm the id exists, so the guard throws the feature's own 404 (`error.card.notFound`, `error.watchlistItem.notFound`, `error.shoppingList.notFound`) with the same body an unknown id gets.
- **Shopping lists keep three outcomes:** 404 for a list the caller cannot see, 401 `error.shoppingList.signInToChange` for an anonymous write, 403 `error.shoppingList.insufficientAccess` for a link level too low. Every write, the owner-only ones included, asks for a signed-in caller first, so an anonymous rename with `linkAccess` or an anonymous delete of a shared list is a 401 (owner decision on #679). Owner-only refusals for signed-in callers keep their own message in the services (`ownerOnlyDelete`, `ownerOnlyAddItems`, `ownerOnlyAccess`, `ownerOnlyCopySharing`).
- **A guard reads a count or two columns, never an entity.** The check needs nothing more, and a guard runs outside the service's transaction, so an entity it loaded would be detached at once and of no use to the service, which reads its own copy after `CardUserLock`.
- **A real denial is still a 403 problem.** If a future guard does return false, `GlobalExceptionHandler` answers Spring's `AuthorizationDeniedException` with the same 403 body the filter chain uses, instead of the logged 500 the catch-all would give.

**Both layers stay.** The scoped repository queries (`findActiveByIdAndUserId` and friends) are still there behind the guards (owner decision in #429: both). The guard makes a forgotten owner condition fail closed; the query keeps a bug in a guard from exposing another user's rows.

**What the guard runs before.** Method security wraps the service outside its transaction, so the guard runs before anything in the method body. A card photo route with someone else's card id answers 404 even when the slot is unknown, photos are switched off or the upload limit is reached; your own card gets those answers as before.

**Adding a by-id method.** Put `@PreAuthorize` with the feature's guard on it. `OwnershipGuardsTest` scans the owner-scoped features (`digitalcard`, `shoppinglist`, `watchlist`) and fails when a public service method with a `UUID` parameter other than `userId` or `ownerId` lacks the guard or does not hand it the method's first such id, and when a service with such a method is not wrapped by the `@PreAuthorize` interceptor. A new owner-scoped feature needs a guard bean and an entry in that test's table. A `@WebMvcTest` slice that imports `SecurityConfig` and a real service must import the guard too, or the expression fails to find the bean and the call answers 500.

---

## 6. Soft delete, the ledger and `IncludingDeleted`

Six entities (`User`, `ShoppingList`, `ShoppingListItem`, `WatchlistItem`, `DigitalCard`, `ContactMessage`) carry `@SQLRestriction("deleted_at is null")`, so Hibernate adds the condition to every JPA lookup, JPQL query, collection and bulk statement. Native SQL is the only way to see a deleted row, and the flows that need one use explicit native queries named `...IncludingDeleted...` or `isDeleted`. The details and the table of flows are in [AUTH.md 7.3](AUTH.md#73-soft-delete-and-the-erasure-ledger).

**The erasure ledger.** `erasure_ledger` gets a row for every erased account and answers the account lifecycle reads a hidden profile no longer can: the 410 on sign-in after an erasure, the first-admin count (`countIncludingDeleted` plus ledger rows), the admin delete of an already erased account, and the erasure replay after a backup restore ([BACKUPS.md](BACKUPS.md)). The one-shot `erasure-backfill` profile adds tombstones for profiles deleted before the ledger existed.

**In tests**, read a deleted row with `support/IncludingDeleted.find(entityManager, Entity.class, id)`, never `findById`, and clean tables with `JdbcTestUtils.deleteFromTables`, because `deleteAll()` skips hidden rows.

---

## 7. Errors as problem responses

Every error is `application/problem+json` (RFC 9457), shaped in one place, `shared/errors/GlobalExceptionHandler`, which extends Spring's `ResponseEntityExceptionHandler` so framework errors (405, 415, unreadable body) get the same shape:

```json
{
  "type": "urn:pingai:conflict",
  "title": "Spremanje nije uspjelo",
  "status": 409,
  "detail": "Ovo je jedini administratorski račun, pa ga ne možeš obrisati.",
  "timestamp": "2026-11-11T12:00:00.000Z",
  "code": "error.user.lastAdminDelete"
}
```

- Services throw one of the `shared` exceptions with a message key: `BadRequestException` (400), `UnauthorizedException` (401), `ForbiddenException` (403), `NotFoundException` (404), `ConflictException` (409), `TooManyRequestsException` (429, with `Retry-After`), `ServiceUnavailableException` (503).
- `title` and `detail` are translated from `messages*.properties` by `Accept-Language` (hr, en, it, sl, de). A key missing from the bundle shows as written.
- 409 and 503 also carry the key as `code`, because the detail is translated and a client that branches on the error needs a stable value.
- Validation errors carry `fieldErrors`, one message per field. When a field breaks several rules, its presence rule (`NotNull`, `NotBlank`, `NotEmpty`) wins, so an empty required field reads as required and never as too short or too long (`FieldViolation`). A unique violation answers 409 without logging the driver text, which holds the value.
- The filter chain's 401 and 403 go through the same handler (`ProblemAuthenticationEntryPoint`, `ProblemAccessDeniedHandler`), and so does a method security denial.
- Anything unexpected is a 500 with a generic detail, logged as an error, which Sentry's log appender reports (`GlobalExceptionHandlerSentryTest`).

### 7.1 Per-user limits

Each person may have at most 50 shopping lists, 50 items on one list, 50 watchlist entries and 50 cards (PR #693 per-user limits, the owner's numbers), and may add 300 product photos in total, 75 a day and 3 of one product (issue #709 product photo limits). All seven are constants in one enum, `shared/errors/UserLimit`, so changing one is a code change. For lists, items, entries and cards only live rows count: a soft deleted list, item, entry or card frees its place. Archived cards still count. For product photos every upload counts, removed ones included, and the day is the UTC day ([PRODUCT-IMAGES.md, per-user photo limits](PRODUCT-IMAGES.md#per-user-photo-limits)); admins have no photo limit.

A create that would pass a limit throws `LimitReachedException`, a `ConflictException`, and answers 409 with two extra fields next to `code`:

```json
{
  "status": 409,
  "code": "error.limit.shoppingLists",
  "limit": "SHOPPING_LISTS",
  "max": 50,
  "detail": "Možeš imati najviše 50 popisa za kupnju."
}
```

| Limit                        | Code                                  | Counted in                                       |
| ---------------------------- | ------------------------------------- | ------------------------------------------------ |
| `SHOPPING_LISTS`             | `error.limit.shoppingLists`           | `ShoppingListQuota`, on create and on copy       |
| `SHOPPING_LIST_ITEMS`        | `error.limit.shoppingListItems`       | `ShoppingListQuota`, on a new item and on a copy |
| `WATCHLIST_ITEMS`            | `error.limit.watchlist`               | `WatchlistItemService.addOrUpdateWatchlist`      |
| `DIGITAL_CARDS`              | `error.limit.digitalCards`            | `DigitalCardService.upsert`                      |
| `PRODUCT_PHOTOS`             | `error.limit.productPhotos`           | `ProductImageWriteService.upload`                |
| `PRODUCT_PHOTOS_PER_DAY`     | `error.limit.productPhotosPerDay`     | `ProductImageWriteService.upload`                |
| `PRODUCT_PHOTOS_PER_PRODUCT` | `error.limit.productPhotosPerProduct` | `ProductImageWriteService.upload`                |

Only a new row counts: an item that merges into an existing row, a watchlist threshold change and a card edit pass at the limit. Every check runs after `ActiveUsers.lockActive` has locked the owner's `app_user` row, so two creates at once cannot both see room; only an owner creates lists or adds items, so the owner's lock also covers the items on a list. The enum reaches `contracts/backend-api.json` as `UserLimit`, and the frontend mirrors it in `userLimitSchema`. The frontend shows one dialog for all seven ([SHOPPING-LISTS.md, the limit dialog](SHOPPING-LISTS.md#the-limit-dialog)).

---

## 8. Testing

| Kind                           | Runs on                                    | Used for                                                                                                                                       |
| ------------------------------ | ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Unit and `@DataJpaTest` slices | H2                                         | Most service and repository tests                                                                                                              |
| `FullStackTest` subclasses     | H2, one cached Spring context with MockMvc | Ownership tests per feature, `AdminGatingTest`, wire-format snapshots, account erasure end to end                                              |
| `@MigratedPostgres`            | `db/Dockerfile` image migrated by Flyway   | `SchemaDriftTest`, `EnumColumnsTest`, `ReadOnlyDefaultTest`, `SoftDeletePostgresTest`, `LastAdminDeletionTest`, `ShareLinkCeilingPostgresTest` |
| Testcontainers, no Spring      | `db/Dockerfile` image (`PingaiPostgres`)   | `MigrationPathsTest` (new database, production and dev baselines, the watchlist cleanup)                                                       |

PostgreSQL is used where H2 behaves differently: read-only transactions, native SQL on deleted rows, checks and partial indexes, and row locks, so the cap races run there too: `DigitalCardRacePostgresTest`, `ShoppingListQuotaTest`, `WatchlistLimitTest`, and `ProductPhotoLimitTest` with `ProductImageConfirmationTest`. The `@MigratedPostgres` classes share one container and one Spring context. `LastAdminDeletionTest` stays off H2, because the shared H2 context keeps every other test's admins, so no admin there is ever the last one; on Postgres it demotes every admin before each test. Its race tests hold the first deletion's locks open, check that the second one waits, then commit the first and expect the second to get the 409.

`AnonymousAccessTest` walks every mapped route and expects 401 from each one the chain's public matchers do not accept. The ownership tests are the guard's evidence: for each owner-scoped feature, user A against user B's id answers 404 on every by-id route (except a shopping list B shares by link, which A may see at its link level), the list routes never return B's rows, and the guard bean itself throws the 404 (and, for lists, the 401 and 403). `ApiContractTest` keeps `contracts/backend-api.json` in step with the DTOs ([API-CONTRACT.md](API-CONTRACT.md)). [TESTING.md](TESTING.md) has the rest.

---

## 9. What's automatic vs manual

| Automatic                                                  | Manual                                                                              |
| ---------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| The soft delete condition on every JPA query               | Choosing a native query when a flow must see deleted rows                           |
| The admin URL rule on every `/api/admin/**` route          | Adding a new admin route to `AdminGatingTest`'s table (the test fails until you do) |
| `OwnershipGuardsTest` failing on an unguarded by-id method | Writing the guard check and the `@PreAuthorize`                                     |
| Read-only transactions on every service method             | `@Transactional` on each write method                                               |
| Translated problem bodies for every thrown exception       | A message key in all five bundles for every new error                               |
| Erasure of per-user data through `AccountErased`           | A listener with an explicit `@Order` for any new per-user table                     |

---

### 9.1 Settings

The app's own keys are read through `@ConfigurationProperties` records, never `@Value`:

| Record                                               | Keys                                                                                                                                  | Read by                                              |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| `shared/photo/PhotoProperties`                       | `photos.private-dir`, `photos.public-dir`, `photos.public-url` (blank by default)                                                     | `PhotoStoreConfig`                                   |
| `security/BetterAuthProperties`                      | `better.auth.issuer` (required)                                                                                                       | `SecurityConfig`                                     |
| `security/JwkSetProperties`                          | `spring.security.oauth2.resourceserver.jwt.jwk-set-uri` (required)                                                                    | `SecurityConfig`                                     |
| `user/erasure/ErasureReplayProperties`               | `erasure-replay.markers`, `erasure-replay.key-file` (required), `erasure-replay.allow-empty` (false)                                  | `ErasureReplayRunner`, `erasure-replay` profile only |
| `productimage/jobs/ProductImageJobProperties`        | `product-images.jobs.enabled` (true)                                                                                                  | `ProductImageJobs`                                   |
| `productimage/catalog/CatalogProperties`             | `product-images.catalog.list-url`                                                                                                     | `CatalogImportService`                               |
| `productimage/catalog/IndexNowProperties`            | `indexnow.key`, `indexnow.host` (blank switches the pings off), `indexnow.endpoint`, `indexnow.retry-after`, `indexnow.max-run-time`  | `IndexNowClient`                                     |
| `productimage/openfoodfacts/OpenFoodFactsProperties` | `product-images.off.api-base`, `product-images.off.export-url`                                                                        | `OpenFoodFactsClient`                                |
| `price/basket/BasketProperties`                      | `basket.split-min-saving-cents` (1000), `basket.split-min-saving-percent` (10), `basket.max-stores` (300), `basket.shown-stores` (10) | `BasketService`                                      |

The class that reads a record registers it with `@EnableConfigurationProperties`, so a slice test that imports that class gets its settings, and the erasure record is bound only under its profile. The one `@Value` left is `GIT_SHA` in `SentryReleaseConfig`: it is a build variable, and tests set it under that exact name.

The required keys come from environment placeholders with no default. Spring leaves an unset placeholder as its own text when binding a record, so the URLs are typed `URI` and `@Validated`: the `${...}` text cannot become a URI, and startup fails as it did with `@Value` (`AuthPropertiesStartupTest`). An empty value fails too.

## 10. Gotchas

- **Name the schema in native SQL.** The tables are in `app` and better-auth's in `auth` ([INFRASTRUCTURE.md, Database roles](INFRASTRUCTURE.md#database-roles)). Hibernate adds `app` to entity queries through `hibernate.default_schema`, but native SQL and test helpers write `app.<table>` or `auth."user"` themselves; the runtime login's search path still finds a bare name, so a missing prefix only shows on a login without that path.
- **The runtime login is not the owner.** Spring runs as `disscount_backend`, which may read and write `app` but cannot change a table, update or delete `admin_audit`, or read better-auth columns beyond `id`, `email` and `last_login_at` of `auth."user"` and the session columns of the retention job. A new cross-schema read needs a line in `db/database-roles.sql`; the `@MigratedPostgres` tests run as this login, so they fail first.
- **Web-only beans need `@ConditionalOnWebApplication(type = SERVLET)`.** The one-shot `erasure-backfill` and `erasure-replay` profiles boot the whole app with `spring.main.web-application-type=none`, so MVC beans such as the `handlerExceptionResolver` the filter chain uses do not exist there. `SecurityConfig`, its two filters, `CurrentUserConfig` and `OpenApiConfig` carry the condition; method security lives apart in `MethodSecurityConfig`, so the guards stay on in every mode. `ErasureBackfillBootTest` and `ErasureReplayBootTest` boot each profile from its own file, so they fail when a new bean breaks this or the profile line goes. The backfill one shares the Postgres container, so it also erases the deleted profiles earlier classes left behind, and a later test that counts deleted profiles or ledger rows could see that.

- **Photo decodes share four permits.** `PhotoValidator` and the product photo renderer run every decode through `shared/photo/PhotoDecodeLimiter`, which answers 503 `error.cardPhoto.busy` after two seconds without a permit ([IMAGE-UPLOADS.md](IMAGE-UPLOADS.md#4-what-the-server-does)). A new decode path goes through it too, and must not nest one call inside another, which would take two permits. A `@DataJpaTest` slice that imports `PhotoValidator` or `ProductImageRendering` imports `PhotoDecodeLimiter` with it.
- **An upload decodes outside any transaction, and its reads there need their own.** The avatar, card photo and product photo uploads run under `Propagation.NOT_SUPPORTED`, so no connection waits on the limiter or the decode. A repository read made directly in that scope still binds an entity manager to it, which keeps its connection until the upload returns, so each read before or during the decode goes through a `@Transactional` method (`ActiveUsers`, `CardPhotoWriter.requireLiveCard`, `ProductImageUploadWriter.requireRoomForPhoto`, `ProductImageRemoval.requireNotDeleted`). `ProductImageUploadConnectionTest` and `CardPhotoUploadConnectionTest` run four uploads queued on the limiter against a pool of two and check that another request still gets a connection.

- **The shared Postgres container outlives every context.** It sits in a holder inside `support/MigratedPostgres` that `@ImportTestcontainers` cannot see, so it is never a bean: a context the cache evicts, or a `@DirtiesContext`, closes without stopping it. It starts once per JVM and Ryuk removes it at the end. Before this, one evicted Postgres context stopped it and every later `@MigratedPostgres` class failed to log in.
- **The test `application.properties` replaces main's** instead of adding to it, so a key main needs in every test goes in both files. Both use the same springdoc paths, because `ApiContractTest` builds the contract from `/api/v3/api-docs`.
- **A guard that returns false leaks.** It answers 403, which tells a stranger the id is real. Throw the feature's 404 instead.
- **A guard's check is a snapshot taken before the service's lock.** A card deleted between the guard and `CardUserLock` is caught by the service's own scoped read under the lock, which is one reason both layers stay.
- **JPQL never sees deleted rows**, including bulk updates and deletes. A cleanup written in JPQL silently skips them.
- **`deleteAll()` in a test leaves hidden rows behind**, and their foreign keys then fail the next test's cleanup.
- **The last admin cannot be removed through the app**: demoting the last admin, an admin deleting the last admin, and the last admin deleting their own account all answer 409. An admin targeting their own id through `DELETE /api/admin/users/{userId}` gets 400 `error.user.cannotDeleteSelf` first, whatever the admin count. Every role change and every erasure, a consumer's too, takes the admin row locks before it reads a role, which is what keeps a promotion racing an erasure from slipping past the check. The erasure replay is the exception, because a restored backup must forget every account it is told to. With no admin left, recovery is a manual `UPDATE app.app_user SET account_type = 'ADMIN'` on the server.
- **The account deletion flow shows a generic failure for that 409.** `lib/auth/erasure/erase-backend-account.ts` turns any non-2xx into "Account erasure failed; nothing was deleted" and reports it to Sentry, so the last admin trying to delete their account sees a generic error and the account stays whole.

---

## 11. Future improvements & TODOs

Open:

- Nothing serialises the first-admin count with the first profile insert, so two first logins racing on an empty database can both become admin ([AUTH.md 7.1](AUTH.md#71-admin-access)).
