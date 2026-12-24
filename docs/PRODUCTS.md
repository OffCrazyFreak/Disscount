# PingAI: Products

A reference for how product data reaches the app: where it comes from, how the product list and the product page are built, how prices, price history, the watchlist and shopping lists use it, and what works offline. Written for someone new to the code, so the concepts are explained as they come up. Keep it up to date as the feature changes.

> **Mental model in one sentence:** every product, price and store comes from the upstream cijene API, which is not ours, except today's prices, which our own import of its daily archives serves through the backend's `/v1` since 2026-12-07 (#774 step 2); the Next.js server proxies and caches it, the product page is rendered on the server with its prices already in the React Query cache, and everything we add (photos, the watchlist, shopping list rows, the product sitemap) is keyed by the product's EAN and stored by the Spring backend.

---

## 1. Quick reference

| Thing                | Value                                                                                                                                                                                                        |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Routes               | `/products` (search and list), `/products/<ean>` (product page), both public                                                                                                                                 |
| Product modals       | `?modal=add-to-list&ean=`, `?modal=watchlist&ean=`, `?modal=product-actions&ean=` (built by `frontend/src/features/products/hooks/use-product-modals.ts`)                                                    |
| Data source          | The cijene API (https://github.com/senko/cijene-api): its daily archives, imported by our price worker and served by our backend, and a few direct calls from our Next.js server ([§3](#3-the-proxy-routes)) |
| Our proxy            | `frontend/src/app/api/cijene/**`, one route handler per upstream resource                                                                                                                                    |
| Product id           | The EAN as cijene gives it (leading zeros stripped), or a `<chain>:<code>` id for products sold without a barcode                                                                                            |
| Backend additions    | Product photos (see [PRODUCT-IMAGES.md](PRODUCT-IMAGES.md)), watchlist items, shopping list items, the catalogue EAN list                                                                                    |
| Price data freshness | Upstream publishes once a day; we treat an hour old as current                                                                                                                                               |
| Env vars             | `CIJENE_API_URL`, `CIJENE_API_TOKEN` (frontend, server only); `NEXT_PUBLIC_API_URL` for the backend                                                                                                          |
| Offline              | Products, prices and history you have seen stay readable; watchlist add and remove queue and replay                                                                                                          |
| Tests                | `pnpm test` (frontend), `mvn -B verify` (backend)                                                                                                                                                            |

**Daily workflow:** nothing to configure. The upstream token is set once per environment in Dokploy, and the daily catalogue import that feeds the sitemap runs by itself.

---

## 2. Where product data comes from

PingAI does not own a product database. Croatian law requires chains to publish their daily price lists, and the cijene API (an open project hosted at `api.cijene.dev`) collects them into one searchable API. Everything a user sees about a product (name, brand, quantity, unit, category, every chain's price) comes from there; since 2026-12-07 prices come from our own import of its daily archives ([§3](#3-the-proxy-routes), Our own prices), and so do search, price history, categories, the store directory, the chain list and the statistics. Counts are therefore of stores with prices: KTC showed 35 stores on 2026-12-24, where cijene.dev listed 54. The API itself is asked only for dated and fuzzy searches and before an environment's first import. We cannot change that API; a missing field or endpoint means an issue on `senko/cijene-api`, linking back to https://pingai.eu and this repository.

```mermaid
flowchart LR
    U[cijene API<br/>api.cijene.dev] -->|fallbacks| N[Next.js server<br/>/api/cijene/* and server components]
    U -->|daily archives| W[price worker] -->|prices schema| B[Spring backend<br/>prices, search, catalogue]
    B -->|/v1 prices, search, categories, stores| N
    N -->|JSON, validated with zod| C[Browser<br/>React Query cache]
    B -->|/api/products/catalog/eans| S[Product sitemaps]
    B -->|photos, watchlist, list items| C
```

What each side adds:

| Layer          | What it adds on top of upstream                                                                                                                                                                                                                                                                                                                                                               |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Next.js server | A proxy that keeps the token on the server, validates every response with zod, maps errors, merges exact and fuzzy search, reduces store prices per city with an in-memory cache, and renders the product page with its data                                                                                                                                                                  |
| Spring backend | Serves prices, price history, search and categories (`/v1/*`) from the price worker's import and never calls upstream's price endpoints. It reads the upstream daily archive once a day for the photo catalogue (name, brand, and how many priced store listings carry each EAN), stores photos, watchlist items and shopping list items keyed by EAN, and serves the EAN list to the sitemap |
| Browser        | Keeps the backend's search order and filters the loaded results, and keeps what it has seen in IndexedDB                                                                                                                                                                                                                                                                                      |

The product shape (`productResponseSchema` in `frontend/src/lib/cijene-api/schemas.ts`) is `{ ean, brand, name, quantity, unit, chains[] }`. Each chain entry carries `chain` (the chain id) and that chain's own `code` (its product code), `name`, `brand`, `category`, `unit`, `quantity`, `min_price`, `max_price`, `avg_price` and `price_date`. A store price (`storePriceSchema`) adds `regular_price`, `special_price`, `unit_price`, `best_price_30` (the lowest price in the last 30 days, which Croatian law requires on a sale), `anchor_price` and the store itself. `quantity` stays text everywhere, because upstream and our backend both treat it as free text.

Upstream sends every price as decimal text, so the schemas come in two layers. The upstream layer (`upstreamProductResponseSchema`, `upstreamProductSearchResponseSchema`, `upstreamStorePricesResponseSchema`) keeps prices as text and is what the `/api/cijene/*` routes validate, the fuzzy search merge reads and the service worker caches; it drops a chain entry whose price text is not a plain, finite decimal or whose average is not above zero, while an entry with the wrong shape still fails the product. Parsing its own output again gives the same result, which the merge and the route rely on. The numeric layer (`productResponseSchema`, `productSearchResponseSchema`, `storePricesResponseSchema`) runs on top and turns every price into a number once; React Query, the server product page and the location price route use it, so no caller parses a price. Upstream sometimes publishes 0.00, which is no price, so the numeric layer treats any price not above zero as missing: a chain's zero lowest or highest price becomes its average, and a store price that is empty, zero or not a plain decimal by the same check as chain prices (so `1,29` is never read as 1) becomes `null`, so readers fall back to the regular price instead of showing NaN or 0,00 €. The numeric layer cannot parse its own output, so anything that hands a product on to a route sends the raw upstream data: the barcode branch of search uses `getServerProductData` in `server/get-product.ts`, which returns the cached upstream layer, not the parsed `getServerProduct`.

---

## 3. The proxy routes

The browser reads prices from the price API's own address where `NEXT_PUBLIC_PRICE_API_URL` names one ([INFRASTRUCTURE.md](INFRASTRUCTURE.md#price-api-address)). `readPrices` (`lib/cijene-api/price-api/read-prices.ts`) asks there first and turns the answer into the form our own routes send, so screens, saved data and query keys are the same either way. When that address cannot be reached, answers an error (503 before an environment's first import) or answers in a shape this version of the app does not know, the same question goes to the route in the table below. A 404 and a 429 are kept, so a busy moment never doubles the load. An address that cannot be reached while our route answers is left alone for a minute, and an unknown shape is reported to Sentry once per page load. A copy the service worker saved is used at once, as before, so during an outage of the address alone a product seen in the last week can show its saved price. With the variable empty every read takes the route. Dated and fuzzy searches always do, because only cijene.dev answers them. Server-rendered pages read the backend over the internal network and use neither.

The routes stay for installed apps on an older version and as that fallback; they go at least 30 days after the release that moves production over (#957, prices load slowly).

The browser never calls cijene directly. The routes under `/api/cijene/` are same-origin, and they call our backend or, for the row marked v1 and before our first import, upstream. Each route parses its own parameters with zod, then hands the call to `withCijeneRoute` (`lib/cijene-api/utils/with-cijene-route.ts`), which validates the payload and maps failures.

| Route                                | Upstream call                                  | Notes                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| ------------------------------------ | ---------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/cijene/products?q=`        | v1 `/products/{ean}`, `/products?q=`           | Barcode lookup, else exact search topped up with fuzzy when under 10 rows (see [§4](#4-product-search-and-the-product-list))                                                                                                                                                                                                                                                                                                                        |
| `GET /api/cijene/products/{ean}`     | backend `/v1/products/{key}`                   | Optional `chains`                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `GET /api/cijene/search-version`     | backend `/v1/search/version`                   | When the search table was last rebuilt; saved search pages older than it count as stale ([§11](#11-caching-and-offline))                                                                                                                                                                                                                                                                                                                            |
| `GET /api/cijene/search-facets`      | backend `/v1/search/facets`                    | A search's aisles, types and brands with counts over every match, named in the page's language                                                                                                                                                                                                                                                                                                                                                      |
| `GET /api/cijene/prices?eans=`       | backend `/v1/offers`                           | Every store's price for up to 10 EANs, or 100 in one city, optionally by chain; `address`, `lat` and `lon` answer 400, as a position goes in a request body, never in an address                                                                                                                                                                                                                                                                    |
| `GET /api/cijene/location-prices`    | backend `/v1/offers`, per city or country wide | Our own shape: min and max per EAN across cities, plus `partial`                                                                                                                                                                                                                                                                                                                                                                                    |
| `POST /api/cijene/basket-plans`      | backend `POST /v1/basket-plans`                | Where a whole list (up to 100 keys with amounts) costs least among stores within `radiusKm` of `lat` and `lon`: stores ranked and an optional two-store split as [BACKEND.md](BACKEND.md) describes under `price` (#277). The position travels in the body, is rounded to three decimals (about 100 m) and is never logged or stored (#870). The shopping list's stores tab calls it ([SHOPPING-LISTS.md §10](SHOPPING-LISTS.md#10-the-stores-tab)) |
| `GET /api/cijene/chains`             | backend `/v1/chains`                           |                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `GET /api/cijene/stores/{chainCode}` | backend `/v1/stores`                           | One chain's stores, for the statistics page when a chain is opened. The all-stores route was removed on 2026-12-07; the location facet and the settings place picker read the store directory (`useAllLocations`), so the 6,558 stores are kept once on the device                                                                                                                                                                                  |
| `GET /api/cijene/chain-stats`        | backend `/v1/chains`                           |                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `GET /api/cijene/health`             | backend `/v1/chains`                           | Healthy while prices can be read, for the statistics page's status line                                                                                                                                                                                                                                                                                                                                                                             |
| `GET /api/cijene/store-directory`    | (our own data)                                 | The only route that sends a public `Cache-Control`; see [MAP.md](MAP.md)                                                                                                                                                                                                                                                                                                                                                                            |

**Our own prices.** Today's store prices and each chain's lowest, highest and average price come from the backend's `/v1/offers` and `/v1/products/{key}` (`backend/src/main/java/pingai/price/`), which read the worker's import of the cijene.dev archives ([PRICE-WORKER.md](PRICE-WORKER.md)). `lib/cijene-api/server/backend/own-prices.ts` calls them over the internal network and `price-api/price-shapes.ts` turns the answers into the upstream shapes above, so the routes, React Query, the service worker and every screen see what they saw before. A named product no store offers now answers with an empty `chains` list, where upstream answers 404. They match upstream's answers otherwise: each chain's newest imported day, unavailable prices left out, a zero special price read as none, per store the lower of the regular and the special price. Each chain's lowest, highest and average price is read from the worker's newest `prices.chain_price_history` row for each of the chain's codes for the product, which holds those three figures, instead of adding up every store per request, which took seconds a page under a scraper burst (Sentry DISSCOUNT-BACKEND-M, 2026-12-22); a chain product is shown only while it still has a current price, because a chain missing from the archive keeps its last history row. Three things differ. A store's coordinates and postcode come from our own store list, which the backend joins to every price; its phone is on the map's store list only ([MAP.md](MAP.md)). A product's name and brand are built from the chains' own names as upstream does for products outside its CC BY-NC-SA enrichment file, which we do not load (owner, 2026-12-07: "Chain names only"), so the 6.2% of products in that file show our own cleaned name instead; every product's pack size and unit (`quantity`, `unit` in kg, l, kom or m) come from the worker's parser (#871, [PRICE-WORKER.md](PRICE-WORKER.md)). `unit_price`, `best_price_30` and `anchor_price` are null, as no screen shows them. Until an environment's worker has imported a day, the backend answers 503 and these reads go to cijene.dev as before, so a release ahead of the import changes nothing. The chain list, one chain's stores and the chain stats follow the same rule (`server/backend/own-chains.ts`). Search, price history (section 8) and categories come from the backend too.

**Error mapping.** Every error a route sends is the same `application/problem+json` the backend proxy answers with: `proxyProblem` (`lib/backend-proxy/contract/proxy-problem.ts`), titled from the `errors.proxy` keys in the request's `Accept-Language`. Bad parameters are a 400, code `bad_request`. Past 300 calls a minute from one visitor address (`withCijeneRoute`, [AUTH.md 8.3](AUTH.md#83-rate-limits-and-the-visitors-address)) a route answers 429 `too_many_requests` with `Retry-After` before calling upstream, because every visitor spends the same upstream token. The stores route also refuses a chain code that is not lowercase letters, digits, `-` and `_`, so `..` cannot reach another upstream path. An upstream 4xx the caller could fix keeps its meaning: 404 is `not_found`, 429 is `too_many_requests` (still retried), and any other is a 400 `bad_request`. Upstream 401 and 403 become 502, because our own token authenticates the call, so they mean the proxy is misconfigured, and passing them on would tell the user they are logged out. An upstream 408 becomes 502 too: upstream gave up waiting on us, and a 5xx stays retryable. A payload that fails the zod schema is a 502 too, and its zod tree is logged on the server rather than sent. Every 502, including a failed store directory load, has code `upstream_unavailable`. The browser calls these routes through `lib/cijene-api/route-client.ts`, which sends `<html lang>` as `Accept-Language` (`lib/api/page-language-headers.ts`, shared with the backend API client), so the titles follow the app's language rather than the browser's. Every other route answers `Cache-Control: no-cache` on success (`createApiResponse` in `utils/response-utils.ts`) and `private, no-store` on an error, so freshness is decided by React Query and the service worker, not the HTTP cache.

**One axios client** for upstream lives in `lib/cijene-api/client.ts` (v1, bearer token, 30 s timeout). It logs every call in development and always throws a `CijeneApiError` carrying the upstream status (`errors.ts`). The module warns at startup when the token is missing.

---

## 4. Product search and the product list

The matching, ranking and diacritic folding are covered in [SEARCH.md](SEARCH.md); this section only covers what is specific to products.

- **Typed barcodes.** Upstream's search matches names and brands only, so a typed barcode would find nothing. When `q` passes `isWellFormedProductId` and the request sets no `fuzzy`, `date`, `chains`, `category` or `brand`, `lib/cijene-api/server/search-products.ts` first asks `getServerProduct`, the lookup behind the page a scan opens, and answers with that one product, also when no store offers it now. A miss or an outage falls through to the text search below.
- **Server side.** `/products?q=` asks our backend's `/v1/search` for 100 matches a page in the order the "Poredaj" select keeps in the URL, the next page loading as the list end comes near ([SEARCH.md §9](SEARCH.md#9-product-search-on-the-backend)). Before this environment's first import (the backend answers 503), and for a dated or fuzzy search, it asks upstream with `fuzzy=false` first; when that returns fewer than 10 rows and the query has at least three characters, it asks again with `fuzzy=true` and appends the new EANs (`product-search-fallback.ts`).
- **Client side.** `use-infinite-products.ts` keeps the backend's order and reveals it in batches of 50 as the user scrolls (`useRevealedItems` in `hooks/scroll/`, shared with the admin inbox and users list).
- **Facets.** Trgovine (chains), Lokacije (cities), Kategorije and Marka are multi-selects. Chains and cities are counted over the loaded results (`utils/facets/`). Kategorije and Marka come from `/api/cijene/search-facets` and count every match; the backend also applies them, so a pick searches all matches. Kategorije lists our aisles, most matches first, with their product types folded under them (`category-facet-options.tsx`; owner, 2026-12-23: "Folded aisles"): the first aisle and any with a picked type are open, and typing looks through every type. Picking a type under a picked aisle narrows to the type, and picking the aisle replaces its types (`category-pick.ts`). In the URL an aisle is `category=dairy-eggs` and a type `category=dairy-eggs/milk`, because an aisle and a type can share an id (`ready-meals`); an old link with a chain's own category opens without that filter. The names in the page's language are added by the browser, which loads the type names only for a search, or by the route. On an unfiltered view the chain and location filters are seeded once from the user's pinned stores and places (`use-seed-preferred-filters.ts`); a URL that already carries a filter is left alone. Filters live in the URL (`use-filter-params.ts`), so a filtered search can be shared.
- **City prices.** With a Lokacije filter, the list shows each product's price range in those cities only. `use-filtered-product-prices.ts` calls the backend's `/v1/price-ranges`, or `/api/cijene/location-prices` without a price address, which is described in [§7](#7-chain-and-store-prices).
- **Product cards** (`components/product-item/`, built on the shared `components/custom/product/product-card.tsx`) show the price range, the photo thumbnail at every width (batched into one request per page of results, with a fixed box and a neutral placeholder when there is no photo, see [PRODUCT-IMAGES.md](PRODUCT-IMAGES.md#7-how-photos-reach-the-page)), and quick actions. Before opening a product modal, `useProductModals` seeds the product into the by-EAN cache entry, so the modal opens with data instead of refetching.
- **Rendering.** `/products` is a server page that only reads `q` and renders `ProductsClient` inside `Suspense`; the results themselves are fetched in the browser, and only its intro and links are server rendered. The product page, the category hubs and the chain hubs are server rendered with data ([SEO.md](SEO.md#6-category-hubs)).

---

## 5. The product page

`/products/<ean>` (`app/[locale]/products/[id]/page.tsx`) is server rendered since PR #418 (server render the product page body with its prices).

```mermaid
flowchart TD
    R[Request /products/ean] --> L["No loading.tsx above the page,<br/>so nothing streams before the lookup"]
    R --> M[generateMetadata]
    R --> P[Page component]
    M --> GP["getServerProduct(ean)<br/>React cache(), shared with the page"]
    P --> GP
    P --> GPR["getServerProductPrices(ean)<br/>5 s timeout"]
    P --> PH["getVerifiedMainPhotoUrl(ean)<br/>backend, 3 s timeout"]
    GP -->|found| H[JSON-LD + HydrationBoundary + ProductDetailClient]
    GP -->|missing| NF[notFound: noindex not-found page]
    GP -->|found, no chains| NO[ProductNotOffered: notice and price history, noindex]
    GP -->|unavailable| ER[throws: error.tsx with a 500]
    GPR -->|null on failure| H
```

Step by step:

1. **Decode the id.** Next hands the page its `[id]` still percent encoded but `generateMetadata` a decoded one, so both call `decodeProductId` (`utils/links/product-id.ts`) and share one cached lookup. The client keeps the raw segment, since that is the key it always queried with.
2. **Fetch once.** `getServerProduct` (`lib/cijene-api/server/get-product.ts`) is wrapped in React `cache()`, so metadata and the page make one call to our price backend per request. It returns one of three states: `found`, `missing` (a 404) or `unavailable` (any other failure). Keeping an outage apart from a 404 means a short backend blip never turns a real product into a not-found page.
3. **Then the rest together.** Once the product is found, the page loads its store prices, its verified photos, the main photo and its aisle and type in parallel, then the similar products of that type, and sends no HTML until they are back. `getServerProductPrices` asks `/prices?eans=` with a 5 second timeout and returns `null` on any failure, because the browser can fetch the prices itself.
4. **Seed the cache.** `productCacheState` (`app/[locale]/products/[id]/utils/product-cache-state.ts`) puts the product under `CIJENE_QUERY_KEYS.productByEan(rawId)`, the prices under `productStorePrices({ eans: rawId })` and the verified photos under `PRODUCT_IMAGE_KEYS.product(ean)`, then dehydrates. `HydrationBoundary` hands them to the client, so the first render already has the product name, the chain list, the prices and the photo, with no second fetch.
5. **Client.** `ProductDetailClient` renders the header (`ProductInfoDisplay`: back button, name, category, action buttons, photo gallery) and two tabs in `SectionTabs`: "Cijene po trgovinama" (chains) and "Povijest cijena" (price history). A product no store offers now has no chains, so `ProductNotOffered` replaces the tabs with a notice and the price history, which then opens on the whole history of every chain that sold it. A key linked to another product (a barcode a chain replaced, or an older one some chains still sell, [PRICE-WORKER.md](PRICE-WORKER.md), Product links) carries `canonical_ean`, and its page shows the merged prices and history of both keys with nothing pointing it out. A blue note said so until 2026-12-23, when the owner dropped it ("isnt it overcomplicating?"): the page is already complete, and some shops may still sell the old barcode. While React Query restores the persisted cache it reports idle, and the server render is always restoring, so the client shows the spinner only when there is no product in the cache yet.

**Action buttons** (`product-action-buttons.tsx`): add to (or edit on) a shopping list, the watchlist toggle, share (`use-product-share.ts`), and "search images", which opens a Google image search for the name, brand and quantity (`productImageSearchUrl`). The photo gallery is described in [PRODUCT-IMAGES.md](PRODUCT-IMAGES.md).

---

## 6. SEO: metadata, JSON-LD and sitemaps

Issue #230 (product page SEO) asked for real titles, server rendered data, sitemap entries and Product JSON-LD. PR #392 added the metadata and sitemaps and PR #418 the server render; #230 stays open for what is left (see [§19](#19-future-improvements-and-todos)).

**Metadata** (`app/[locale]/products/[id]/utils/product-metadata.ts`):

| Case                                     | Title                                          | Robots                                   | Other                                                                                                                                                                                                                                       |
| ---------------------------------------- | ---------------------------------------------- | ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Product found                            | `productDetail.meta.productTitle`, absolute    | Croatian indexed, others noindex         | Description with the lowest price and the chain count; canonical; Open Graph and Twitter with a 1200x630 card of the confirmed main photo ([PRODUCT-IMAGES.md](PRODUCT-IMAGES.md#7-how-photos-reach-the-page)), or the layout's brand image |
| Upstream unavailable                     | Generic `productDetail.meta.title`             | None                                     | The page throws, so `error.tsx` renders with a 500. Google treats a 5xx as temporary and retries, where a 200 shell or a noindex could drop a real product from the index                                                                   |
| A replaced barcode, linked to a main key | as for an offered or not offered product       | as for an offered or not offered product | `canonical`, the JSON-LD `url` and the share image use the main key, whose page shows the same prices and history                                                                                                                           |
| No store offers it now                   | `productDetail.meta.notOfferedTitle`, absolute | `noindex` in every language              | The page opens without JSON-LD, for people with a saved or shared link. It leaves the sitemap and category pages too, and returns once a store offers the product again                                                                     |
| Product missing                          | `productDetail.notFound.title`                 | `noindex, nofollow`                      | The page calls `notFound()`                                                                                                                                                                                                                 |

- The title is `absolute`, because the layout template would otherwise prefix "PingAI - " to a product name.
- Only the Croatian page is indexed. The translations repeat the Croatian product data around translated boilerplate, which Google treats as thin duplicates. For the same reason there is no hreflang set: Google ignores a set whose other members are noindex. `productRobots` keeps `follow` only on an indexable origin.
- The canonical uses the EAN as upstream returns it (leading zeros stripped), so every spelling of a barcode lands on one URL.
- `openGraph` and `twitter` replace the layout's whole objects in Next, so the page passes the parent's resolved images through when there is no product photo.

**JSON-LD** (`features/products/detail/utils/product-json-ld.ts`, rendered by `product-json-ld.tsx` through the shared `JsonLdScript`, which escapes `<`): a schema.org `Product` with `name`, `url`, `image` (the confirmed main photo, left out when there is none), `brand`, `gtin` only for a public GTIN (valid GS1 check digit, not an in-store code with prefix 2, mirroring the backend's `Barcodes.isPublicGtin`), `dateModified` (the newest `price_date` of any chain, which Bing reads as freshness and Google ignores), and an `AggregateOffer` with `lowPrice`, `highPrice`, `priceCurrency: "EUR"`, `offerCount` (the number of chains with a price) and `offers`: one `Offer` per chain with its lowest price (the "Najniža" figure its row shows), `priceCurrency` and the chain as the `seller` `Organization`, with no availability or validity date because the page states neither. `AggregateOffer`, not `Offer`, because we compare prices and sell nothing, and Google reserves merchant listings for shops. The numbers are the page's own visible chain prices, as Google requires. A chain upstream prices at 0.00 never reaches it, because the price schema drops it ([§2](#2-where-product-data-comes-from)), so it gets no `Offer` and stays out of `lowPrice`, as Google rejects a zero offer price.

**Sitemaps.**

- `app/products/sitemap.ts` uses `generateSitemaps` to write 20 files, `/products/sitemap/0.xml` to `19.xml` (`utils/product-sitemap.ts`). The sitemap protocol allows 50,000 URLs per file, so 20 files have room for about 950,000 products; dev listed 542,367 on 2026-12-12.
- Each EAN goes to the file chosen by a stable hash of the EAN, so it stays in the same file from one daily import to the next.
- The EANs come from the backend (`GET /api/products/catalog/eans`: every EAN some chain priced in any of the last 14 daily archives and some store offers now, so each listed page has prices, see [SEO.md §12](SEO.md#12-indexnow-and-the-catalogue-import)), fetched with `next: { revalidate: 3600 }` and a 15 second timeout. A failed fetch throws, so the sitemap answers 500, which crawlers retry, instead of an empty list.
- The product sitemaps call `connection()`, so they render per request: the backend is not reachable while the Docker image builds.
- Croatian URLs only, and no `lastmod`, because the catalogue has no honest per-product date and Google ignores one it cannot trust.
- Next writes no sitemap index for `generateSitemaps`, so the hand-written `/sitemap-index.xml` lists `sitemap.xml`, the category sitemap and every product file, and `app/robots.ts` names only the index. The main `app/sitemap.ts` lists `/products` itself. The whole sitemap setup is in [SEO.md §9](SEO.md#9-sitemaps).

---

## 7. Chain and store prices

The chains tab (`product-chains-section.tsx`) lists every chain carrying the product. Each chain row needs only the product, so it renders before the store prices arrive; expanding a chain shows its stores (`store-item/`).

- **Data.** `useProductDetail` (`features/products/detail/hooks/use-product-detail.ts`) reads the product and `useGetPrices({ eans })`, groups the store prices by chain, and sorts the chains.
- **Sort modes** (`utils/product-chain-sort.ts`): `stores` (default: pinned chains first, then the lowest average price), `price` (the chain with the single cheapest store first, ignoring preferences), and `distance` (the chain whose nearest store is closest, from the device location or a chosen town via `use-distance-sort.ts`, chains without a located store last).
- **Store rows** show the city, the address with a link to the map, and one price: the special price when there is one, otherwise the regular price (`store-price-cell.tsx`). The chain header says which day its data is from, compared with the Zagreb date the server rendered the page on (`today`, read once in `page.tsx` and passed down to `store-item.tsx`), so the server HTML and hydration never disagree around midnight. The shopping list's store cards compare with the device clock through `isPriceDateToday` in `utils/price/product-price-utils.ts`. `unit_price`, `best_price_30` and `anchor_price` are converted to numbers but not shown yet. The "refreshed" label shows when the prices were last fetched (`LastSyncedLabel`). Offline with no saved prices the prices query is paused, which React Query reports as neither loading nor failed, so `useProductDetail` exposes `pricesOffline` and an expanded chain says the prices are not saved for offline use instead of showing an empty table (`store-prices-details.tsx`).
- **City price ranges** for the product list come from the backend's `POST /v1/price-ranges`, which returns just the lowest and highest price per product ([BACKEND.md](BACKEND.md)). Without a price address they come from our own `/api/cijene/location-prices` route (`lib/cijene-api/location-prices/`), as follows. The price backend takes one city per request, so the route decides how to spend requests: it asks per city for up to three uncached cities (`MAX_CITY_REQUESTS`), and above that makes one country wide request and reduces it by city, remembering the cities nobody asked for yet too. Results sit in an in-memory cache per server process (one hour, 5,000 entries and 250,000 product prices in all, oldest dropped first, because one city's answer can be 300 times another's) that stores promises, so concurrent searches for the same city share one backend request, and a failed request is evicted at once. If some cities fail the response is `partial: true`; if all fail the backend status is kept.

---

## 8. Price history

The price history tab draws one line per chain over time with Recharts (`price-history/price-history-chart.tsx`, shell in `components/custom/price/price-history-chart-shell.tsx`). Both chart components load from a lazy chunk, so recharts is not in the first load of the product or shopping list page; the panel starts the download when it mounts, and an empty `aspect-video` box, the chart's own size, holds the space until it arrives. Chart rows carry the raw `YYYY-MM-DD` date, and the shell is the one place that formats it: `formatDayMonth` for the axis, `formatDate` for the tooltip.

**How it is fetched.** One request per period: `usePriceHistory` (`lib/cijene-api/hooks.ts`) asks the backend's `/v1/price-history`, directly or through `GET /api/cijene/price-history?eans=&from=` ([§3](#3-the-proxy-routes)) (plan #774 step 4, [PRICE-WORKER.md](PRICE-WORKER.md) section 2, Chain price history). The answer holds each chain's price on the first day plus the days it changed, and per chain the days it published no file or a partial one. `historyDays` (`lib/cijene-api/history-days.ts`) turns it into one row per day, each chain's average held until it changes, with no entry on a missing or partial day, before the chain's first price and after it stopped selling, so the line breaks there. The first day is the period's first Zagreb day (`periodStart`), never before `PRICE_ARCHIVE_START`, 2025-05-15, and computed when the query runs, so a refetch after midnight moves the range. There is no fallback to cijene.dev, which has no range call: before an environment's first import the backend answers 503 and the chart shows "no data".

**`priceHistoryQuery`** (`lib/cijene-api/price-history-queries.ts`) builds the query options in one place, so the product page and the shopping list chart (`use-shopping-list-price-history.ts`) share an entry for the same products and period (a one-item list and its product page). The key is `["cijene", "price-history", period, sorted EANs]`, `staleTime` 30 minutes (the worker imports at most every half hour), persisted for offline use like the rest of the `cijene` root. The service worker leaves this route out of its `cijene-api` cache, because the all-time URL never changes and a cached answer would end on an old day. A shopping list asks in pages of 100 products, the backend's limit.

**A failed refetch keeps the chart.** `usePriceHistory` reports `isError` only when nothing is cached. A failed background refetch flips a query to error while keeping its data, so counting it would swap a usable chart for "no data" on one dropped request; the shopping list chart follows the same rule. The product page itself does the same: it shows "not found" only when it has no product at all, so a failed refetch keeps the cached product on screen (`product-detail-client.tsx`).

**Drawing.** Lines are steps (`stepAfter`, `price-history-lines.ts`): a price holds until the next change, a missing day breaks the line, a price held for one day between gaps gets a dot, and animation is off for up to 30 lines. The tooltip shows each chain's average with the number of its stores behind it (owner, 2026-12-07: "Chain lines, labelled (Recommended)"; 2026-12-08: "Drop the caption" under the chart).

**Periods** (`constants/price-history.ts`): 1M, 3M, 1Y and ALL, 3M by default (owner, 2026-12-07: "3M (Recommended)"). `toPeriodOption` maps a stored period that no longer exists, such as the old 1W, to the default.

**Preferences.** The chosen period and chains are saved per EAN in `localStorage` (`use-product-preferences.ts`, through `useSyncExternalStore`). The server cannot see `localStorage`, so it renders the defaults (3M; pinned chains if any carry the product, otherwise all), and saving happens in the change handler, never in an effect, each handler saving only its own choice (picking chains never stores a default period as if chosen), so hydration cannot overwrite the saved state. A pick whose save fails (private mode, full storage) is kept in memory for the rest of the visit, so the chart still follows it. At least one chain always stays selected.

---

## 9. Watchlist and price alerts

The watchlist (`/watchlist`) lets a user follow a product and be told when it is cheap. The backend stores only the rule (`watchlist_item`: EAN, `PERCENTAGE` or `ABSOLUTE`, threshold); the price worker compares it with the product's usual price and keeps the running offers. No email or push sends them yet, so the user sees one only in the app.

On the product page, the watchlist button opens `?modal=watchlist&ean=` to set or edit the rules. Everything else (the API, the threshold maths, the bell, the price drop badge, suggestions and offline behaviour) is documented in [WATCHLIST.md](WATCHLIST.md).

---

## 10. Shopping list integration

"Dodaj na popis za kupnju" opens `?modal=add-to-list&ean=` (`add-to-shopping-list-form.tsx`, hooks `use-add-to-list-form.ts`, `use-add-to-list-prices.ts`, `use-add-to-list-submit.ts`). The user picks a list (or creates one, which is a `POST /api/shopping-lists` first), an amount, and optionally marks the item as already bought.

`buildShoppingListItemRequest` (`utils/shopping-list-item-request.ts`) always sends `ean`, `name`, `brand`, `quantity`, `unit`, `amount` and `isChecked`. Only for an item marked bought, and only when a chain is known, it adds `chainCode` (the chosen chain, or the cheapest one, pinned stores preferred), `avgPrice` (the mean of the chains' averages) and `storePrice` (that chain's price). Those prices are a snapshot taken when the item was ticked off; an unbought row sends none.

The backend stores them in `shopping_list_item` (`ean` nullable for plain text items, `brand`, `name`, `quantity`, `unit`, `amount` up to 999, `is_checked`, `chain_code`, `avg_price`, `store_price`). Adding a product that is already on the list merges by EAN (`ShoppingListItemMatcher`), and a catalogue product takes over a plain row with the same name. Plain text items are added with `add-plain-item-modal.tsx`. The list side (the merge rule, ticking, offline writes, grouping by store and the list's price history chart) is covered in [SHOPPING-LISTS.md](SHOPPING-LISTS.md), and sharing a list in [SHARING.md](SHARING.md).

---

## 11. Caching and offline

Three browser layers and one server layer keep product data fast and available. [PWA.md](PWA.md) describes the machinery; this is what it does for products.

| Layer                       | What it holds for products                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Where                                          |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| React Query, in memory      | Product by EAN, search, store prices: `staleTime` 6 hours. Search pages and the list's city prices (`location-prices`; owner, 2026-12-22: "Fold into #919") also go stale when the backend reports a newer search rebuild through `/v1/search/version` (`lib/cijene-api/price-rebuild.ts`). The browser asks every 5 minutes while such a list is open, and again on mount or focus, and stamps each answer with the rebuild it was fetched under. A newer rebuild refetches the open list and its city prices, and a saved search from an older rebuild is fetched again when it opens, also after a reload. So an import shows within minutes instead of up to 6 hours later (owner, 2026-12-22: "Refresh after import"). Chains 1 hour, stores 30 minutes, health 30 seconds. History as in [§8](#8-price-history) | `lib/cijene-api/query-hooks.ts`                |
| React Query, IndexedDB      | Everything under the `cijene` key root, except `prices` keys other than `product`, so the city price ranges are not stored. The watchlist is persisted too. Product photo queries are not                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | `lib/offline/cache/cached-query-keys.ts`       |
| Service worker (production) | `GET` on the price API and on `/api/cijene/*` is stale while revalidate in the `cijene-api` cache (200 entries, 7 days), except price history and the search version. City prices from the price API are a POST, so only React Query holds them. Search page and city price URLs carry the rebuild as `v`, so a new rebuild never gets a cached answer. Other `/api/` calls are network only. Product photos fall under Serwist's `defaultCache` rules                                                                                                                                                                                                                                                                                                                                                                | `app/sw.ts`                                    |
| Next.js server              | The in-memory city price cache (1 hour, keyed by the `v` the browser sends, which it only knows once the backend reported that rebuild, so an entry under it was fetched after the import; a request without `v` is not cached); the sitemap's EAN list (10 minutes, one copy for all sitemap files, read from the backend's own 10 minute copy)                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | `location-prices/`, `product-images/server.ts` |

What that means offline:

- A product, its store prices and its price history (per period) that were seen before load from IndexedDB with no network. A product never seen has nothing to show offline.
- Watchlist add and remove and adding to a shopping list go through the durable list queue (`lib/offline/queue/`, [PWA.md §6](PWA.md#6-offline-writes-queue-and-replay)): they show at once and are sent on reconnect. Adding a product already on the list raises its amount.
- Photo uploads, reports and admin actions are not queued and fail offline.

**Query keys are a contract.** `CIJENE_QUERY_KEYS` (`lib/cijene-api/keys.ts`) are stored as they are in every user's IndexedDB, so renaming one strands every offline copy. `canonicalizeStorePricesParams` sorts and dedupes the CSV parameters, so the same set of products and chains always lands on one entry, whatever order a caller used.

---

## 12. i18n

All copy is in the next-intl catalogs, in all five languages ([I18N.md](I18N.md)): `products.json` (list, facets, cards), `productDetail.json` (page, metadata, chains, price tables, price history), `productPhotos.json` (gallery, viewer, admin editor), `watchlist.json` and `shoppingListDetail.json`. Product data itself (names, brands, categories) is Croatian from upstream and is never translated; the elements that show it carry `lang="hr"` so screen readers pronounce it correctly. Prices go through `formatPrice(value, locale)` and dates through the locale-aware helpers in `utils/`.

---

## 13. Key files

| Path                                                                                                          | Role                                                                                          |
| ------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `frontend/src/lib/cijene-api/keys.ts`                                                                         | Query keys and parameter canonicalization                                                     |
| `frontend/src/lib/cijene-api/route-client.ts`                                                                 | The browser's axios client for `/api/cijene`, sends the page language                         |
| `frontend/src/lib/cijene-api/price-api/`                                                                      | Reads from the price API's own address, the fallback to our routes, and the shapes both share |
| `frontend/src/lib/cijene-api/utils/`                                                                          | `withCijeneRoute`, the fuzzy fallback, response helpers                                       |
| `frontend/src/lib/cijene-api/location-prices/`                                                                | City price reduction and its in-memory cache                                                  |
| `frontend/src/app/products/sitemap.ts`, `frontend/src/utils/product-sitemap.ts`, `frontend/src/app/robots.ts` | Product sitemaps and their listing                                                            |
| `frontend/src/utils/links/product-id.ts`, `product-links.ts`                                                  | Product id shape and decoding; the one place the product URL is built                         |
| `frontend/src/constants/price-history.ts`                                                                     | Periods, the default, the archive start date and each period's first day                      |
| `backend/.../productimage/catalog/`                                                                           | The daily catalogue import behind the sitemap's EAN list                                      |

`backend/...` is `backend/src/main/java/pingai/`.

---

## 14. Config and env vars

| Var                         | Side                          | Required                                                                         | What it controls                                                         |
| --------------------------- | ----------------------------- | -------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| `NEXT_PUBLIC_PRICE_API_URL` | frontend, baked at build      | No, empty reads prices through `/api/cijene`                                     | Where browsers read prices directly                                      |
| `CIJENE_API_URL`            | frontend, server only         | No, defaults to `https://api.cijene.dev`                                         | The upstream base URL                                                    |
| `CIJENE_API_TOKEN`          | frontend, server only, secret | In practice yes: v1 needs it                                                     | Sent as `Authorization: Bearer` on v1 calls                              |
| `NEXT_PUBLIC_API_URL`       | frontend, public              | Defaults to `http://localhost:8080`; set it per environment, baked at build time | The backend origin the server uses for photos and the sitemap's EAN list |

`CIJENE_API_*` are validated in `frontend/src/lib/server-env.ts` and listed with placeholders in `frontend/.env.local.example` and the root `.env.example`; [INFRASTRUCTURE.md](INFRASTRUCTURE.md) has the full table. They are runtime values, so a change needs a restart, not a rebuild. The backend reads no cijene variable; the catalogue import's archive list URL is the property `product-images.catalog.list-url`, defaulting to the public `v0/list`.

---

## 15. Libraries

Versions are in `frontend/package.json` and `backend/pom.xml`. The ones whose role is not obvious from the name:

- `react`: `cache()` for the per-request upstream lookup.
- `@tanstack/react-query-persist-client`: the IndexedDB snapshot.
- `recharts`: the price history charts.
- `serwist`, `@serwist/next`: service worker caching of price reads.

---

## 16. What is automatic vs manual

| Thing                                         | Auto or manual      | How                                                                                                           |
| --------------------------------------------- | ------------------- | ------------------------------------------------------------------------------------------------------------- |
| Fresh prices every day                        | Auto                | Upstream publishes; our caches expire within hours                                                            |
| Daily catalogue import (sitemap EANs)         | Auto                | Backend job, see [PRODUCT-IMAGES.md](PRODUCT-IMAGES.md#5-background-jobs)                                     |
| Product sitemaps                              | Auto                | Rendered per request from the backend's EAN list                                                              |
| Watchlist alerts                              | Auto, on the server | The price worker, every 10 minutes during the day ([WATCHLIST.md](WATCHLIST.md#7-alerts-found-on-the-server)) |
| Replaying offline watchlist and list writes   | Auto                | The durable list queue, see [PWA.md](PWA.md) §6                                                               |
| **The upstream token**                        | Manual              | Obtained once from the cijene API, set in Dokploy per environment                                             |
| **Submitting the sitemaps to Search Console** | Manual              | Once; `robots.txt` already lists every file                                                                   |
| **A missing upstream field or endpoint**      | Manual              | An issue on `senko/cijene-api`                                                                                |

---

## 17. Tests

Not covered: the proxy routes against real upstream responses, the fuzzy fallback, and the price history route against the real backend. Nothing on the backend computes alerts, so there is nothing there to test yet.

---

## 18. Gotchas and lessons learned

| Gotcha                                                   | What happens / fix                                                                                                                                                                                                                                          |
| -------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **One shared upstream token with a daily quota**         | Every visitor's request spends it. Count requests, not bytes. Today's prices spend it only while the backend has no import yet (its 503 sends them back to cijene.dev) and for the hourly store list that adds coordinates                                  |
| **An outage is not a 404**                               | `getServerProduct` keeps `unavailable` apart from `missing`. Treating both as not found would serve real products as 404s during an upstream blip; the outage page answers 500 instead                                                                      |
| **A `loading.tsx` above the page sends a 200**           | A loading file streams first, so `notFound()` finds the status on the wire and can only add noindex. None sits above this page; `loading-boundaries.test.ts` guards it                                                                                      |
| **Upstream strips leading zeros**                        | Use the EAN from the response for canonicals, sitemaps and photos; the backend stores product photos, watchlist entries and list items under the same stripped code (`CanonicalBarcode`)                                                                    |
| **Not every product id is a barcode**                    | Products sold without one, or with an in-store number or the placeholder 9999999999994, are keyed `<chain>:<code>` (PRICE-WORKER.md, Codes that change barcode). `isWellFormedProductId` checks the shape only; JSON-LD emits `gtin` only for a public GTIN |
| **Next decodes `[id]` differently in metadata and page** | Always go through `decodeProductId`, or the two make separate upstream calls and can build different canonicals                                                                                                                                             |
| **Build product URLs with `productPath`**                | Three call sites once forgot `encodeURIComponent`, so an EAN with a stray character built a different URL depending on where you clicked                                                                                                                    |
| **History keys and `staleTime` must match**              | The product page and the shopping list chart share entries; build them only with `priceHistoryQuery`                                                                                                                                                        |
| **Do not save chart preferences in an effect**           | The server renders defaults; an effect during hydration would overwrite the saved choice                                                                                                                                                                    |
| **401 from upstream is our fault**                       | `withCijeneRoute` turns it into 502. Passing it through would make the app think the user is logged out                                                                                                                                                     |
| **Persisted keys are forever**                           | Changing a `CIJENE_QUERY_KEYS` shape strands every user's offline copy; it is not a free rename                                                                                                                                                             |
| **Watchlist ranges live mostly in the frontend**         | The backend accepts any positive threshold, a percentage only up to 100; a new client must apply `watchlistLimits` itself                                                                                                                                   |
| **Alerts need the app open**                             | No server job checks prices, so a user who does not open the app hears nothing. Do not document email or push alerts until they exist                                                                                                                       |
| **The sitemaps cannot be prerendered**                   | The backend is not reachable during the Docker build, hence `connection()`; removing it fails the build or writes empty files                                                                                                                               |

---

## 19. Future improvements and TODOs

- [ ] #230, product page SEO: checking the rich result in Search Console. The server lookups are cached since #530 ([SEO.md §4](SEO.md#4-cached-server-lookups)).
- [ ] `getServerProduct` uses the client's 30 second timeout, while prices and the photo have their own short ones; a slow upstream holds the HTML that long.
- [ ] #278: show sale prices and flag sales that are not below the 30-day low. #63: base discount detection on price history.
- [ ] #279: each store's price level against its chain on the map. #277: where a whole shopping list is cheapest.
- [ ] Tracked in [WATCHLIST.md](WATCHLIST.md#15-future-improvements-and-todos) (#222, #221, #216).
- [ ] #83, #84: browse by discount and by brand.
