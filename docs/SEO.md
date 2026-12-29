# PingAI: Crawling and Indexing (SEO)

How search engines and AI crawlers find, fetch and index PingAI: real status codes, the cached server lookups that feed crawlable pages, the product page markup, the category and chain hubs, the sitemaps, robots rules, page metadata and IndexNow. Issue #530 (SEO and AI search) is the tracking issue; issue #230 (product page SEO) started the work.

> **Mental model in one sentence:** every page a crawler should index renders its content, title and canonical in the first HTML without JavaScript, answers a real 404 or 500 when it has nothing true to show, and is listed exactly once in a sitemap that the backend's daily catalogue import keeps current.

---

## 1. Quick reference

| Thing                | Where                                                                                                             |
| -------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Sitemap index        | `/sitemap-index.xml` (`frontend/src/app/sitemap-index.xml/route.ts`), the one URL to give Search Console and Bing |
| robots.txt           | `frontend/src/app/robots.ts`                                                                                      |
| Category taxonomy    | `worker/src/catalogue/taxonomy-v3.json`, loaded by the price worker                                               |
| Catalogue import     | `backend/.../productimage/catalog/` and `productimage/jobs/ProductImageJobs.java`                                 |
| IndexNow key file    | `/<INDEXNOW_KEY>.txt`, rewritten to `frontend/src/app/indexnow-key/[key]/route.ts`                                |
| Crawler check script | `frontend/scripts/seo-check.sh <base-url>`                                                                        |
| Indexable origin     | only `https://pingai.eu`; every other origin (dev, local) is `noindex` everywhere                                 |
| Product page details | [PRODUCTS.md §5 and §6](PRODUCTS.md#5-the-product-page)                                                           |

**Daily workflow:** nothing to do. The catalogue import runs by itself, the sitemaps and hubs follow it, and IndexNow tells Bing about new and gone products. Search Console and Bing Webmaster Tools are checked by hand (see [§13](#13-what-is-automatic-vs-manual)).

---

## 2. How a crawler sees the site

```mermaid
flowchart TD
    C[Crawler] -->|GET /robots.txt| R[robots.ts: disallows + Sitemap line]
    R --> SI[/sitemap-index.xml/]
    SI --> SM[/sitemap.xml: static pages, updates, chain hubs/]
    SI --> SC[/categories/sitemap.xml: aisles and types with products/]
    SI --> SP[/products/sitemap/0..19.xml: listed products/]
    SP -->|EANs| BE[(Backend: product_image_set<br/>priced in the last 14 archives<br/>and offered now)]
    SC -->|counts| BE
    C -->|GET a page| PX[proxy.ts: malformed product id?]
    PX -->|yes| F404[404]
    PX -->|no| PG[Page renders on the server, no loading.tsx above it]
    PG -->|exists| OK[200 with title, canonical, JSON-LD in the first HTML]
    PG -->|unknown| NF[notFound: real 404, noindex, no canonical]
    PG -->|upstream outage| ERR[throws: error.tsx with a 500, crawler retries]
    IMP[Daily catalogue import] --> BE
    IMP -->|added and dropped EANs| IN[IndexNow: Bing, Yandex and others]
```

Each status code is chosen on purpose:

- **200** only when the page has real content. Crawlers index what they get.
- **404** for anything that does not exist. A 200 page that says "not found" is a soft 404, which Google reports as an error and keeps crawling.
- **500** when an upstream source is down. Google treats a 5xx as temporary and comes back, while a 200 shell or a `noindex` could drop a real product from the index.

---

## 3. Real 404s and the missing `loading.tsx`

A `loading.tsx` file wraps its segment in a Suspense boundary, so Next starts streaming the spinner at once. The Next docs say "Starting the stream sends the response headers and fixes the status code", so once a spinner has streamed, a later `notFound()` can only add a `noindex` tag to a page that already answered 200. Next maintainers closed vercel/next.js #93253 and #45801 as expected behaviour.

Before #530 the only loading file was `app/[locale]/loading.tsx`, above every page. Every unknown product, unknown route and bad suggestion id answered 200. It also pushed the page content out of `<main>` and moved `<title>` and the canonical deep into the body for crawlers.

Now there is no loading file on `[locale]`. The spinner lives in `app/[locale]/components/page-loading.tsx`, and each segment that wants it re-exports it from its own `loading.tsx` (the home page, the user pages, `/map`, `/statistics`, the legal pages, `/offline`, `/dashboard`). The list pages moved into route groups, `products/(browse)`, `suggestions/(browse)` and `updates/(browse)`, so they keep their spinner while their `[id]` siblings sit outside it.

These pages call `notFound()` and have no loading file anywhere above them:

| Page                               | 404 when                                                   |
| ---------------------------------- | ---------------------------------------------------------- |
| `products/[id]`                    | upstream answers 404 for the EAN                           |
| `categories/[slug]`                | unknown slug, a malformed `?page=`, or a page past the end |
| `chains/[slug]`                    | a chain code with no name and logo in `storeNamesMap`      |
| `suggestions/[id]`, `updates/[id]` | unknown id                                                 |
| `[...rest]`                        | any other unknown path                                     |

`app/[locale]/loading-boundaries.test.ts` walks from `[locale]` down to each of these pages and fails if it finds a `loading.tsx` on the way. Add a page that can 404 to its `NOT_FOUND_PAGES` list.

**Finished pages show at once.** Since React 19.2, content inside a Suspense boundary (a `loading.tsx` is one) goes into a hidden block once the page passes 12,800 bytes, even when it was finished on the server. The visitor saw the spinner for at least 300 ms, until a script swapped it, and a crawler without scripts saw it for good. React has a number for that limit (`progressiveChunkSize`), but Next has no setting for it yet: [vercel/next.js #103075](https://github.com/vercel/next.js/pull/103075) adds one. Until it ships, `frontend/scripts/show-finished-pages.mjs` raises the number to 1 MB in the installed Next before every build, and stops the build when a Next update moves the text it looks for. Drop the script once the setting is out.

**Search fields are real from the first HTML.** `useSearchParams` makes a prebuilt page ship its Suspense fallback, so the fallback of the product search bar is `product-search-bar-stand-in.tsx`: the same field without the address bar. React replaces a fallback instead of taking it over, so `use-early-search-typing.ts` carries the text and focus into the real field, and until scripts run Enter sends the form to `/products?q=` by itself.

Malformed product ids never reach the page: `proxy.ts` answers an id that is neither 8 or more digits nor a cijene `chain:code` key with a 404 before rendering.

---

## 4. Cached server lookups

Crawlers fetch many pages, and the price API (cijene) is one shared token with a quota the hosted service enforces and does not publish. So every server lookup a crawlable page makes is cached.

| Lookup                             | File                                       | Cache                                                      | On failure                                         |
| ---------------------------------- | ------------------------------------------ | ---------------------------------------------------------- | -------------------------------------------------- |
| Product (`/v1/products/<ean>`)     | `lib/cijene-api/server/get-product.ts`     | `unstable_cache`, 1 hour, 1 minute when no store offers it | `missing` on a 404, `unavailable` on anything else |
| Chain stats (backend `/v1/chains`) | `lib/cijene-api/server/get-chain-stats.ts` | `unstable_cache`, 1 hour, one call serves every chain hub  | `null`                                             |
| Aisles, types and counts (backend) | `lib/api/catalog-categories/server.ts`     | `fetch` revalidate 10 minutes, 10 second timeout           | throws, so the page answers 500                    |
| Category products (backend)        | same file                                  | `fetch` revalidate 10 minutes                              | throws, or `null` for an unknown aisle or type     |
| A product's aisle and type         | same file                                  | `fetch` revalidate 10 minutes, 2.5 second timeout          | `null`; the breadcrumb leaves the category out     |
| Listed EANs for sitemaps (backend) | `lib/api/product-images/server.ts`         | shared copy for 10 minutes, 15 second timeout              | throws, so the sitemap answers 500                 |

The rules behind the table:

- **Rebuilds.** Both successful product lookups and remembered misses belong to one search rebuild. Before the first rebuild, a separate key changes every minute to limit calls to the hosted price API. The first local rebuild supersedes that key immediately. While the worker is preparing new results, including after a repair of the same archive, or the version cannot be checked, requests bypass stored prices and earlier misses. New 404s are remembered for 15 seconds during that interval and discarded as soon as the rebuild is current. A known miss can still delay starting optional photo and category work until the product answers.

- **An outage is never cached.** The cached function throws on a 404, an outage or a bad response shape, and `unstable_cache` stores only values that resolve. A one minute blip therefore cannot hide a product for an hour. The wrapper around it turns the error into a result.
- **A miss is remembered, briefly.** A product upstream does not know is kept in an in-memory set for 10 minutes (`createExpiringKeySet` in `lib/expiring-key-set.ts`, at most 10,000 keys per server process, oldest dropped first), so repeated requests for a missing EAN during a stable rebuild cost one product lookup per 10 minutes. Each request still checks the search version so a newly added product can appear immediately. The photo and category lookups start with the product, but not for a barcode already remembered as missing. The product's category lookup keeps its 404s the same way. A miss is trusted for minutes, not the hour a find gets, because upstream may add the product soon. The answer that no store offers a product is stored like any find, because a refresh that threw would keep the old prices in the cache for good, but after a minute each request asks the backend again, so engines told about a returned product do not read its old `noindex`.
- **`fetchedAt` travels with the value.** The data cache serves a stale copy while it refreshes, so each cached product and price carries when upstream actually answered, and the "refreshed" label on the page shows that time. Within one unchanged rebuild a product nobody opened for days can get that old copy once, in its HTML, JSON-LD and `dateModified`, while the refresh runs; the browser sees the old `fetchedAt`, refetches, and the page updates after hydration. Barcode search shares the same cached product but sends no `fetchedAt`, so a search result can be up to that age too. This is accepted because prices change about once a day and the next request gets the fresh copy.
- **React `cache()` around each lookup** means `generateMetadata` and the page share one call per request.
- `SERVER_LOOKUP_REVALIDATE_SECONDS` (3600) in `server-lookup-cache.ts` is the one TTL for upstream lookups; prices change about once a day.

---

## 5. The product page

The full page flow is in [PRODUCTS.md §5](PRODUCTS.md#5-the-product-page) and its metadata and JSON-LD in [PRODUCTS.md §6](PRODUCTS.md#6-seo-metadata-json-ld-and-sitemaps). The crawl relevant parts:

- **Everything is awaited, nothing streamed.** The product, its prices, the confirmed photo and its category load before the HTML is sent, so a crawler without JavaScript finds the name, photo and prices inside `<main>`.
- **`<h1>`.** `ProductInfoDisplay` renders the product name as an `<h1>` on the product page and as an `<h3>` in the product modal, which sits under another page's heading. The look is the same.
- **Breadcrumbs.** Početna › Proizvodi › aisle › type (when a category page lists the product) › product. `PageBreadcrumbs` (`components/custom/common/display/page-breadcrumbs.tsx`) renders the visible trail and a `BreadcrumbList` JSON-LD from one list of steps, so the two never disagree. The aisle and type come from the backend (`GET /v1/products/{key}/category`), their slugs and names from the category tree (`product-placement.ts`).
- **Server photo.** A confirmed main photo is loaded on the server and seeded into the gallery's query, so the first HTML has the `<img>` with its alt text, width and height ([PRODUCT-IMAGES.md](PRODUCT-IMAGES.md#7-how-photos-reach-the-page)).
- **Offers.** The `Product` JSON-LD has one `AggregateOffer` (lowest and highest chain price, EUR) with one `Offer` per chain inside it, each with its lowest price and the chain as `seller`. Google documents `AggregateOffer` for sites that compare prices; the nested offers are valid schema.org that Bing lists in its product guidance. No `availability`, `priceValidUntil` or ratings, because the page states none of them.
- **Freshness.** `dateModified` is the newest `price_date` of any chain, and the page shows the same day as "Cijene objavljene …" under the chain table (`prices-published-on.tsx`). It is the day the chains published the prices; the separate "refreshed" label shows when we last fetched them.
- **Similar products.** Up to 8 links to other products of the same type, server rendered (`similar-products.tsx`). They come from page 1 of the type's listing on our own backend, so they spend no upstream quota.
- **Price API outage.** The page throws and the error view answers 500 (see [§2](#2-how-a-crawler-sees-the-site)). `products/[id]/error.tsx` shows the generic error card, unless this browser saved the product in its offline cache, in which case it shows that saved copy and still reports the error. Crawlers have no saved data, so they always get the error card with the 500.

---

## 6. Category hubs

The pages use our own taxonomy of 29 aisles and 360 product types (price platform plan #774, step 5). The worker loads it from `worker/src/catalogue/taxonomy-v3.json` into `catalogue.aisle` and `catalogue.product_type`, and each product's type label into `catalogue.product_label` ([PRICE-WORKER.md](PRICE-WORKER.md)).

**Which products a page lists.** A product appears on its type's page, and so on its aisle's page, only when its label is checked (owner, builder review, a model pair, Haiku, Luna or Decision 1) or a local model's guess at least 70% sure (owner, 2026-12-12: "Checked + sure guesses"). The worker marks those rows `type_sure` when it rebuilds `prices.search_product` after each import, so the pages and the counts change with the day's import. Search still ranks by every label, sure or not.

**Order.** The worker computes it after each rebuild of the search table (`worker/src/search/ranks.ts`) and stores `type_rank` and `aisle_rank`, so a page is an index range and stays the same between crawls. Both run from 1 without gaps, so the backend reads the last one as the product count: 0.16 seconds for the whole category tree on dev, where counting the rows took 23 and the first `/categories` after a deploy ran into the page's 10 second limit (2026-12-23). Within a type: names whose first three words start like the type's name or terms come first, special variants (gluten-free, lactose-free and the rest of `variants.ts`) last, then most stores, most chains and the key. An aisle takes turns between its types (the first product of each type, biggest type first, then the second of each), so every big type shows on page 1, as Baymard advises for default sorts (https://baymard.com/blog/default-sort-type). Measured on 15 everyday types on 2026-12-12, graded by hand: nDCG at 12 of 0.938 against 0.858 for most chains first, with bread at 0.85 instead of 0.38, and 6 wrong labels in the top 12 instead of 13 (owner, 2026-12-12: "Build the full design"). No shop or price site we read orders by the number of chains; Sainsbury's and Konzum call their default "Relevance" without saying what feeds it. The ranking takes about 20 seconds on dev data. One pack size per product waits for the names and sizes work, and click data, once it exists, should check the order. The backend also takes the search sorts (`price_asc`, `price_desc`, `name`), which the pages do not offer yet.

**Backend API** (public, `Cache-Control: max-age=300`, in `pingai.price.search`):

| Endpoint                                    | Returns                                                                                                                                                                     |
| ------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /v1/categories`                        | every aisle in shop order with its types, each with its id, Croatian slug, Croatian and English name and listed product count, empty ones included                          |
| `GET /v1/categories/{aisle}/products?type=` | one page of an aisle's or one of its types' products as search hits with each chain's prices, 24 by default, pages 0 to 2500; 404 for an unknown aisle or a type outside it |
| `GET /v1/categories/first-products?size=`   | the first products of every aisle, 2 by default and 10 at most, for the `/products` landing; the price API address does not let it through                                  |
| `GET /v1/products/{key}/category`           | the aisle and type whose pages list the product, under its main key; 404 when none does                                                                                     |

The tree and its counts are cached in the backend until the worker's next search rebuild (`prices.search_state`).

**Addresses.** `/categories` is the index, `/categories/<aisle>` an aisle and `/categories/<aisle>/<type>` a type. The slugs are the Croatian names in lower case without diacritics, hyphenated (`/categories/pekarski-proizvodi/kruh`), in every locale, because only the Croatian pages are indexed (owner, 2026-12-12: "Croatian, English redirects"). The English id of an aisle or type (`/categories/bakery/bread`) answers a permanent redirect (308) to the slug, keeping the page number. The old 33 categories never reached production, so their slugs have no redirects (owner, 2026-12-09).

**Pages.** The index lists each aisle with its product count and its types with products as cards. An aisle page (`app/[locale]/categories/[slug]/page.tsx`) has breadcrumbs, an `<h1>`, a short intro, its types as links with counts, 24 products with prices and pagination; a type page (`[slug]/[type]/page.tsx`) has the same without the type links. `category-listing.ts` decides the 404s and the redirect for both.

- **Prices on every page.** The listing comes with each chain's lowest, highest and average price from our own import, so no page asks cijene.dev.
- **Intro facts** come only from the shown products' prices (`category-price-facts.ts`): how many chains price them, the range of per-product average prices (owner decision 2026-11-23), and the chain that is cheapest most often, out of how many priced products.
- **Names.** Type names are in `categories.json` of every locale under `types`, and aisle names in `aisles.json`, which the browser also gets because lists group by aisle; one the taxonomy adds before its translation ships shows the taxonomy's Croatian or English name.
- **Pagination** uses plain `?page=N` links with `rel="prev"` and `rel="next"`. Each page has a self canonical (page 2 points at `?page=2`, not at page 1) and a title with the page number. A `page` that is not a plain positive number is a 404. A page far past the known count is a 404 before any backend call (`pageGuard` allows 10% slack, at least 2 pages, because counts can lag the listing for up to 10 minutes after an import); the backend's own total decides the rest. Page 1 always exists.
- **Deep pages.** Public pagination stops at page 2501, the last page the zero-based category API accepts. Deeper URLs return 404 without a backend request.
- **Empty hubs.** An aisle or type with no listed products still answers 200 on page 1 with an "empty" line, so a hub never flips to 404 between imports. It is `noindex` and out of the sitemap while empty (`isHubIndexable`), and the index leaves it out.
- **An empty catalogue is rechecked after 2 minutes.** The listing and the tree are cached for 10 minutes. When the cached answer is empty, which means no import has filled the search table yet, `catalogFetchUnlessEmpty` (`lib/api/catalog-categories/server.ts`) asks again under a separate 2 minute cache entry. Both requests share one deadline, so the recheck never doubles a lookup's time budget.
- **Names in sentence case.** Most chain archives send names in capitals. `getCatalogNameLabel` (`utils/format/labels.ts`) writes a name that is mostly capitals in sentence case, keeps an L after a number (1L, 0,5L) and a short list of acronyms (UHT, BIO, XL, XXL, PET, WC, BBQ, LED) in capitals, and leaves a name already in mixed case alone. The hub list and the similar products on the product page use it.
- **Croatian only.** Translated hubs are `noindex, follow` and carry no hreflang, as with product pages: Google ignores a hreflang set whose other members are noindex.
- **Links in.** The sidebar ("Kategorije"), the `/products` landing and the product breadcrumbs.

The old 33 categories (`taxonomy.yaml`, `ProductClassifier`, `GET /api/products/categories` and the `department`, `category` and `taxonomy_version` columns on `product_image_set`) were removed with V27 (owner, 2026-12-12: "Remove in this PR").

---

## 7. Chain hubs

`/chains` lists every chain we have a name and logo for (`MAPPED_CHAIN_CODES` from `storeNamesMap`), and `/chains/<code>` (`app/[locale]/chains/[slug]/page.tsx`) shows one chain: logo, `<h1>`, an intro with its store count, top cities and price facts from the backend's `/v1/chains`, a link to the map filtered to the chain (`/map?chain=<code>`), and its cities by store count.

- Store counts come from our own store directory (`getStoreDirectory`), counting only the stores the map shows (`chainStores`), so a hub never counts a placeholder the map leaves out.
- The city list shows the 20 places with the most stores and folds the rest into a native `<details>` disclosure (`chain-city-list.tsx`). Every city stays in the server HTML, so crawlers read all of them, and the disclosure opens without JavaScript.
- An unknown or unmapped code is a 404, decided before any lookup.
- A chain with no stores and no prices is `noindex` and left out of the sitemap (`hasChainContent`). When chain stats are unavailable the hub stays indexable, because the store facts come from our own data.
- Croatian only, like the category hubs. The `/chains` pages are the crawlable store directory; the map itself is a client page.
- Linked from the sidebar ("Trgovački lanci").

---

## 8. The `/products` landing

`/products` is a client search page. Below it, `products/(browse)/layout.tsx` renders `ProductsLandingLinks` on the server, outside the segment's `loading.tsx`, so its text and links sit in `<main>` of the first HTML: one intro sentence with the product and aisle counts, a link to each aisle with products, and the 2 most popular named products of each aisle. It asks the backend for those 2 products of every aisle (`POPULAR_PER_AISLE`) in one request, so the first visit after a deploy empties the cache already gets every link; 29 separate requests, two at a time, ran out of time then (#953). Both lookups use the 2.5 second optional timeout. Without the products the aisle links still show, and a backend outage leaves the section out so the search still renders.

---

## 9. Sitemaps

Production `robots.txt` names one file, `/sitemap-index.xml`, a hand-written route because Next writes no index for `generateSitemaps`. It lists:

| File                                  | Contents                                                                                                                                                               |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/sitemap.xml` (`app/sitemap.ts`)     | `/`, `/products`, `/updates`, `/suggestions`, `/map` with hreflang alternates; update posts; the legal pages, `/chains` and the chain hubs with content, Croatian only |
| `/categories/sitemap.xml`             | `/categories` and page 1 of each aisle and type with products, Croatian only                                                                                           |
| `/products/sitemap/0.xml` to `19.xml` | every listed product, Croatian only, split by a stable hash of the EAN so a product stays in the same file                                                             |

- **No `priority` or `changefreq`.** Google ignores both.
- **`lastmod` only where it is true.** Update posts carry their publish date. Products and hubs carry none: the catalogue has no honest per-product change date, and Google uses `lastmod` only when it is "consistently and verifiably accurate".
- **Per request, never at build.** Each sitemap calls `connection()`, because the backend and upstream are not reachable while the Docker image builds.
- **500, never empty.** A failed EAN or category fetch throws, so crawlers retry instead of reading an empty list. The chain part falls back to every mapped chain when the store directory fails.
- `/statistics` stays out until its server HTML has more than a heading.
- **20 product files.** The protocol allows 50,000 URLs per file, so 20 have room for about 950,000 products. Eight files were too few once the catalogue passed 400,000: on 2026-12-12 dev listed 542,367 products, 67,263 to 68,257 per file. `seo-check.sh` fails when a file goes over the limit; raise the length of `PRODUCT_SITEMAP_IDS` before that.

---

## 10. robots.txt and indexability

`app/robots.ts` allows everything except the protected routes (watchlist, digital cards, spending, dashboard), `/reset-password`, `/offline` and `/api/`, each repeated for every locale prefix. Shopping lists are left crawlable on purpose: a disallowed URL is never fetched, so its `X-Robots-Tag: noindex, nofollow` header from `next.config.ts` would never be seen.

Preview deployments omit the sitemap directive but keep pages crawlable so engines can see their exclusions. On any origin other than `https://pingai.eu` (`isIndexableOrigin`), `next.config.ts` sends `X-Robots-Tag: noindex, nofollow` on every response and the layout adds a `noindex` meta, so dev and preview deployments never get indexed. `noindex` does not stop a crawler from downloading pages, so Cloudflare also blocks AI crawlers on dev ([INFRASTRUCTURE.md](INFRASTRUCTURE.md#ai-crawlers-on-dev)).

| Route                                                | Croatian                            | Other languages     | In sitemap          |
| ---------------------------------------------------- | ----------------------------------- | ------------------- | ------------------- |
| `/`, `/products`, `/updates`, `/suggestions`, `/map` | index                               | index, hreflang set | yes                 |
| `/updates/<id>`                                      | index                               | index, hreflang set | yes, with `lastmod` |
| `/suggestions/<id>`                                  | index                               | index, hreflang set | no                  |
| `/products/<ean>`                                    | index                               | noindex, follow     | yes                 |
| `/categories`                                        | index                               | noindex, follow     | yes                 |
| `/categories/<aisle>` and `/<aisle>/<type>`, listing | index, page 2+ too                  | noindex, follow     | page 1              |
| `/categories/<aisle>` and `/<aisle>/<type>`, empty   | noindex, follow                     | noindex, follow     | no                  |
| `/chains`, `/chains/<code>` with content             | index                               | noindex, follow     | yes                 |
| Legal pages                                          | index                               | index, no hreflang  | Croatian only       |
| `/statistics`                                        | index                               | index               | no                  |
| `/offline`                                           | noindex, no canonical               | same                | no, and disallowed  |
| User pages, `/reset-password`                        | disallowed in robots.txt            | same                | no                  |
| `/shopping-lists/...`                                | `X-Robots-Tag: noindex, nofollow`   | same                | no                  |
| Any 404 or error page                                | one noindex from Next, no canonical | same                | no                  |

---

## 11. Metadata rules

- **One robots tag.** The layout sets `robots` only on a non-production origin. Next adds its own `noindex` to 404 and error pages, so a layout robots tag there would make a second one. `not-found.tsx` sets `robots: null`.
- **No canonical where there is no page.** `not-found.tsx` and `offline/page.tsx` set `alternates: null`, because the layout's self canonical would point at the missing URL, at `/_not-found`, or at whatever URL the service worker served the offline page for. The product outage branch sets `canonical: null` for the same reason.
- **Own share preview per page.** A child page's title never reaches the layout's `openGraph`, and a page-level `openGraph` drops the parent's image. `withSharePreview` (`utils/seo/share-metadata.ts`) builds `og:title`, `og:url`, `og:description` and the Twitter card from the page's own title, description and canonical and passes the layout's image through. Every static page and hub uses it; product pages use `productMetadata` with their own 1200x630 photo card. Before this, every page without its own `openGraph` shared the home page's title.
- **`WebSite` JSON-LD** on the home page has `alternateName: "pingai.eu"`, the domain as people type it. "Discount" is left out on purpose: it is a different, common word.
- The `keywords` meta is gone; Google ignores it.
- All JSON-LD goes through `JsonLdScript` (`components/custom/common/shell/json-ld-script.tsx`), which escapes `<` so a product name cannot close the script tag.

---

## 12. IndexNow and the catalogue import

### The import window

The upstream archive for one day holds only the chains that published that day (20 to 28 of 29), and the count swung between 253,000 and 358,000 EANs across 2026-11-20 to 2026-11-22. Reading only the newest archive made products drop out of the sitemap and come back. So:

- **Daily.** `ProductImageJobs.importCatalogue` checks every hour (first check 10 minutes after startup) and imports an archive date once; `product_image_import_run.archive_date` (kind `weekly-import`, an old name kept so the existing row is reused) holds the last date imported. After downtime only the newest date is read.
- **14 archive dates.** `product_image_set.last_seen_on` is the last archive that priced the EAN, and a product counts as listed while it falls within the 14 dates ending at the newest archive (`CatalogListing`, migration `V12`). The window counts back from the newest archive, not from today, so an upstream outage cannot empty the sitemap.
- **Only products on offer now.** A product in the window may have no store offering it at a price we show. Its page then says so, shows the price history and is `noindex` (or answers 404 when we know no name for it), so the lists leave it out: on dev on 2026-12-12 that was 32,807 of 542,367 listed products (24,332 marked unavailable in every store, 7,551 with no current price, 924 not in the price database). After each price import and each catalogue import `ProductImageJobs` sets `product_image_set.has_price` from `PricedProducts` (the same rule by which `GET /v1/products/{ean}` answers with chains), and the sitemap resolves eligible rows to their main barcode before splitting the files. A linked barcode with an offer can supply the main page even when that main barcode has no catalogue row. Category pages read the search catalogue separately. The check is hourly, so a product can be off sale for up to about an hour before the lists follow, and the backend and frontend copies can add ten minutes each. The read takes about 20 seconds on dev, so it runs only after an import (kind `price-refresh` in `product_image_import_run`, whose `finished_at` is the later of the import and group refill times; a catalogue import deletes the row, so the next refresh runs even without newer prices). Before an environment's first price import the window alone decides, because product pages then come from cijene.dev.
- **Per-chain window.** `product_chain_listing` keeps each chain's last price per EAN, so chain and store counts cover the whole window and do not jump with which chains published today.
- **Failed-date backoff.** A date whose import failed is not downloaded again for 6 hours (`RETRY_FAILED_AFTER`); a newer date is tried at once.

### IndexNow

[IndexNow](https://www.indexnow.org/) tells Bing, Yandex and the other participating engines about changed URLs. Google does not take part.

1. After a catalogue import or a change to offer flags, `CatalogStore` compares the preferred URLs before and after. Losing one offer does not drop a page while another linked barcode still qualifies. Search and catalogue refreshes both require a group marker matching the latest archive. The price refresh reads the group version and prices in one read-only snapshot, then writes only the offer flags in a separate transaction so photo edits can proceed. If the groups lag the newest archive it defers the update, then retries even if the worker repairs that same archive.
2. Once the run is recorded, `CatalogImportService.announce` sends both to `IndexNowClient`. Dropped products are included: their pages are now `noindex` or answer 404, which the engines should read soon.
3. When IndexNow is enabled, the price job also checks barcode link history since the last recorded link change. It sends the member, previous main page and new main page even if no price changed. The first run includes existing links. The marker records the scan, so a failed submission relies on sitemap discovery.
4. The client deduplicates keys, encodes each as a URL segment using the same punctuation rules as the sitemap and POSTs to `https://api.indexnow.org/indexnow` in batches of up to 10,000 URLs (`https://<INDEXNOW_HOST>/products/<ean>`), with the key and its file location.
5. A 429 or 5xx is retried once after `Retry-After` (or 1 minute); a 403 or 422 (bad key) stops the run. The whole run stops after 15 minutes. It never throws: a missed ping only means the engines find the change at their next sitemap read.

The engines verify the key by fetching `https://<host>/<key>.txt`. A rewrite in `next.config.ts` sends any `/<8 to 128 letters, digits or dashes>.txt` to `app/indexnow-key/[key]/route.ts`, which answers the key as plain text when it matches `INDEXNOW_KEY` and 404 otherwise.

---

## 13. What is automatic vs manual

| Task                                                       | Automatic?                  | Who and where                                             |
| ---------------------------------------------------------- | --------------------------- | --------------------------------------------------------- |
| Catalogue import, categories, listing window               | Auto                        | backend job, daily                                        |
| Sitemaps and hubs following the catalogue                  | Auto                        | per request, cached up to 1 hour                          |
| IndexNow pings for new and dropped products                | Auto                        | backend, after each import, when both env vars are set    |
| Search Console Domain property and sitemap submission      | Manual                      | owner, once: submit `https://pingai.eu/sitemap-index.xml` |
| Bing Webmaster Tools (import from Search Console)          | Manual                      | owner, once                                               |
| Checking status codes and head tags after a release        | Auto plus full manual check | `scripts/seo-check.sh https://pingai.eu`                  |
| Reviewing coverage and queries 60 to 90 days after release | Manual                      | owner, Search Console and Bing                            |

---

## 14. Checking it: `seo-check.sh`

The deploy job checks the branch origin before building and runs `frontend/scripts/seo-check.sh <base-url> deploy` after the cache purge. This checks the sitemap index, the first nonempty product file and a real product with a euro price and structured offer, the dev category directory, chain page, missing products and routes, exact canonicals and robots headers. A failure reports a problem on the deployed version. It does not roll back the release. On an empty installation this check stays red until the first catalogue and price import. Rerun it after the import.

After the first import run the full check without `deploy`. It reads all 22 child files, rejects failed transfers, checks origins, duplicates, size and entry limits, and samples a product from each nonempty shard for a heading, Product markup and lowest price. It checks every linked aisle against the full category list, a translated aisle for exclusion and an impossible page for a 404.

The full check also covers the production category directory. Run it from a location that can access categories, because the production challenge can block unverified requests from a hosted runner. The script uses a Googlebot user agent. Next.js 16.5.3 permits streaming to Googlebot by default. The [override](https://nextjs.org/docs/app/api-reference/config/next-config-js/htmlLimitedBots) extends the installed list for Googlebot, OAI-SearchBot and Claude-SearchBot. [Google requires the canonical in the head](https://developers.google.com/search/docs/crawling-indexing/consolidate-duplicate-urls). Browser streaming remains enabled. A simulated user agent cannot prove access for a real crawler.

Run it against a production build with the backend and the upstream token available:

```bash
cd frontend
pnpm build
pnpm start -p 3311
# in a second shell
scripts/seo-check.sh http://localhost:3311
```

For a local build with a different configured origin, pass the expected origin as the third argument, for example `bash frontend/scripts/seo-check.sh http://localhost:3311 full https://dev.pingai.eu`. Every file must meet the 50 MB limit, including empty product shards. At least one shard must contain an offer. Preview responses must carry the exclusion header. Production must allow indexing of the sampled public pages. Against production run `scripts/seo-check.sh https://pingai.eu`. It exits non-zero when a check fails.

---

## 15. Config and env vars

| Variable              | Where                             | What                                                                                                     |
| --------------------- | --------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `INDEXNOW_KEY`        | backend and frontend (same value) | the IndexNow key; the backend sends it, the frontend serves it as `/<key>.txt`; blank turns IndexNow off |
| `INDEXNOW_HOST`       | backend                           | the bare site name, for example `pingai.eu`; blank turns IndexNow off                                    |
| `NEXT_PUBLIC_APP_URL` | frontend build arg                | the origin; only `https://pingai.eu` is indexable                                                        |

Both IndexNow variables are passed through the Compose files and listed in `.env.example`, `backend/.env.example` and `frontend/.env.local.example`. Local and test runs leave them blank, so they never ping a search engine.

---

## 16. Gotchas and lessons learned

| Gotcha                                        | What happens / fix                                                                                                                                                          |
| --------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **A `loading.tsx` above a page that can 404** | The spinner streams a 200 first and `notFound()` can only add `noindex`. Keep loading files per segment; `loading-boundaries.test.ts` fails when one lands above a 404 page |
| **Caching an outage**                         | A cached failure would hide a real product for an hour. The cached function throws and the wrapper outside it turns the error into a result                                 |
| **Treating an outage as a 404**               | Real products would answer 404 during an upstream blip. `missing` and `unavailable` stay apart, and an outage answers 500                                                   |
| **An empty sitemap**                          | A sitemap that answers 200 with no URLs tells crawlers the pages are gone. Every sitemap fetch throws on failure instead                                                    |
| **`lastmod` that is not true**                | Google stops trusting a site's `lastmod` when it is wrong. Only update posts carry one                                                                                      |
| **Metadata in the body for browsers**         | Next streams `<title>` and the canonical into the body for normal browsers and keeps them in `<head>` only for known bots, so check head tags with a bot user agent         |
| **A translated page in a hreflang set**       | Google ignores a hreflang set whose other members are `noindex`, so product and hub pages carry none                                                                        |
| **Disallowing a page to hide it**             | A disallowed URL is never fetched, so its `noindex` is never read and the bare URL can still be indexed from links. Shopping lists stay crawlable with a `noindex` header   |
| **One archive is not the catalogue**          | A day's archive misses whole chains. Listing needs the 14-date window, or products flap in and out of the sitemap                                                           |
| **Hub counts lag the listing**                | Category counts refresh every 10 minutes and listings hourly, so `pageGuard` allows slack and the backend's own total decides the last page                                 |

Tests cover the loading boundaries, robots, the sitemap index and each sitemap, the cached lookups and their outage branches, metadata per route type and the JSON-LD shape. Whether Google actually indexes and shows a page is only visible in Search Console.

---

## 17. Future improvements and TODOs

- [ ] #530: brand hubs, once brands are normalized (15,116 raw spellings today, with importers listed as brands).
- [ ] #530: mobile LCP work, once Search Console has field data to say which pages need it.
- [ ] #530: review Search Console and Bing coverage, queries and the rich result report 60 to 90 days after the release, then decide which of the other 23 categories to index.
- [ ] Owner: Search Console Domain property and Bing Webmaster Tools import, then submit `sitemap-index.xml` in both.
- [ ] #531: a price index and statistics page (parked).
- [ ] `/statistics` back in the sitemap once its server HTML has content.
