# Shopping list sharing

How a shopping list is shared with someone else: the access model, the URL that
carries it, and the privacy decisions that fall out of both.

The list itself (items, merging, prices, offline writes, grouping and the chart) is documented in [SHOPPING-LISTS.md](SHOPPING-LISTS.md).

## Contents

1. [What it is](#1-what-it-is)
2. [The access model](#2-the-access-model)
3. [The id is the link, and what that costs](#3-the-id-is-the-link-and-what-that-costs)
4. [Backend](#4-backend)
5. [The route](#5-the-route)
6. [Offline](#6-offline)
7. [Privacy decisions](#7-privacy-decisions)
8. [Key files](#8-key-files)
9. [Gotchas](#9-gotchas)
10. [Not built yet](#10-not-built-yet)

## 1. What it is

An owner turns on a link for one of their lists and picks what it grants. Anyone holding
the link can open it at `/shopping-lists/<id>`, with no account. Signing in raises what they can do,
up to the level the link grants. The owner can change the level or revoke the link at any
time, from the share modal at `?modal=shopping-list/share`.

There are no named members and no invitations. The only way in is a link someone chose to
send you, which is what keeps the feature free of an accept queue, a notifications
surface, and a spam vector.

## 2. The access model

Two enums. `LinkAccess` is what an owner can set a link to, and `ListAccess` is what a
caller resolved to, which adds `OWNER`:

| Level   | Read | Tick off, pick a shop | Amount, remove | Rename | Manage sharing |
| ------- | ---- | --------------------- | -------------- | ------ | -------------- |
| `NONE`  | no   | no                    | no             | no     | no             |
| `VIEW`  | yes  | no                    | no             | no     | no             |
| `SHOP`  | yes  | yes                   | no             | no     | no             |
| `EDIT`  | yes  | yes                   | yes            | yes\*  | no             |
| `OWNER` | yes  | yes                   | yes            | yes    | yes            |

\* The backend allows an `EDIT` caller to rename, but no rename control is rendered for a
non-owner: `shopping-list-header.tsx` passes `showEditButton={isOwner}` and the prop
defaults to `false`, so the single action row (`shopping-list-action-row.tsx`) never
renders it at any width. The
shared page renders that same header, which is what gates it there too.

The modal's `EDIT` hint reads "Može uređivati cijeli popis, ali ne može dodavati nove
proizvode." It names the one limitation people actually trip over, item creation, and does
not enumerate renaming either way. Both renaming and adding are deferred to the membership
work, where per-person revocation makes unbounded additions safe to grant.

`OWNER` is never stored. It is what `ShoppingListAccessService.resolve` returns when the
caller owns the list, and the request DTO is bound to a separate `LinkAccess` enum that
cannot express it, so it is rejected at deserialization rather than by a service guard.
The entity reads and writes `link_access` as `LinkAccess` too, so a stored link resolves to `EDIT` at most, and since `V14` the column's check refuses `OWNER` (it turned any `OWNER` row into `EDIT` first; `ShareLinkCeilingPostgresTest` and `MigrationPathsTest` pin both).

**Anonymous callers are capped at `VIEW`** however generous the link is. That is the rule
that keeps every write attributable to an account. Every write from an anonymous caller on a list they can see answers 401 (`error.shoppingList.signInToChange`), owner-only ones included, so the page can ask them to sign in.

## 3. The id is the link, and what that costs

A shopping list is shared at its own URL, `/shopping-lists/<id>`. There is no separate share token: `link_access` says what holding that URL grants, and the URL an owner sees in the address bar is the one worth sending.

This replaced a rotating capability token in August 2026. The token existed for revocation: turning sharing off nulled it, turning it back on minted a new one, so everyone holding the old link genuinely lost access. That is real, and it was given up on purpose. A grocery list is shared once, used for a week and abandoned, so the scenario rotation protects against does not arrive often enough to pay for. What it cost in exchange was that an owner copying their own URL handed out something that failed for everybody else, with nothing in the URL to explain why. Google Docs works the same way and cannot rotate a link at all.

Two consequences to hold on to:

**Off then on is not a revoke.** Re-enabling sharing hands back the same URL, so anyone who kept it is back in. The share modal's copy says so rather than implying a clean break.

**A shared list's id is a capability, and it is not scrubbed.** While `link_access` is set, holding the id is enough. That id also appears in ordinary places: Sentry events, the Traefik access log, browser history, React Query keys, IndexedDB. Unlike the token it replaced it cannot be redacted, because it is the application's identifier everywhere and scrubbing it would blind every shopping-list trace rather than protect one route. **This is an accepted trade, not an oversight.** It is bounded by the id being inert the moment the list is not shared, and by both leak surfaces being ours.

## 4. Backend

The by-id routes have their own `@Order(1)` `SecurityFilterChain`. They are the only place where a bearer token is **optional**, so it uses `OptionalBearerAuthenticationFilter` rather than `oauth2ResourceServer`: the standard `BearerTokenAuthenticationFilter` answers 401 for an expired or malformed token before authorization is consulted, which would lock a visitor with a stale cached token out of a link that works. See `docs/AUTH.md` §7.

| Method | Path                                      | Required access                                                                                                          |
| ------ | ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| GET    | `/api/shopping-lists/{id}`                | `VIEW`                                                                                                                   |
| PUT    | `/api/shopping-lists/{id}`                | `EDIT` for the title, `OWNER` to change `linkAccess`; an unknown id is created by any signed-in caller, who owns it      |
| PATCH  | `/api/shopping-lists/{id}`                | Only the fields sent: `EDIT` for the title and aisle order, `OWNER` for `linkAccess`; the share settings save through it |
| DELETE | `/api/shopping-lists/{id}`                | `OWNER`                                                                                                                  |
| POST   | `/api/shopping-lists/{id}/items`          | `OWNER`                                                                                                                  |
| POST   | `/api/shopping-lists/{id}/copy`           | `VIEW`, and `OWNER` to carry the sharing across                                                                          |
| PUT    | `/api/shopping-lists/{id}/items/{itemId}` | `SHOP` for the in-shop fields, `EDIT` for the rest; `OWNER` to create an unknown id                                      |
| PATCH  | `/api/shopping-lists/{id}/items/{itemId}` | `SHOP` for the in-shop fields, `EDIT` for the rest                                                                       |
| DELETE | `/api/shopping-lists/{id}/items/{itemId}` | `EDIT`                                                                                                                   |

A list the caller may not see is a **404, never a 403**, so the response cannot be used to confirm that a list exists. `ShoppingListGuard` checks it first, through `@PreAuthorize` on every by-id service method ([BACKEND.md section 5.2](BACKEND.md#52-owner-scoped-methods-guard-beans)), from the list's owner and link level alone, together with the 401 for an anonymous write and the 403 for a link level too low. `ShoppingListService.findVisible` repeats the visibility check when it loads the list, and the services keep the owner-only refusals that have their own message. There is deliberately no `findActiveByIdAndOwner`: that was the old authorization mechanism, and a future method reaching for it would silently get owner-only semantics and the 400 that tells a stranger the id was real.

`applyItemUpdate` and `ShoppingListItemPatcher` split the item fields by level: a `SHOP` caller can change `isChecked`, `chainCode` and the captured prices, and everything structural is left as the server has it, so a fuller payload cannot rename or resize an item.

A `PUT` to an unknown list id goes through `ShoppingListGuard.canPut`: an anonymous caller gets the 404 of an invisible list, so a 401 cannot tell it the id is free, and a signed-in caller may create it. Someone else's list keeps the usual answers, and a deleted id answers 404 from the service.

**Only these eight routes take an optional bearer token**, nine matcher entries counting the `HEAD` variant of the `GET`, which link unfurlers probe with and which `PathPatternRequestMatcher` compares exactly. `SecurityConfig` matches them by method plus a UUID-shaped id, which is an allowlist on both axes: `/api/shopping-lists/me` and `/api/shopping-lists/items` stay authenticated because they are not UUIDs, not because they are named as exceptions, and a future literal route is excluded by the same property. The chain's own rule is `permitAll`, so the checks in `ShoppingListService` are an authentication boundary rather than a convenience.

## 5. The route

`/shopping-lists/[id]` serves the owner and any link visitor from one page, gated on the access the server resolved into `myAccess`. There is no second route and no second set of components.

It is therefore reachable signed out, and nothing on it may assume ownership. `shopping-list-detail-client.tsx` reads the session rather than hardcoding it, and the access banner renders unconditionally: it falls silent for an owner on its own, and the disabled item controls point at its id with `aria-describedby`, so gating it would leave that IDREF dangling for exactly the people who need the explanation. It emits an empty element carrying the id when it has nothing to say, because a DTO persisted before `myAccess` existed replays with it undefined.

**Shared lists update live.** `useGetShoppingListById` polls through the function form of `refetchInterval` (`lib/api/shopping-lists/shared-list-polling.ts`), but only for a list someone else can change: the owner's list with `linkAccess` other than `NONE`, or any list where `myAccess` is not `OWNER`. It polls every 5 seconds while the list's `updatedAt` changed in the last 2 minutes and every 30 seconds after that, and any new `updatedAt` (the backend bumps it on every item write through `touchList`) brings back the 5 second pace. The first version a cache entry sees counts as a change, since opening a shared list usually means someone is about to shop it; a list reopened while its cache entry survives keeps the clock it had, so it may start at 30 seconds. A private owner list does not poll and refetches only on focus, a remount or an invalidation. Polling pauses while the tab is hidden (`refetchIntervalInBackground` is off) and while any shopping list write is pending. It stops for good on a 404, which means the list was deleted or unshared; any other error (a dropped request on shop wifi, a 5xx) keeps polling every 30 seconds, since a phone left on the list may never fire the focus refetch, and the first successful fetch brings back the normal pace. A failed refetch keeps the cached list on screen, and only a 404 swaps it for the unavailable screen. Both rules share `isDeadListLink` (`lib/api/shopping-lists/is-dead-list-link.ts`), so one dropped poll does not take away the list someone is ticking. When a fetch brings a change that came from someone else, a visually hidden polite live region (`shopping-list-update-status.tsx`) announces "Netko je upravo promijenio popis.". A change counts as yours, and stays silent, when you submitted any shopping list write since the previous fetch, or one was still in flight when that fetch landed. Every fetch counts, even one bringing the same version, and its time is the query's `dataUpdatedAt`, so a cached list opened later does not announce your own write made elsewhere.

`next.config.ts` sends `X-Robots-Tag: noindex, nofollow` and `Referrer-Policy: no-referrer` on `/shopping-lists/:path*`. The header is deliberate rather than a `robots.txt` disallow: a disallowed URL is never fetched, so a crawler would never read the directive, and a shared link only leaks by being pasted somewhere crawlable. `app/robots.ts` therefore still derives its disallow list from `PROTECTED_ROUTE_PREFIXES` but filters `/shopping-lists` back out, since that constant also drives the logout redirect and the two questions stopped having the same answer.

## 6. Offline

Shared lists work offline like your own: reads persist, writes queue and replay.

This costs more than it sounds, because a shared list is **someone else's data on your
device**. Making it safe required the offline cache to gain per-identity scoping, which it
had never had: one browser-wide IndexedDB blob served every account, and the only
mechanism was a destructive purge. See `docs/PWA.md` §5b for `cache-identity.ts`.

An offline reload of a list address boots the stored list page, one stored copy for every list that reads the id from the address and the list from IndexedDB, instead of the `/offline` fallback ([PWA.md §5a](PWA.md#5a-serwist-service-worker-srcappswts-production-only)). No list page is kept per address in Cache Storage. Older builds kept one for a day in `shopping-list-pages`; the purge deletes every service worker cache except Serwist's precache (build output and the scanner's decoder), the stored pages and the map caches on a change of identity (`lib/offline/cache/purge.ts`), so such a copy of a shared list goes with the rest.

**Signed-out visitors.** A visitor without an account can only read a shared list, so offline means a saved copy and no change queue. `lib/offline/guest-lists/guest-list-store.ts` keeps it in its own IndexedDB database (`pingai-guest-lists`) instead of the signed-out snapshot, which leaves out list queries for the anonymous identity: the last 3 lists opened, each until 14 days after its last successful load and 30 days at most, deleted when the link answers 404 (sharing stopped or the list was deleted) and after "Spremi u moje popise" copies it into the account. The store survives sign-in and sign-out, and `seed-guest-lists.ts` puts its lists back after every restore, before the restore spinner ends, so an old link opens offline whether or not the person signed in since. A copy put back this way is never saved into an account's snapshot until the server answers for it again, so the guest limits still decide how long it stays. Only a Problem Details 404 (the same test the page uses) forgets a list; a bare proxy 404 keeps it. Lists a signed-out visitor had in the old snapshot before this change are not moved over; they come back on the next online open. Nothing is shown and there is no forget button (owner decision of 2026-12-07: "users just want the app to work"). Safari in a tab deletes a site's storage after 7 days without a visit, so on an iPhone without the installed app 14 days is a ceiling, not a promise ([WebKit tracking prevention](https://webkit.org/tracking-prevention/)).

## 7. Privacy decisions

Worth knowing before changing any of this:

- **Account ids are owner-only.** `ownerId` and each item's `updatedByUserId` are nulled
  for anyone else. They are stable cross-request identifiers, so a forwarded link would
  otherwise let a recipient correlate two links as belonging to one person.
- **`linkAccess` is owner-only**, so a recipient cannot read or change the level its owner
  granted. The share and edit modals additionally refuse to render for a non-owner, since
  the by-id read they sit on now succeeds for link visitors too.
- **The list id is not scrubbed from telemetry, on purpose.** See [§3](#3-the-id-is-the-link-and-what-that-costs). Sentry attaches page URLs and records fetch breadcrumbs, so a shared list's id reaches it. The list's contents do not: `shopping-lists/layout.tsx` wraps every list page in `data-sentry-block`, so Replay records a blank box in its place, and `instrumentation-client.ts` drops Replay's breadcrumb and span records on list pages. Sheets and dialogs render in portals outside that wrapper, so for them only Replay's default text masking applies. Click and input breadcrumbs are dropped on list pages too (`lib/sentry/shopping-list-privacy.ts`), because they quote control labels that name the item. Redacting the app's own identifier would blind every shopping-list trace, and the id is inert once the list is not shared.
- **Proxy access logs record the full path** for the same reason. A Traefik log-format
  change on the Dokploy side could drop it, and the same trade applies.

## 8. Key files

| Area          | Path                                                                 |
| ------------- | -------------------------------------------------------------------- |
| Access rule   | `backend/.../shoppinglist/ShoppingListAccessService.java`            |
| Method guard  | `backend/.../shoppinglist/ShoppingListGuard.java`                    |
| Redaction     | `backend/.../shoppinglist/ShoppingListMapper.java`                   |
| Optional auth | `backend/.../security/OptionalBearerAuthenticationFilter.java`       |
| Route matcher | `backend/.../security/UuidScopedRequestMatcher.java`                 |
| Change queue  | `frontend/src/lib/offline/queue/`                                    |
| Live polling  | `frontend/src/lib/api/shopping-lists/shared-list-polling.ts`         |
| Cache purge   | `frontend/src/lib/offline/cache/purge.ts`                            |
| Guest lists   | `frontend/src/lib/offline/guest-lists/`                              |
| Client access | `frontend/src/features/shopping-lists/utils/shopping-list-access.ts` |

## 9. Gotchas

- **Adding a level needs a migration.** `link_access` has the check `ck_shopping_list_link_access`; a new `LinkAccess` value needs a Flyway file that drops and recreates it, and `EnumColumnsTest` fails until it exists.
- **`link_access` is nullable.** Lists from before sharing hold null, and making the column
  `NOT NULL` needs a migration that fills them first. Read it through `resolvedLinkAccess()`, which maps null to `NONE`,
  never directly.
- **Copying a list asks what to carry**, through `POST /api/shopping-lists/{id}/copy`.
  Products default on; the ticks with their captured prices, and the sharing settings,
  default off. The name is an input rather than a fixed `<title> (Kopija)`, prefilled with
  that suggestion so renaming and copying are one action. It shares
  `shopping-list-title-field.tsx` with the create and edit modals, and the prefill shortens
  the original so the suffix always fits inside the schema's 100-character ceiling, which
  it reads off the schema rather than restating. It takes whole code points so the cut
  cannot split an emoji, but budgets in UTF-16 units, because that is what zod's `max()`
  counts. Kopiraj is gated on `schema.safeParse(values).success`, not on
  `formState.isValid`, because the prefilled name is valid the moment the modal opens and
  `isValid` does not refresh until the resolver runs again, which would leave the button
  dead until the user typed something (see
  [STATE-PERSISTENCE.md](STATE-PERSISTENCE.md#11-gotchas--lessons-learned)). One endpoint rather than a
  create followed by an add per item, because
  those were separate transactions: a failure partway left a half-populated copy behind
  that no retry could tidy up, and pressing the button again made another one.
- **The sharing option on a copy is owner-only, enforced server side.** A recipient could
  otherwise copy a list they were merely shown and hand the owner's people a link at a
  level the owner never chose. Nothing else about a copy needs a check, since the caller
  is the new list's owner by construction.
- **The share modal saves on change**, with no submit button, because there is nothing to
  confirm once the URL is the list's own. That is why it needs a live
  region: there is no submit button whose disappearance would signal success, and why it
  renders no footer at all (omitting `cancelLabel` is what drops it, since
  `hasFooterContent` keys off labels rather than handlers).
- **The write guard is a subscription, not a check inside `refetchInterval`.** TanStack Query recomputes the interval function only on a render or a query update, and a sent change triggers neither. `useListHasPendingChanges` subscribes to the list queue and re-renders when the list's last waiting change is sent, and `setOptions` then reschedules the interval.
- **Private is a level, not an off switch.** One select carries all four values, so turning
  sharing off is picking `Privatno` rather than flipping a control that then reveals a
  second one. The row beside it restates the current level in words, following the shape
  Google Drive uses.
- **The list change must write the cache, not just invalidate it.** The queue applies a
  rename or a new level to `byId` and `me` as it stores the change, and layers it on every
  fetch until it is sent. `invalidateQueries` only _starts_ a refetch, so when the modal
  mirrored the pending level in component state and cleared it on settle, the control fell
  back to the pre-save value for a whole round trip and visibly flickered new, old, new.

## 10. Not built yet

- **Named members** (version 2): a `shopping_list_member` table, invite links, per-person
  revocation, and a "limit access to current members" freeze. The resolver is already the
  single place that would need the `max(member, link)` branch. Invite by username is part
  of it now rather than a later version, since `app_user.username` became unique in the
  same release as this rework; email invites still wait on the notifications work.
- **Adding items through a link.** `EDIT` covers amounts, removal, ticking, store choice
  and renaming, but not adding. Membership is the natural place for it.
- **Renaming from a shared link.** The endpoint exists; no UI reaches it.
- **Attribution in the UI.** `updated_by_user_id` is already stamped by shared writes, so
  version 2 starts with real history rather than an empty column. It will need a
  denormalised name, since account deletion nulls `username`.
- **Rate limiting on the by-id routes.** Recommended by the W3C TAG for capability URLs.
  Brute-forcing a version 4 UUID is infeasible, so this is hygiene rather than a hole.
- **Link expiry.** There is none, and with rotation gone there is no way to invalidate a
  shared URL except making the list private, which affects everyone at once. Account
  erasure does exactly that for every list of the erased owner ([SETTINGS.md](SETTINGS.md)),
  and list updates take the owner's row lock so they cannot race it.
