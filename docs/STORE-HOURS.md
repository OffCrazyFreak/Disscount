# PingAI: Store opening hours

How PingAI knows whether a store is open, where the hours come from, and why a Sunday is never guessed. The map shows the result; [MAP.md](MAP.md) covers the map itself.

> **Mental model in one sentence:** each store has a weekly template plus dated entries (its own exceptions and the chain's Sunday and holiday announcements), and one pure function, `openingStatusAt`, turns that into "open until 21:00", "closing soon", "closed, opens at 07:00", "opening soon" or "hours not confirmed" for any instant, in Zagreb time, on the server and in the browser alike.

## 1. Quick reference

| Question                         | Answer                                                                                                                                                                                      |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Where are hours stored?          | Our own Postgres, `prices.store_hours`, `store_hours_overlay`, `store_hours_run`, `store_hours_job` (Flyway `V30`)                                                                          |
| Why not in the cijene-api fork?  | Hours change weekly and come from the chains' sites; the fork's store table suits stable fields, and it is AGPL                                                                             |
| Which time zone?                 | Always `Europe/Zagreb`, whatever the device or server runs in                                                                                                                               |
| Can a Sunday be open by default? | No. Without a dated entry a Sunday is "not confirmed", unless the store is marked exempt (`sundays: "weekly"`)                                                                              |
| Public holidays?                 | Closed by law unless a dated entry says otherwise. Exempt stores need confirmed hours. Dates come from `date-holidays`                                                                      |
| When does data go stale?         | Each layer 14 days after its own `verifiedAt` (two missed weekly refreshes); a stale layer counts as unknown                                                                                |
| API                              | `GET /v1/store-hours/compact` on the price API, cached an hour, or `GET /api/cijene/store-hours`, cached an hour and stale-while-revalidate a day; neither is cached until a crawl finishes |

## 2. The model

The law sets the shape. Since 1 July 2023 shops close on Sundays except 16 Sundays each trader picks, plus exempt sites (stations, airports, ports), and on public holidays ([NN 33/2023](https://narodne-novine.nn.hr/clanci/sluzbeni/full/2023_03_33_580.html)). Nobody publishes the 16 Sundays in a register; chains announce them per store a few days ahead. So a weekly template can describe Monday to Saturday, but not which Sunday is a working one.

Each store has three layers, each with its source and when it was verified:

| Layer                      | Table                    | Refreshed                 | Example                                                                                 |
| -------------------------- | ------------------------ | ------------------------- | --------------------------------------------------------------------------------------- |
| Weekly template            | `store_hours.weekly`     | weekly                    | Monday to Saturday 07:00 to 21:00                                                       |
| Store exceptions           | `store_hours.exceptions` | weekly, with the template | Kaufland's `2026-11-01 closed`                                                          |
| Sunday and holiday overlay | `store_hours_overlay`    | Thursday to Saturday      | Konzum's `open_this_sunday` for one store; an empty `store_code` covers the whole chain |

One store as the status function reads it (`StoreHoursResponse` in `frontend/src/lib/api/schemas/stores/store-hours.ts`; [§4](#4-serving-the-hours) covers the compact form it travels in):

- `weekly`: seven entries, Monday first as ISO 8601 counts. Each is a list of `{ opens, closes }` intervals (split shifts are two), an empty list for closed, or `null` when the source did not say.
- `dated`: `{ date, ranges, verifiedAt }` for single days, already merged on the server: per date the latest observation wins, because the weekly refresh and the Thursday to Saturday poll often read the same date from the same feed; on a tie the store's exception beats the chain's word on that store, which beats a chain-wide one.
- `sundays`: `"dated"` (the default: a Sunday opens only through a dated entry) or `"weekly"` (a store exempt from trading restrictions). An exempt store still needs a known Sunday slot to show Sunday hours.
- `source`: `"chain"` or `"osm"`; `verifiedAt`; `checkUrl`, the page where a shopper can check the hours.

It maps one to one onto both standards, so data from either fits and could be published again:

| Ours                             | schema.org [OpeningHoursSpecification](https://schema.org/OpeningHoursSpecification) | OSM [opening_hours](https://wiki.openstreetmap.org/wiki/Key:opening_hours) |
| -------------------------------- | ------------------------------------------------------------------------------------ | -------------------------------------------------------------------------- |
| `weekly[0]` = `[{07:00, 21:00}]` | `dayOfWeek: Monday, opens: 07:00, closes: 21:00`                                     | `Mo 07:00-21:00`                                                           |
| `weekly[6]` = `[]`               | no Sunday specification                                                              | `Su off`                                                                   |
| dated `2026-11-01`, `[]`         | `validFrom = validThrough = 2026-11-01`, `opens = closes = 00:00`                    | `2026 Nov 01 off`                                                          |
| holiday rule (law)               | none                                                                                 | `PH off`                                                                   |
| `closes` at or before `opens`    | `closes` past midnight                                                               | `22:00-02:00`                                                              |

## 3. Deciding open or closed

`hoursOnDate` (`lib/store-hours/status/hours-on-date.ts`) resolves one day, first match wins:

1. a dated entry for that date, if verified within 14 days;
2. nothing more when the template is older than 14 days: the day is unknown;
3. a public holiday: closed, or unknown for an exempt store without a dated entry;
4. a Sunday: unknown, unless the store is exempt;
5. the weekly template for that weekday (`null` stays unknown).

`openingStatusAt` (`lib/store-hours/status/opening-status.ts`) lays yesterday to a week ahead out as minutes from today's midnight, so a late shift (`16:00` to `02:00`) reaches into today and `24:00` followed by `00:00` counts as one opening. Then:

```mermaid
flowchart TD
  A[instant T] --> C{inside a known interval?}
  C -->|yes| D{closes within 60 min?}
  D -->|yes| S[closing-soon, closesAt]
  D -->|no| O[open, closesAt or null when open around the clock]
  C -->|no| E{is today unknown?}
  E -->|yes| U
  E -->|no| F{an unknown day before the next opening?}
  F -->|yes| X[closed, opensAt null]
  F -->|no| G{opens within 60 min?}
  G -->|yes| P[opening-soon, opensAt]
  G -->|no| Y[closed, opensAt]
```

A closed store on Saturday evening before an unconfirmed Sunday therefore says only "closed", not "opens Monday 07:00", because the Sunday may be a working one. `asOf` is the `verifiedAt` of the layer that decided today, so the page can show how fresh the answer is.

The function is pure and runs in the browser: the server sends the holidays as plain dates (`holidays` in the response), so the 11 MB holiday library never reaches the client bundle.

## 4. Serving the hours

The worker builds the response once and everyone gets that copy. On every run `saveCompactHours` (`worker/src/stores/hours/compact/`) merges the rows and announcements and writes the result into the one row of `prices.store_hours_compact` (V43); `GET /v1/store-hours/compact` sends it as written. The address answers 503 while there is no row or it is older than two days, since its dates no longer reach far enough ahead then.

`getStoreHours` (`lib/store-hours/get-store-hours.ts`) reads that address and keeps the answer for 10 minutes per process, like the store directory. On a 503 it builds the same response itself from the rows of `GET /v1/store-hours` (`buildStoreHours`), as it did before 2026-12-24. Both builders follow the same rules, so a change to one goes into the other until the web app's is removed with the old addresses:

- Rows and announcements read from a chain whose switch is off are dropped; OpenStreetMap rows have their own switch (see [§9](#9-config-and-libraries)).
- Each store is validated on its own (`storeHoursSchema` in the worker, `storeHoursDto` in the web app), so one malformed row (a bad time, a link that is not http or https) drops that store, not the whole response.
- Dated entries outside two days back to 45 days ahead are dropped, which keeps the payload small and still covers a response the service worker serves days later.
- `checkUrl` is the store's own page unless the link check found it gone (404 or 410), which the backend sends as no page; then, or when a store has no page, the chain's store finder from `hours-chains.ts`, which both sides carry.

The response is keyed `chain:code`, the same key as the store directory, under the `cijene` path so the service worker caches it for offline use.

### The compact payload

Most stores of a chain share a week and a list of dated days, so `encodeStoreHours` (the worker's `compact/encode-store-hours.ts`, the web app's `lib/store-hours/compact-store-hours.ts`) sends each distinct value once and each store as positions into those tables, the way GTFS trips share one [`service_id`](https://gtfs.org/documentation/schedule/reference/):

- `weeklyTemplates`: the distinct weeks.
- `datedLists`: the distinct dated lists, each entry `[days from baseDate, ranges, index into verifiedTimes]`. `baseDate` is Zagreb's date when the response was generated, so an offset can be negative.
- `verifiedTimes`, `checkUrls`: the distinct timestamps and links.
- `stores`: `chain:code` to `[weekly template, dated list, verified time, check URL or null, source, sundays]`.

The schema (`compactStoreHoursResponse`) refuses a position past the end of its table, and the time range rules are the same as on `storeHoursDto`.

The browser keeps this form in the React Query cache and decodes it in `select` (`decodeStoreHours`), for two reasons: the offline persister rewrites its whole snapshot with `JSON.stringify` on every save, and a module-level `select` runs only when the data changes, once per observer. The minute clock therefore never decodes, while the map, with two observers in `useMapHours`, decodes twice per new response. Stores decoded by one observer share their template and dated list objects, so nothing may mutate them.

Measured on 2026-11-04 with the 1,317 stores on dev (compressed sizes are gzip level 6 from Node; timings are one desktop run, in Vitest):

|                               | Before    | After     |
| ----------------------------- | --------- | --------- |
| Uncompressed                  | 826,925 B | 146,810 B |
| Gzip                          | 23,066 B  | 16,826 B  |
| First parse, validate, decode | 70 ms     | 34 ms     |
| `JSON.stringify` per save     | 7 ms      | 2 ms      |

Edge compression already existed before this format: Cloudflare sends brotli or gzip. Neither Traefik nor the Next.js process compressed the response when asked directly on the server, so what crosses from the origin to Cloudflare is uncompressed. Cloudflare also does not cache JSON by default (`cf-cache-status: DYNAMIC`), so every request reaches Next.js and its 10 minute memo. Fetching only the stores a page needs would save little over a download this small, and would break the map's open now filter and the offline copy, which both need every store.

### Showing the hours

The map, the product page and the shopping list read the hours through one `StoreHoursProvider` (`components/custom/store-hours/store-hours-context.tsx`): the page calls `useStoreHoursNow` once, which holds the React Query result (one request, kept a day once the set is complete, prefetched and persisted for offline use) and the current minute from `useCurrentMinute`. That clock ticks on each minute boundary while the tab is visible and catches up when it returns, and is null until mount, so the server never renders a badge from its own clock. Each row calls `useStoreOpening(key)`, which runs `openingStatusAt`; nothing else decides whether a store is open.

- **Badge** (`opening-status-badge.tsx`): only "Otvoreno" (green), "Zatvoreno" (red) or "Radno vrijeme nije potvrđeno" (outline). Orange marks "soon" either way: "Otvoreno" when the store closes within the hour, "Zatvoreno" when it opens within the hour, the owner's choice.
- **Detail** (`common/controls/detail-popover-button.tsx`): the time ("Zatvara u 21:00", "Zatvara uskoro u 21:00", "Otvara sutra u 7:00") is not shown beside the badge but in a popover that opens on mouse hover, keyboard focus and tap. It is one controlled Radix popover rather than a tooltip, because Radix tooltips ignore taps and a touch laptop reports a fine pointer. The badge is a button named with the full state and time ("Otvoreno, zatvara uskoro u 21:00"), so screen readers get what the colour says. The chain cards reuse the same popover for their nearest store: their toggle is a button inside the chain name's heading, stretched over the header by a pseudo-element (`stretched-collapsible-trigger.tsx`), so the distance is its own button beside it, raised above the stretch, and never nests in the toggle.
- **Map**: every list row and the phone sheet show the badge under the address, and it is part of the row's accessible name. The open row adds the source and its date ("Izvor: Kaufland (03.11.2026.)", through `formatDate`), the "Provjeri" link (a store no source covers links to its chain's finder), and a screen reader announcement when the open store's status changes. The "Otvoreno sada" switch keeps only confirmed open stores; a second switch also keeps unconfirmed ones. Until the hours load the filter keeps every store rather than emptying the list. If the request fails, or is paused offline with nothing cached, a line under the switch says the filter cannot work and offers a retry (`features/map/hooks/use-map-hours.ts`).
- **Weekly list** (`store-week-hours.tsx`, rows from `lib/store-hours/status/week-hours.ts`): the open map row and the phone sheet list the next seven days, starting today, so every row has the holiday and dated data the badge uses (past days would not). Each day goes through `hoursOnDate`, so the list and the badge never disagree. Today is tinted and marked "danas" with `aria-current="date"`. A day no source gives reads "Nije potvrđeno"; an unknown Sunday at a store the trading law covers reads "Samo neke nedjelje", since it opens only on the 16 Sundays a year the chain picks; a holiday reads "Zatvoreno" with "Praznik"; a dated entry that differs from the weekly template is marked "Posebno radno vrijeme". The list hides when every day is unknown.
- **Product page**: each row of a chain's per store price table shows that store's badge, except where the hours are unconfirmed (owner, 2026-12-27); the map still says so. The hours are fetched only once a table is open or a nearest store is named.
- **Chain cards** (product page and shopping list): a chain has no hours of its own, so the card shows the distance to the chain's nearest store in lighter text beside the chain name, such as "Dukat (150 m)", and only while distances come from a location fix (`shownNearestStores` in `hooks/geo/use-distance-sort.ts`). The distance is a button (`components/custom/distance-sort/nearest-store-distance.tsx`) whose popover shows that store's address and "Otvoreno" or "Zatvoreno", without times, the owner's choice; unconfirmed or not yet loaded hours leave the address alone. Its name reads "Najbliža trgovina, 150 m: Ilica 1, 10000 Zagreb, Otvoreno", with the address written as the map writes it (`formatStoreAddress` in `utils/format/labels.ts`): the postcode shows only when the store data has one, as in "Vlaska 44, Zagreb". A town or IP guess names no nearest store, so no distance.

## 5. Refreshing the hours

The price worker (`worker/src/stores/hours/`, [PRICE-WORKER.md](PRICE-WORKER.md)) keeps the hours since #869 (store opening hours from the price worker); before that the web app ran the same jobs from a visitor's request. Each worker run, every half hour from 09:00 to 23:30, calls `syncHours` after the import and the store pins, under its own advisory lock (7744), so a long crawl never holds an import back and two runs never crawl at once. It runs at most one due job per run, so a run stays short and the next half hour takes the next job. Each job has a row in `prices.store_hours_job`: a job is due when its last run finished its rest period ago, when a run started and never finished, or 3 hours after a run that failed as a whole (an empty store table, the time limit). Starting keeps the last finish and error, so the backend still calls the hours complete while a rerun goes. Each job matches its records to the stores in `prices.store`, the same rows the pins use.

```mermaid
flowchart LR
  Run[worker run, after import and pins] --> Due{which job is due?}
  Due -->|template rested 7 days| Template[weekly template job]
  Due -->|Thu to Sat, overlay rested 20 h| Overlay[dated hours poll]
  Due -->|links rested 7 days| Links[link check]
  Template --> Sources[all enabled sources]
  Template --> OSM[OpenStreetMap for the rest]
  Overlay --> Dated[enabled sources with dated hours]
  Sources --> Gate{gate per chain}
  Dated --> Gate
  Gate -->|accepted| Tables[(prices.store_hours, store_hours_overlay)]
  Gate -->|rejected| Keep[keep last week's data]
```

- **Template job** (`template`, rests 7 days, 90 minute limit): every enabled chain's source is read, each record is matched to an upstream store by the location sync's own rules (`matchLocatorStore`: code, then address and town, then the looser passes), and the whole row is written: weekly days, every dated day the chain publishes as `exceptions`, the store page as `check_url`. Then OpenStreetMap fills pinned stores no chain covered.
- **Overlay job** (`overlay`, rests 20 hours, only Thursday to Saturday in Zagreb): skips the weekly-only sources (Bakmaz, Djelo, Djelo Vodice, iNovine, Petrol, Pivac, Stridon and Tifon). Writes announced Sundays and public holidays to `store_hours_overlay`, with holidays checked up to two weeks ahead. Bipa's explicitly dated exceptions can override any weekday within its calendar window. A date the chain still announces for some of its stores but no longer for one was withdrawn, so it is deleted for that store, from the template's exceptions too. Only a source that states it read every announcement does this (`datesComplete: true`, today Eurospin's full Sunday list); other parsers drop a day they cannot read, which looks the same, so their saved days stay until a week past. Announcements older than a week are deleted too. Because the merge keeps the latest observation per date, a Friday poll beats Monday's template for that Sunday.
- **Link check** (`links`, rests 7 days, `sync/link-check.ts`): visits every distinct `check_url`, one page a second per host with hosts side by side, HEAD first and GET when a server refuses HEAD (405, 501). Only 404 and 410 mark a link `broken`, which makes the backend send no page, so the response falls back to the chain's store finder; 403, 429, 5xx and network errors are `unverified`, count up `link_failures`, and keep the link, because bot walls answer 403; they never turn a broken link back into a live one. Links checked longest ago go first, so a run cut short starves nothing. A 2xx or 3xx is `ok` and resets the count. Every store sharing a link gets the verdict; a template run that changes a store's link clears it until the next check.
- **Gate** (`sync/run-gate.ts`): a chain's run is rejected when it matches no store, or more than 30 percent fewer than the last accepted run. Its old rows stay, and `store_hours_run` records the status (`accepted`, `rejected`, `failed`, `disabled`), the count, the error and how many runs in a row were rejected, per job and chain. The third drop in a row is accepted (V31): three weeks of weekly runs, or one Thursday to Saturday of Sunday polls, finding a lower count mean the chain really shrank or our matching changed. An empty run is never accepted.
- **OpenStreetMap** (`sync/osm-step.ts`): one Overpass query for branded supermarkets, convenience shops and chemists in Croatia with `opening_hours`. A shop's `brand` is mapped to our chain, and a pinned store takes the nearest shop of its chain within 150 m, unless a second one is within 30 m of that distance. Only the plain weekly subset is read (`Mo-Sa 07:00-21:00; Su off; PH off`, about 90 percent of the values); anything else is skipped. An OpenStreetMap row never replaces a chain's own row. The public Overpass server is often busy, so the query retries after 30 s and 2 min, and a failure only skips the step.
- **Politeness**: the identifying User-Agent from `worker/src/stores/http.ts`, one request at a time per chain, a second between store pages, and only the stores in our price data are fetched where a chain needs one page per store. INA matches its finder records to price stores before requesting detail pages.

The 2026-12-21 crawl stored Christmas Friday and Saturday closures as recurring hours for NTL, Studenac and Konzum. V55 clears those closed slots in that crawl's templates, keeps dated exceptions and other weekday hours, and invalidates the combined response when any rows change. The migration shares the hours worker lock so an older response cannot be written back during the repair. Regular hours come back after a valid retailer refresh.

Measured on 2026-11-03 against a copy of the local database: 1,289 of 1,670 upstream stores got their chain's hours and 28 more got OpenStreetMap's.

## 6. Sources per chain

| Chain                                    | Where the hours come from                                                                                                                                   | Sundays and holidays                                                                                                                                                                                                                                                                                                                                     | Store page for "Provjeri"                           |
| ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| Konzum                                   | Locator JSON, `work_hours`: ten dated days. Only days outside public holidays inform the template.                                                          | Each dated day, Sundays included                                                                                                                                                                                                                                                                                                                         | none, the locator                                   |
| Kaufland                                 | Locator JSON, `wod` weekly                                                                                                                                  | `sod`: the coming Sunday and holidays                                                                                                                                                                                                                                                                                                                    | `/usluge/poslovnica/<friendlyUrl>.html`             |
| Spar                                     | Locator JSON, `shopHours` (split shifts possible)                                                                                                           | `specialShopHours` (months count from 0) for about two months, `temporarilyClosed` as closed days                                                                                                                                                                                                                                                        | `pageUrl`; it answers scripts with a Cloudflare 403 |
| Plodine                                  | List page cards                                                                                                                                             | The Sunday row is the coming Sunday                                                                                                                                                                                                                                                                                                                      | the card's `/supermarketi/<id>/<slug>`              |
| Lidl                                     | 116 store pages, schema.org `GroceryStore` JSON-LD                                                                                                          | `specialOpeningHoursSpecification` lists trading Sundays; unlisted Sundays up to the last listed date are closed                                                                                                                                                                                                                                         | the store page                                      |
| Studenac                                 | List page for the store numbers, then each upstream store's page                                                                                            | The page must cover the current week. Each day is dated; public holidays stay out of the weekly template.                                                                                                                                                                                                                                                | the store page                                      |
| Roto                                     | Locator JSON, `radno` (Sunday first)                                                                                                                        | `nedjelje` lists the store's trading Sundays; the Sundays between are closed                                                                                                                                                                                                                                                                             | `/poslovnica/?mpc=` or `?vpc=`                      |
| Trgovina Krk                             | The "Rad nedjeljom" feed. A unique code in the branch link and a matching street identify the store even without coordinates. Other rows match by location. | `neradna_nedjelja = "1"` means open this Sunday. If the hours are unreadable, withdraw any saved exception for that date.                                                                                                                                                                                                                                | `link`                                              |
| Trgocentar                               | Map places' text                                                                                                                                            | The "Radne nedjelje" sheet (codes like `P-060`), per month                                                                                                                                                                                                                                                                                               | none                                                |
| Eurospin                                 | 42 store pages, schema.org `GroceryStore` JSON-LD                                                                                                           | The "Radne nedjelje" page lists the stores open on the coming Sunday with their hours; the rest are closed that day, unless a listed store could not be matched. The JSON-LD names Sunday for every store, so it is never used                                                                                                                           | the store page                                      |
| Bipa                                     | Store finder cards with weekly hours                                                                                                                        | Explicit exceptions for any weekday, matched by day and month within the current calendar window                                                                                                                                                                                                                                                         | Store finder                                        |
| Pet Centar                               | The store finder publishes the Monday to Saturday template                                                                                                  | Branch-specific working Sundays. Regularly closed branches show closed for unlisted Sundays within the next two weeks in the calendar year. Both refreshes save dated Sundays as overlays and withdraw dates dropped from a valid calendar. A missing calendar or an unreadable time on a listed date leaves that entry and its verification time alone. | Branch page                                         |
| iNovine                                  | Public locator JSON, matched by branch code. Split shifts retain both intervals.                                                                            | The Sunday row has no date, so Sunday stays unconfirmed.                                                                                                                                                                                                                                                                                                 | Store finder                                        |
| Stridon                                  | Monday to Friday and Saturday from the same retailer table used to look up addresses. Matched by branch code.                                               | None                                                                                                                                                                                                                                                                                                                                                     | Store finder                                        |
| INA                                      | Regular hours from the branch table linked by the station finder, matched by address and locality                                                           | Explicitly dated holidays, including on seasonal rows. Undated Sundays and holidays stay unknown.                                                                                                                                                                                                                                                        | Branch page                                         |
| Petrol                                   | The sitemap identifies branches by code. The opening-hours block supplies Monday to Saturday.                                                               | Undated Sundays and public holidays stay unknown.                                                                                                                                                                                                                                                                                                        | Branch page                                         |
| Bakmaz                                   | The locator script gives a Monday to Saturday template and each price-list store code                                                                       | Undated Sundays stay unknown                                                                                                                                                                                                                                                                                                                             | Branch page                                         |
| Slavonija Bošković                       | The official branch cards match by the price-list PJ code. Regular weekdays and Saturday include split shifts.                                              | Only explicitly dated Sunday openings within two weeks are used. An incomplete card leaves earlier announcements in the overlay.                                                                                                                                                                                                                         | Store finder                                        |
| Pivac                                    | Store finder cards give weekly hours. Conflicting hours for the same address are skipped.                                                                   | Sunday and holiday notices are separate from regular hours and are left unknown.                                                                                                                                                                                                                                                                         | Store finder                                        |
| Djelo and Djelo Vodice                   | Each retailer publishes its own store list. Branch numbers are matched within that retailer.                                                                | Undated Sundays stay unknown.                                                                                                                                                                                                                                                                                                                            | Store finder                                        |
| Tifon                                    | The station finder publishes two seasonal schedules. Use the weekdays and Saturday that agree in both schedules.                                            | Undated Sundays and public holidays stay unknown.                                                                                                                                                                                                                                                                                                        | Station finder                                      |
| NTL                                      | Undated weekly text. Closure slots on public-holiday weekdays in the current week or previous seven days are unknown.                                       | None                                                                                                                                                                                                                                                                                                                                                     | Store finder                                        |
| Tommy, Ribola, KTC, Stanić, Boso, Branka | Locator weekly text or JSON                                                                                                                                 | None: Sundays stay unconfirmed                                                                                                                                                                                                                                                                                                                           | Stanić `url`; the rest none                         |

Pivac's Blato schedule matches by its confirmed phone while the price directory uses the new address. [Pivac's store finder](https://pivac.hr/hr/prodajna-mjesta), [Blato shop move](https://pivac.hr/hr/novosti/pivac-trgovina-u-blatu-na-korculi-preselila-u-novi-veci-prostor).

dm is not covered: upstream lists dm as a single chain-wide store, so there is no store to attach hours to.

## 7. Automatic vs manual

| Task                                              | How                                                                                                                                                                                                                                       |
| ------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Creating the tables                               | Automatic: Flyway applies `V30__store_hours.sql` on deploy, which copied the web app's old rows once where they existed                                                                                                                   |
| Holiday dates, Easter and Corpus Christi included | Automatic: `date-holidays`, public holidays only                                                                                                                                                                                          |
| Turning a chain off (for example on its request)  | Manual: drop it from `CHAINS_READ` in `worker/src/stores/hours/hours-chains.ts` (stops the crawl) and set `enabled: false` in `frontend/src/lib/store-hours/hours-chains.ts` (hides its hours while the web app builds them), then deploy |
| Marking a store exempt from the Sunday rule       | Manual: `sundays = 'weekly'` on its row; no source states it yet                                                                                                                                                                          |
| Weekly hours, Sunday announcements, OpenStreetMap | Automatic: the jobs above, in the price worker's half-hourly run                                                                                                                                                                          |
| A chain rejected by the gate                      | Manual: read `prices.store_hours_run`, fix the parser; its old data shows meanwhile and turns unconfirmed after 14 days                                                                                                                   |
| The web app's old `web.store_hours*` tables       | Automatic: drizzle `0015` drops them on deploy                                                                                                                                                                                            |

## 8. Key files

| Path                                                               | Role                                                        |
| ------------------------------------------------------------------ | ----------------------------------------------------------- |
| `worker/src/stores/hours/sync/run-hours-sync.ts`                   | Picks the due job, keeps `prices.store_hours_job`           |
| `worker/src/stores/hours/sync/chain-step.ts`, `osm-step.ts`        | The template and overlay crawls, gated per chain            |
| `worker/src/stores/hours/hours-sources.ts`                         | Every chain's hours source: own pages or the locators       |
| `backend/src/main/java/pingai/price/stores/StoreHoursService.java` | `GET /v1/store-hours` and `/v1/store-hours/compact`         |
| `worker/src/stores/hours/compact/`                                 | Builds and saves the response everyone gets                 |
| `frontend/src/lib/store-hours/status/hours-on-date.ts`             | One day's hours: dated entry, law, template                 |
| `frontend/src/lib/store-hours/croatian-holidays.ts`                | Public holidays between two dates (server only)             |
| `frontend/src/lib/store-hours/build-store-hours.ts`                | Rows to response: switches, layering, window, link fallback |
| `frontend/src/lib/store-hours/status/store-opening.ts`             | One store's status from the response and the minute         |
| `frontend/src/hooks/runtime/use-current-minute.ts`                 | The minute clock behind every badge                         |
| `frontend/src/features/map/utils/stores/open-filter.ts`            | The "open now" filter and its `?open=` value                |

## 9. Config and libraries

- No environment variable. The per-chain switches are code (`CHAINS_READ` in the worker's `hours-chains.ts`, `HOURS_CHAINS` in the web app's) so turning a chain off is reviewed and deployed like any change; `OSM_HOURS_ENABLED` in both files covers OpenStreetMap data.
- [`date-holidays`](https://github.com/commenthol/date-holidays) `3.38.0` in the worker and the web app (ISC code, CC BY 3.0 data). Only `type === "public"` counts: the library also lists observances (Pokladni utorak, Majčin dan) and optional religious days, which shops keep.

## 10. Gotchas

- **Never read a Sunday from the template.** Most chains' feeds list Sunday as closed, or list Sunday hours that apply only on working Sundays. Either way the template would be wrong on some Sundays, and a wrong "open" is the top complaint in reviews of Croatian store hour apps.
- **Wall clock, not UTC.** `zagrebClock` formats the instant in `Europe/Zagreb`; date arithmetic works on ISO date strings through `Date.UTC`, so DST changes never shift a day.
- **Staleness hides everything.** After 14 days without a successful refresh even a holiday shows "not confirmed": an old row may belong to a store that has since changed its hours or closed. A fresh Sunday announcement still counts on its own day.
- **"This Sunday" carries no date.** Plodine's and Trgovina Krk's flags mean the Sunday after the fetch, so the parser dates them with `comingSunday(today)`. NTL has the same flag, but its page sits in a week-long LiteSpeed cache, so the flag may describe a past Sunday and is ignored.
- **Spar counts months from 0.** `{month: 10}` is November.
- **Trgocentar's sheet lags.** On 2026-11-03 it still showed October; past dates are dropped, so the Sundays simply stay unconfirmed until the new month is up.
- **Studenac's list page shows only today.** Its hours text depends on the time of day, so the weekly table is read from each store's page.
- **A restore empties the hours.** The backups dump the `prices` tables without their rows ([BACKUPS.md](BACKUPS.md)), because the worker refills prices from the archives. Hours come from the chains' sites instead, so after a restore all three jobs are due again, the hours refill over the next three worker runs with `complete: false` meanwhile, and the link check's failure counts start over.
- **Changing the payload shape strands cached copies.** The browser's HTTP cache (an hour), the service worker's `cijene-api` cache (7 days) and the persisted React Query cache all hold the previous shape under the same URL and key. The schema refuses a cached response, and a restored persisted entry skips the schema and fails in `select` instead, so either way the hours show as failed until a fresh response lands. A shape change on a live release needs a new URL and a new query key; bumping `CACHE_BUSTER` also discards queued offline writes.
- **A new environment starts incomplete.** Until a template run has finished without error (`prices.store_hours_job`: `finished_at` set and no `last_error`) or while no rows exist, the backend says `complete: false` and the response goes out as `private, no-store`. The service worker skips caching it (`skipNoStore`), and `useStoreHours` treats it as stale at once. The server memo keeps an incomplete answer for a minute only, so the first finished crawl shows soon after. Without that a fresh deploy would cache "every store unconfirmed" for an hour. A failed run turns the answer incomplete until a run succeeds, because starting a rerun leaves `last_error` as the last run wrote it. An answer without the flag counts as incomplete too.
- **A closing at 24:00 is the end of that day.** `closingAt` returns it as that day's `24:00` (openings keep the next day's `00:00`), not the next day's `00:00`, and the status line passes `time: "midnight"`, which every catalog turns into its own phrase through a select ("u ponoć", "a mezzanotte" rather than "alle"). Owner decision 05.11.2026: "zatvara u ponoć".
- **`00:00-00:00` is not 24 hours.** Feeds write a closed day that way, so the schema refuses equal `opens` and `closes`; a parser writes a closed day as `[]` and an all-day opening as `00:00` to `24:00`.

## 11. Future improvements and TODOs

- dm: per-store hours exist in dm's store finder API (unpublished terms), but upstream has no dm stores to attach them to.
- OpenStreetMap through a Geofabrik extract instead of the public Overpass server, which asks automated users to run their own.

- Exempt stores (stations, ports) are not detected; a source or a reviewed list would let their Sundays show.
- The 60 minute "soon" window, shared by closing and opening soon, is a product choice; revisit with feedback.
- Green and orange "Otvoreno" differ by colour alone at a glance; revisit if users miss the closing soon state.
