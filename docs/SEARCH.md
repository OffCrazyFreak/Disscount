# PingAI: Search, Matching & Sorting

How every "type something and see it filter" surface in the app works, why they all now go through one matcher, and what is deliberately not built yet.

This is mostly a frontend document. The backend's product search, which the search page uses, and its store-name lookup are in [§9](#9-product-search-on-the-backend) and [§10](#10-other-backend-search). Where product results come from (our backend, with the upstream API as a fallback) is in [PRODUCTS.md](PRODUCTS.md#4-product-search-and-the-product-list).

## 1. Quick reference

| Question                         | Answer                                                                                               |
| -------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Is search diacritic-insensitive? | Yes. `baska` finds `Baška`, `dakovo` finds `Đakovo`.                                                 |
| Is it case-insensitive?          | Yes, folding lowercases as a side effect.                                                            |
| Does it do abbreviations?        | Yes. `vgorica` finds `Velika Gorica`.                                                                |
| Does it rank, or only filter?    | Ranks. Higher score first, everywhere.                                                               |
| Is there a search library?       | No. Deliberately, see [§11](#11-gotchas--lessons-learned).                                           |
| Where is the matcher?            | `frontend/src/utils/search/`                                                                         |
| How big are the lists?           | Tens to hundreds. Largest is ~1000 Croatian city names.                                              |
| Server-side search?              | Products ([§9](#9-product-search-on-the-backend)) and store names ([§10](#10-other-backend-search)). |

## 2. The problem this replaced

The app once had three matchers that answered the same gesture differently: `kruh crni` ranked correctly in a products dropdown and found nothing in the watchlist or the shopping-list picker. The reason the picker had forked still binds: cmdk scores an item's `value` as well as its keywords, so a UUID value lets a short hex query match unrelated lists, and a chain-code value surfaces **Jadranka** for `trgovina` because the invisible value is `jadranka_trgovina`.

## 3. Architecture

Four layers. Each is usable on its own, and nothing above knows about React.

```mermaid
flowchart TD
    Q["User types"] --> P["prepareQuery<br/>normalize + tokenize, memoized"]
    D["Option / row text"] --> N["normalizeCached<br/>fold diacritics, lowercase"]
    P --> M["scoreFields<br/>tier ladder"]
    N --> M
    M -->|"no literal hit"| F["subsequenceScore<br/>abbreviations"]
    M --> S["score > 0"]
    F --> S
    S --> R["rank<br/>comparator chain"]
    R --> O["Ordered results"]
```

The important idea, and the one that took two wrong attempts to get right: **folding diacritics is a layer underneath matching, not an alternative to it.** Elasticsearch, Algolia and VS Code all fold first and then match on the folded text. An earlier version of this code replaced fuzzy matching _with_ folding and silently lost the ability to find `Velika Gorica` by typing `vgorica`.

## 4. How a query is matched

`scoreFields(fields, preparedQuery)` returns `0` for no match, higher is better.

1. **Fold both sides.** `normalizeForSearch` lowercases, strips combining marks (which also folds the German umlauts), and maps the letters that have no decomposition (`đ` to `d`, `ß` to `ss`).
2. **Require every token.** Each whitespace-separated word of the query must appear in at least one field, so `bas put` still finds `Baška Krivi Put`.
3. **Score by where the whole query sits.** The tier ladder, best first: exact, prefix, word-prefix, contains.
4. **Fall back to sub-sequence matching** when nothing literal hit, so the letters of `vgorica` can be found in order across `Velika Gorica`, but only above a density floor: the query must account for at least `MIN_DENSITY` (0.15) of the haystack. Without it the fallback is a coincidence detector rather than a search, since the letters of any query appear in order somewhere inside any paragraph of Croatian prose. An abbreviation is dense (`vgorica` is more than half of `velika gorica`); eight letters scattered through 600 characters are not.

The score bands are kept disjoint on purpose, so a weaker kind of match can never outrank a stronger one:

| Kind                               | Band               |
| ---------------------------------- | ------------------ |
| Whole-query tier hit               | `0.301` to `1.0`   |
| Every token matched, but scattered | `0.25`             |
| Sub-sequence only                  | above `0` to `0.2` |

Inside a tier, an earlier match position wins, but never by enough to reach the tier above.

**Pass only fields a human can see.** `scoreFields` takes an explicit list for exactly this reason. Where an option's `value` is a code or an id, pass the label through cmdk's `keywords` and the adapter will use those instead.

## 5. How results are ranked

Ranking is a **priority list, not one arithmetic score**. `chainComparators` runs comparators in order and takes the first non-zero verdict.

Product search ranked this way in the browser until step 5 of the price platform plan (#774) moved it to the backend ([§9](#9-product-search-on-the-backend)), which ranks by tier, type fit, aisle fit, then the most chains and stores. The watchlist suggestions below still rank in the browser.

## 6. Collation: sorting Croatian

Matching folds `č`, `ć`, `š` and `ž`. **Sorting must not.** In Croatian these are their own letters with their own places in the alphabet.

`compareHr` in `utils/format/strings.ts` is the single comparator: `localeCompare(b, "hr", { sensitivity: "base" })`. Use it for every user-facing sort.

Calling `localeCompare` with no locale collates them as plain `c`, `s`, `z`, which is wrong and was doing so in shared shopping-list text until recently. Locale-less compares are still correct for UUIDs and ISO date strings, which is why a few remain.

## 7. Every surface that consumes it

| Surface                                                | Where                                                                                | Fields searched                                                                                          |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------- |
| Products facets: Trgovine, Lokacije, Kategorije, Marka | `features/products/components/filters/facet-multi-select.tsx`                        | option label via `keywords`                                                                              |
| Pinned places (settings)                               | `components/custom/settings/components/pinned-places-select.tsx`                     | place label via `keywords` (name, plus the county for a shared name)                                     |
| Store-chain picker (price history, map chain filter)   | `components/custom/store-chain/store-chain-multi-select.tsx`                         | chain label via `keywords`                                                                               |
| Add to shopping list                                   | `features/products/components/forms/shopping-list-picker/shopping-list-selector.tsx` | list title via `keywords`                                                                                |
| Updates / blog                                         | `app/[locale]/updates/(browse)/page.tsx`                                             | title, excerpt, content                                                                                  |
| Suggestions                                            | `app/[locale]/suggestions/components/suggestions-client.tsx`                         | suggestion fields                                                                                        |
| Digital cards                                          | `features/digital-cards/utils/display/card-sorting.ts` (`filterCards`)               | card name, store name, note (never the card number)                                                      |
| Digital card store field                               | `features/digital-cards/hooks/use-store-options.ts`                                  | chain label and community names, folded with `normalizeForSearch` (the Autocomplete's own filter is off) |
| Shopping lists index                                   | `features/shopping-lists/components/shopping-lists-client.tsx`                       | title                                                                                                    |
| Watchlist                                              | `features/watchlist/hooks/use-watchlist-data.ts`                                     | product name, brand                                                                                      |
| Watchlist suggestions                                  | `features/watchlist/hooks/use-watchlist-suggestions.ts`                              | product name, brand                                                                                      |
| Admin contact inbox                                    | `app/[locale]/dashboard/components/admin-contact-table.tsx`                          | name, email, subject, message                                                                            |
| Products text search                                   | `features/products/hooks/filters/use-infinite-products.ts`                           | server-side on our backend (`/v1/search`), kept in its order                                             |

Every multiselect also offers "Odaberi sve" and "Ukloni sve" above its list (`components/custom/form/multi-select/multi-select-bulk-actions.tsx`). With a search typed, "Odaberi sve" takes only the options this same matcher keeps, skipping disabled ones; "Ukloni sve" always clears everything.

The seven `filterByFields` callers gained tokenized, ranked, abbreviation-tolerant search **without any call-site change**, because its signature did not move.

## 8. Key files

| Path                                                      | Role                                                                                        |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `utils/search/command-filter.ts`                          | `commandFilter`, the cmdk adapter                                                           |
| `utils/format/strings.ts`                                 | `normalizeForSearch` (the fold) and `compareHr` (the sort)                                  |
| `utils/format/generic.ts`                                 | `filterByFields`, now a thin wrapper over `scoreFields`                                     |
| `features/products/utils/product-filters.ts`              | `normalizeChainCode`, the code-only normalizer                                              |
| `components/custom/search/search-draft-store.ts`          | Typed text apart from the URL, shared by the product search boxes                           |
| `components/custom/live-status/debounced-status.tsx`      | The screen reader only status every search count goes through, with its 600 ms settle delay |
| `components/custom/live-status/search-results-status.tsx` | `SearchResultsStatus`, the count with the search word for the pages that filter as you type |

**Libraries: none.** Matching is entirely in-repo. cmdk `^1.1.1` supplies the combobox, but its own `command-score` filter is replaced by `commandFilter`.

## 9. Product search on the backend

Since step 5 of the price platform plan (#774), `GET /v1/search?q=&chains=&sort=&page=&size=` searches our own products (`ProductSearchService`). The search page calls it at the price API address, or through `/api/cijene/products` (`fetchOwnSearch`) where none is set, 100 matches a page in the order the "Poredaj" select keeps in the URL as `sort` (best match, lowest or highest price, unit price, name), with the query cut to the backend's 100 characters; the browser never re-sorts them. The next page loads as the list end comes near, also when the browser's filters leave a page too short to scroll (`useSearchProductPages`, `use-infinite-products.ts`). Each hit and product carries its pack size as `quantity` and `unit` in kg, l, kom or m (issue #871), from which the card shows the price per unit. `GET /v1/search/version` names the last rebuild of the search table (`rebuiltAt`, `none` before the first), and the browser stamps its saved search pages with it, so results saved before an import are fetched again ([PRODUCTS.md §11](PRODUCTS.md#11-caching-and-offline)). A typed barcode still takes the product lookup first, which also finds a product no store offers now, and a dated or fuzzy search, or a backend that has not imported a day yet (503), still goes to cijene.dev. That answer is filtered by the picked brands on the Next server, and is empty under a category pick, since cijene.dev knows none of our aisles.

- **The table.** The price worker rebuilds `prices.search_product` after every import and every label load (`worker/src/search/rebuild.ts`). It holds one row per product some store prices now, with keys linked in `catalogue.product_link` merged under the main key. Each row has the display name (the longest uncut cleaned chain name with diacritics; a chain's names count as cut at its longest length when 100 or more of them pile up there, as Spar's do at 30 characters), the pack size most of its chain products share, the lowest price per kg, l, piece or m (`min_unit_cents`, the lowest price over that pack size, as the product card works it out, since taking each chain product's price over its own size let one chain's wrong size, such as Stridon's "1/5" read as 1 l on a 0.2 l milk, put a product at a fifth of its unit price), the most common brand, the type label and its aisle, the chains, the stores, the lowest price and a `tsvector` of every chain name, brand and the type's Croatian name, lower case and without diacritics. `prices.search_word` lists the catalogue's words with how many products use each, and `prices.search_state` holds the time of the last rebuild, when the backend reloads its copy of the words, the type names and the special variants (`SearchCatalogue`, the variants from their own small table `prices.search_variant`). Rows are stored by product type, those in most chains first, because a search mostly finds products of one type and then reads neighbouring rows. The `tsvector` holds no word positions, so phrase search and `ts_rank` would need them back. `prices.search_hit` holds what a result shows for each chain (lowest, highest and average price, the chain's own name and code, the price day), written in the same rebuild; `SearchHits` reads it for search and category pages, and looks the prices up live for a product without a row and while the newest import or change of product links (`rebuilt_at` at `-infinity`) has no rebuild after it that also prepared them (`search_state.results_prepared`), so a failed rebuild or a rolled back worker makes search slower and never shows yesterday's prices. On dev on 2026-12-12 the rebuild took about 2 minutes for 586,717 products (252 MB with its index) and 103,954 words with `simple` alone, and 300 seconds for 587,440 products and 112,933 words once each word was stored as its lemma and as written (#854, Croatian word forms). A failed rebuild is logged and leaves the last one.
- **Folding.** `SearchFolding` folds the query letter for letter as the worker folds names (`translate(lower(...))`), so both sides must list the same letters.
- **Query.** The words are folded and checked against the catalogue's words. A word the catalogue lacks, or has on 3 products or fewer while a word one edit away has 50 times as many (MLIJKO on one sun lotion), becomes the closest common word with the same first letter (1 edit, 2 from 8 letters). The last word matches as a prefix. A query of fewer than 2 letters that is not a key finds nothing, since one letter would match most of the catalogue. `resources/search/synonyms.tsv` replaces phrases ("koka kola" to "coca cola") and adds words ("dezodorans" also finds DEO), with no reindex.
- **Ranking.** Tiers first: the exact product key (a typed barcode), the exact name or its start, all words, any word. The last tier is used only when fewer than 24 products in the asked chains hold all the words, before the aisle, type and brand filters, so the results, their total and the filter counts agree. In it, prepositions and conjunctions ("za", "i", "od"), units ("g", "ml", "kom"), numbers of up to 3 digits and sizes such as "1l" never match alone (`WEAK_WORDS` in `SearchQuery`), while "bez" does, since it changes the meaning: "pasta za zube" matched 188,136 products through "za" and took 25 seconds on dev (owner, 2026-12-24, on the shorter lists: "Yes (Recommended)"). Inside a tier: the product type the query names (from the types' own Croatian words, or else the type held by 60% of the best 50 matches, out of at least 5), then that type's aisle, then plain products before special variants the query does not ask for, then the chosen sort (most chains and stores, price, name). A price sort stays inside the tiers. The variants are word starts kept by the worker (`worker/src/search/variants.ts`), which stores the ones each product name holds in `prices.search_product.variants`; the backend reads them from there, so search and category pages share one list. A query asks for a variant when one of its words starts a part of the variant, or is a start of 4 or more letters of one ("prot" asks for protein); a variant that opens with a connector ("bez", "low") also needs that word, so "šećer" still pushes sugar-free products down while "bez šećera" asks for them (owner, 2026-12-12: "Push special variants down"). On dev the most widely stocked breads were Dr. Schär gluten-free (2,055 stores) and Mestemacher protein (2,128), against about 740 for plain Mlinar polubijeli, so store count alone listed them first for "kruhovi". A product without a type label never fits the query's type, which is why unlabelled fresh produce on in-store codes ("BANANA kg", 1,043 stores) comes after labelled ones such as "BANANA IIKL" until #844 (label every product with a type) reaches single-chain products; on 2026-12-12, 448,550 of 586,717 search rows had no label.
- **Filters.** `GET /v1/search/facets` (`SearchFacets`, issue #911) counts the matches by aisle, type and brand in one pass, over every match in the asked chains. Categories are counted under the picked brands and brands under the picked categories, and an option the other filter rules out stays at zero. `/v1/search` and the facets take `aisles` and `types` (comma-separated ids; a match fits any of them) and `brand` (one parameter per brand, since a name may hold a comma; upper and lower case are one brand). Unsure type guesses count here although a hit does not name them, because a filter that hides a match is worse than one that lists a neighbour; a match with no type at all disappears under a category filter (73 of 2,027 for "mlijeko" on dev on 2026-12-23). At most 500 brands come back, the most common first, plus the picked ones. On dev the count took 11 ms for "mlijeko" (2,019 matches), 32 ms for "krema" (9,580) and 80 ms for "set" (30,156) with the rows in memory, and 0.5 to 2.5 seconds read from disk the first time.
- **Aisle and type on a hit.** A hit names its type and aisle only when its label is checked or a sure guess (`type_sure`), as the category pages list it; a product lookup carries the same pair (`ProductPlacements`), which is what shopping lists and the watchlist group by.
- **Keys.** A typed barcode linked under another product (`catalogue.product_link`) finds the main product. The exact-name tier compares words only, so "2,8%" in a name meets "2 8" in a query. A name sort is alphabetical over the products with every word, then over the rest.
- **Speed.** The text index takes 2 to 3 ms; a first search is slow when its product rows and prices come from disk, since dev's database holds 9.5 GB and keeps about 320 MB of it in memory. On dev on 2026-12-24, before the changes of #957 (prices load slowly), 36 queries took 993 ms the first time at the median, 1,610 ms at the 90th percentile, and 229 ms when repeated. After them (#959, faster product search), 36 common words took 147 ms the first time at the median, 371 ms at the 90th percentile and 855 ms at most, and 61 ms when repeated; the same words had taken 620, 2,971 and 25,883 ms that morning. A sample of 60 products showed the same prices prepared and live.
- **Busy.** At most 2 searches run at once, of which at most one counts filters, so counting never takes both slots (a count waits for its own turn and then for a search slot, up to 4 seconds in all); another waits up to 2 seconds for a turn and then answers 429 with `Retry-After: 5` (`PricePageSlots`), rather than waiting 30 seconds for a database connection, so a scraper burst cannot hold the backend's connections ([INFRASTRUCTURE.md](INFRASTRUCTURE.md), Sentry DISSCOUNT-BACKEND-M, 2026-12-22). Each hit's chain prices come from the worker's saved figures ([PRODUCTS.md](PRODUCTS.md) section 3). One visitor can hold both turns; a limit of one per visitor was left out, because people on one mobile network can share an address and would wait on each other (owner, 2026-12-23: "Leave it").
- **Croatian word forms.** The database image (`db/Dockerfile`) adds LibreOffice's hr_HR Hunspell dictionary (GPL 2.0, LGPL 2.1 or MPL 1.1), pinned to a commit and checked by hash, with č, ć, đ, š and ž folded as search folds them (owner, 2026-12-08: "Dictionary in custom image (Recommended)"). The `prices.hr` configuration (`V23`) gives each word its lemma, and `simple` keeps words the dictionary lacks, such as brands. The search document holds every word both as its lemma and as written, since a word still being typed ("krastavc") is a prefix of what is written (KRASTAVCE) and not of the lemma (krastavac). A word the dictionary knows is never taken for a typo, and the query's type is also found through its lemmas ("kruhovi" names bread). The tiers split "all words" in two: every word whole (as written or as its lemma), then the last word as a prefix, so for "piva" beer comes before Pivac meat. From 5 letters, the typo fix also reaches a word two edits away when it is on 20 times as many products ("mliko" is mlijeko, not the brand MIKO).
- **Measured** on a graded set of 200 queries (100 drafted on 2026-12-08, 100 added on 2026-12-12; a Sonnet agent graded the top 10 of each 0 to 3, 2,092 results, 50 queries flagged for a check by hand), on a copy of dev's search table, with results not yet graded counted as wrong: P@5 (share of the top 5 graded 2 or 3) 0.954 before the dictionary and 0.950 with it, with 18 new results not yet graded; word forms 0.85 before and 0.97 with it; brands, products and barcodes 0.99 or more. The worst are raw chicken against ready meals ("piletina"), cold cuts against raw breast ("pileća prsa"), still water for "kisela voda", and LED.ČAJ (iced tea) for "led". The set and grades are kept outside the repo until they are checked and frozen into a backend test.
- **Unit price sort.** `sort=unit_price` orders by `min_unit_cents` inside the match tiers, products without a size last (owner, 2026-12-13).
- **Not yet:** labels for every product (141,184 of 586,717 products had one on 2026-12-12).

## 10. Other backend search

The only other server-side search is the store-name suggestion lookup (`GET /api/store-names?q=`, `StoreNameSuggestionRepository.search`), a substring match on a normalised name that ranks prefix matches first. Every other "search" outside products is the browser filtering an array it already downloaded, which is fine at the current sizes and would not be at ten thousand rows.

## 11. Gotchas & lessons learned

**Folding is not a substitute for fuzzy matching.** This is the mistake that created the system. cmdk's default filter scores `Baška` against `baska` at exactly **zero**, so diacritics genuinely were broken. But replacing that filter with a fold-and-substring matcher scored `Velika Gorica` against `vgorica` at zero, losing a capability nobody asked to lose. Fold first, then match; the two are layers, not alternatives.

**cmdk scores the item's `value`, not just what you see.** Where the value is a code or a UUID, that produces hits with nothing visible to explain them. Pass the label as `keywords` and `commandFilter` will search those instead of the value.

**A containment test on a short string means nothing.** `chainMatchesPinnedStore` requires `MIN_CONTAINMENT_LENGTH` (3) on both sides before falling back to `includes`, because a store pinned as "K plus" normalizes to `k`, which sits inside konzum, kaufland and ktc alike. Exact equality is still checked first, so a genuinely short code is unaffected.

**The prepared query is shared, so it is frozen.** `prepareQuery` memoizes one entry, and that object is handed to every caller in the process, module state included on the server. It is `Object.freeze`d rather than copied, so a caller that sorted or pushed to `tokens` cannot corrupt the query for whoever holds it next.

**The normalize cache evicts, it does not clear.** `normalizeCached` is bounded at 8192 entries and drops the oldest half when it fills, because products are scored through it too and a loaded list holds thousands of distinct names. A wholesale clear mid-pass would leave the rest of that same pass missing every lookup.

**Normalize both sides of every comparison, or neither.** `resolveAllowedChains` filtered raw selections against a set built with `normalizeChainCode`, so a chain whose casing came from a hand-edited URL silently vanished from the filter with no sign anything had been dropped.

**Chain codes are normalized differently from prose, on purpose.** `normalizeChainCode` trims and lowercases but does **not** fold diacritics, because codes are identifiers and folding could collide two distinct ones. `normalizeForSearch` folds. Do not "unify" them.

**`normalizeForSearch` is an identity key, not only a search helper.** Twelve files use its output to key maps for facet counting and dedupe. Changing what it returns would silently change facet counts, which is why the memoized wrapper returns exactly the same string.

**Do not put a React library in the shared matcher.** `filterByFields` is imported by `app/[locale]/updates/(browse)/page.tsx`, which is a server component. That is why `subsequenceScore` is hand-written instead of borrowing cmdk's `command-score`.

**Watchlist suggestions add tie-breakers after relevance.** `use-watchlist-suggestions.ts` sorts by the match score first, then by how many shopping list rows carry the product, then by discount. Scores tie readily, so the tie-breakers still decide much of the order.

**Chains and places are still filtered in the browser.** Categories and brands are filtered and counted on the backend over every match (#911), but the page filters chains and cities over the result pages loaded so far, so the counts beside those two can miss matches on later pages.

**Never `reset()` a search field's form.** `SearchBar` uses `register`, and `reset` also resets react-hook-form's field references. The input only registers again if `register("query")` runs again, which the React Compiler's memoization prevents, so the old text stays and typing is ignored until a reload. `use-search-bar-query.ts` pushes the draft into the form with `setValue` instead.

**Product search boxes mirror one draft; the URL stays the submitted query.** The header, sidebar, home hero, `/products` page and phone sheet all render `ProductSearchBar`, because each has its own submit button and each used to submit only its own field, so a button did nothing or searched old text when the words were typed in another box. A field shows what was typed (`productSearchDraft`), else the URL's `q`. Typing writes only to the draft, so results change on submit alone (the decision on #162, search while typing). A change of `q` from elsewhere (Back, a link) drops the draft, a clear empties it everywhere, and a box that mounts later (the opened sheet) picks it up. A draft survives moving between pages while `q` does not change, and a full reload drops it. Local filters (watchlist, lists, cards, map, updates, suggestions) use `SearchBar` directly, which gives each its own private draft, so they cannot mirror.

**A navigation the field started never overwrites newer text.** The URL follows a submit, a clear or a live filter keystroke in a transition, so more can be typed before it lands. `search-draft-store.ts` lists the queries its fields sent the URL to. When one lands, the draft stays if it now says something else, and is dropped if it matches. A `q` not on that list came from elsewhere and always wins. The live filter's sync also compares its render's text with the store before sending: a route change replaces the draft earlier in the same effect pass, and sending the old text would push a new history entry over the one Back just reached.

**A closing sidebar hands focus to its trigger.** The closed sidebar is `inert`, so focus left inside it would fall to the top of the page. `setOpen` in `components/ui/sidebar.tsx` moves focus to the trigger on screen before closing, when focus is inside the sidebar; a search from a field outside it keeps its focus. The mobile drawer does the same in the `finalFocus` of its `DrawerContent` (Base UI's own return goes to whatever opened it, which a link can unmount: the map swaps the header trigger for its own, and Safari never focuses a tapped button): it refocuses the opener recorded in `initialFocus`, or else the trigger on screen. A scan has focus in the scanner dialog at that moment, so `camera-scanner.tsx` makes the same move when the dialog closes and its opener has gone inert; in the drawer the scan button is still mounted for its roughly 450 ms exit transition, so the scanner returns focus there and the drawer's `finalFocus` has the last word. Otherwise it returns focus to the opener (the scan button), or to its field when the button is gone, because Radix restores focus only to a `DialogTrigger`.

**A clear or a blank submit never leaves the page.** A bar off its search route has no `q` to drop, so clearing it only empties the field, and a live filter's own sync drops its query. Enter on only spaces searches nothing and at most closes a touch keyboard; Enter on a field emptied by hand drops `q` only where the search route is the current page.

**Product bars suggest searches from the device, and never fetch.** Every `ProductSearchBar` wraps its field in Base UI's `Autocomplete` (`search-suggestions.tsx`), so it is an APG grid combobox: focus stays in the input, arrows highlight a cell, Enter or a press on a row runs that search through the same path as a submit, and Enter with nothing highlighted submits the typed text. Each recent search has a second cell, an x that removes that one and leaves the list open, which is why this is a grid: a button inside a listbox option is not reachable by keyboard. An empty field lists the recent product searches; a typed one ranks recent searches and names of already loaded products through `scoreFields` (`rankSearchSuggestions`, at most eight). The names come from `getCachedProductNames`, read once per opening and capped at 1000 so a keystroke never walks the cache or churns `normalizeCached`. A new visitor has only what they search. A row never opens a product page, because a suggestion says what to search, not which result to take (the decision on #406).

**A search is remembered only when a field submitted it and it found something.** `markProductSearchSubmitted` notes the query, and `useRecordProductSearch` in `ProductsClient` stores it once results settle, so a shared link or Back records nothing. The list is `productRecentSearches`, five at most, cleared when a signed-in session ends and removable one by one. A guest signing in keeps theirs.

**A list shows only under the focused field.** The bars mirror one draft, so one left open would rise under typing in another; blur closes it.

**The field is `type="text"`, not `search`, once it suggests.** ARIA in HTML does not allow a combobox role on `type="search"`. `inputMode` and `enterKeyHint` keep the phone's search key.

**Base UI's hidden input stops Enter submitting a form with no button.** A browser submits implicitly only when the form has a single field or a default button. The header bar has neither once the hidden input is there, so `SearchBar` calls `requestSubmit` itself.

**Placeholder results are not settled results.** `useSearchProductPages` keeps the previous search's products as placeholder data while the next query loads, so the list does not blank on every search. While that is on screen React Query reports `isLoading` false, so `useInfiniteProducts` exposes `isRefreshing` (`isPlaceholderData`), and the products page holds the count in the title and the screen reader status back until it clears; the grid is dimmed and `aria-busy` meanwhile. When the carried over results filter down to nothing (the previous search found none, or the active filters hide them all), `useInfiniteProducts` reports loading instead, because an empty state there would read as the answer to the new query. React Query hands the placeholder the last search that had data, so a search typed after clearing the field shows the results from before the clear, dimmed, until it loads.

**A screen reader hears the result count once typing stops, with the search word.** A visible count heading is not a live region, so each search page also renders a screen reader only `role="status"`. The watchlist, shopping lists, suggestions, updates and digital cards render `SearchResultsStatus`, which says, for example, `3 rezultata za "mlijeko"` from one key, `shell.search.resultsStatus`. It is empty with no query (or only spaces) and while the page's data loads, so a half loaded list is never read as no results. These pages filter on every keystroke and `autoSearch` updates the URL each time, so `DebouncedStatus` holds the text until it has not changed for 600 ms (the same delay the search suggestions use); a fast typist hears one count. The search word is in the sentence so two searches that land on the same count still differ and both get read out; the products page names it too (`products.list.resultsStatus`, which keeps its own "ili više" tail for a capped search and is not debounced, because it searches on submit). The map is the exception: its count covers the chain, open now and near me filters as well as the search, so it keeps its own message without the word, and two filter changes that leave the same number of stores are read only once. Each region stays mounted and has no `key`, because a region added with its text already inside is not read out; for the same reason suggestions and updates opened with `?q=` in the URL say nothing on load, while the watchlist, shopping lists and digital cards read the count once their data has loaded. On the watchlist the status sits next to the search bar, outside the tabs, so it survives switching to the suggestions tab; it counts watched products only.

## 12. Future improvements & TODOs

- **Sorting rework** (in sprint on the roadmap). The comparator layer in `rank.ts` exists for this. The item asks for sort-by controls on products, the watchlist and shopping lists, with the default product order being match ranking, then popularity, then chain count, then location count. The first three terms are already expressible; **popularity does not exist yet** and needs a backend counter over watchlists and shopping lists, deduplicated per user so one person cannot inflate it.
- **Server-side search outside products and pagination.** Nothing exists beyond product search and the store-name lookup ([§10](#10-other-backend-search)). This becomes urgent the moment the admin panel grows past its two current tabs.
- **`GET /api/admin/users` is unbounded** and WAU/MAU is counted client-side over every user row, which structurally prevents ever paginating that endpoint. Recorded here rather than fixed.
- **`components/ui/chart.tsx` sorts labels with a locale-less `localeCompare`**, so Croatian diacritics collate wrongly in chart tooltips. It is shadcn output, but editing that folder is fine where the primitive is the natural home for the change, and a comparator the whole app needs in Croatian qualifies. Swapping it for `compareHr` is a one-line fix nobody has taken.
- **One surface has a search box that matches nothing.** `sidebar-filter-menu.tsx` lists several hundred options with no filter box at all, an obvious consumer for this system. The map search is wired up: it filters the store list and the map by chain, city and address through `filterByFields` (`use-visible-stores.ts`).
- **Consider a library only if a surface really holds 10k+ rows client-side.** None does today. If one ever does, `MiniSearch` (7kB, zero dependencies, a `processTerm` hook that takes `normalizeForSearch` directly) is the closest fit; `uFuzzy` is faster and smaller but has a much smaller user base.
