# Docs index

Reference documentation for PingAI. Each file is a standalone deep-dive into one part of the system. A "Key files" section lists only the files whose role is not obvious from the name or that sit outside the feature folder.

- [Returning to work](../.agents/README.md) - recap decisions, resume interrupted work and review recurring mistakes in Claude Code and Codex.
- [INFRASTRUCTURE.md](INFRASTRUCTURE.md) - infrastructure, env vars, DNS/SSL, backups, monitoring.
- [BACKEND.md](BACKEND.md) - the Spring backend: feature packages and their dependency rules, transactions, the admin URL rule and the ownership guards, soft delete, problem responses, backend tests.
- [BACKUPS.md](BACKUPS.md) - production backups: the sidecar, its schedule and buckets, the dump before each deploy, erasure markers, restoring.
- [AUTH.md](AUTH.md) - auth architecture (better-auth IdP + Spring resource server, URL-modal flow, mandatory onboarding).
- [PWA.md](PWA.md) - PWA setup, service worker, offline behaviour, install flow.
- [SHOPPING-LISTS.md](SHOPPING-LISTS.md) - shopping lists: data model, merging duplicates, ticking with captured prices, optimistic writes and the offline queue, grouping by store and the map link, the stores tab, the price history chart.
- [SHARING.md](SHARING.md) - shopping list sharing: link access levels, sharing by list id, the one route that serves owners and link visitors.
- [MOBILE-NAV.md](MOBILE-NAV.md) - mobile bottom nav bar, long-press gestures, tab scrubbing, the shared sheet shell.
- [STATE-PERSISTENCE.md](STATE-PERSISTENCE.md) - how inputs and forms remember state (URL, localStorage drafts, IndexedDB).
- [MAP.md](MAP.md) - the stores map: store-location sync (chain locators, DGU register, geocoders), the map page, URL state, accessibility.
- [STORE-HOURS.md](STORE-HOURS.md) - store opening hours: the weekly template and dated layers, the Sunday and holiday rules, the one open-at-time function, the API.
- [I18N.md](I18N.md) - languages, locale routing, message catalogs, backend messages and translated emails.
- [SEARCH.md](SEARCH.md) - the shared matcher, diacritic folding, ranking, Croatian collation, and why there is no search library.
- [LANDING.md](LANDING.md) - landing page composition, server-vs-client rendering, SEO, fonts.
- [BRAND.md](BRAND.md) - brand image system (logo, favicon, PWA icons, splash screens, social kit).
- [PRICE-WORKER.md](PRICE-WORKER.md) - the price worker: which archive versions it imports and when, the ledger in Postgres, turning it on, memory and disk.
- [PRODUCTS.md](PRODUCTS.md) - product data from the cijene API: the proxy, the server rendered product page, SEO, prices, price history, watchlist alerts, shopping list rows, offline.
- [SEO.md](SEO.md) - crawling and indexing: real 404s, cached server lookups, product page markup, category and chain hubs, sitemaps, robots, metadata rules, IndexNow and the daily catalogue import.
- [PRODUCT-IMAGES.md](PRODUCT-IMAGES.md) - product photos: Open Food Facts and user sources, storage on the server's disk, rendering, delivery, the admin review queue, failure modes.
- [DIGITAL-CARDS.md](DIGITAL-CARDS.md) - the card wallet: data model, API, photos, offline queueing, scanner hardening, barcode rendering, privacy.
- [IMAGE-UPLOADS.md](IMAGE-UPLOADS.md) - how avatars, card photos and product photos are resized, stripped of metadata and checked on the server.
- [API-CONTRACT.md](API-CONTRACT.md) - the committed contract that holds the zod schemas and the backend DTOs and enums to each other in CI, and how to refresh it.
- [TESTING.md](TESTING.md) - the Vitest setup: Node and jsdom projects, shared helpers, MSW, what to test and what is left to a browser.
- [WATCHLIST.md](WATCHLIST.md) - the watchlist: stored rules, price alerts found on the server, the bell and the price drop badge, suggestions, offline.
- [PUSH.md](PUSH.md) - push notifications: who gets one and when, saved devices and when they are forgotten, the sender in the price worker, the keys.
- [EMAIL.md](EMAIL.md) - the weekly email: its switch and day, turning it off from an email without signing in, addresses that take no more mail.
- [SCANNER.md](SCANNER.md) - the barcode scanner: callers and presets, camera picking, photo scanning, feedback, CSP and the WebAssembly decoder.
- [SETTINGS.md](SETTINGS.md) - Postavke: the four tabs, the long-lived form and its parallel saves, Sigurnost, and what account deletion erases and keeps.
- [ADMIN.md](ADMIN.md) - the admin dashboard: who sees it, how `/api/admin/**` is checked, the users, contact and photo tabs.
- [BACKEND-PROXY.md](BACKEND-PROXY.md) - the Next.js proxy that turns the session cookie into a per-request backend token.
- [SUPPORT.md](SUPPORT.md) - Ko-fi support flow, GitHub funding links, and future recognition rules.

## Frontend folders

`frontend/src/app` holds only what routing needs: pages, layouts, route handlers, metadata images and a page's own glue, such as `products/[id]/utils/product-metadata.ts`. Each product area keeps its components, hooks and utils in `frontend/src/features/<area>/` (`map`, `digital-cards`, `watchlist`, `shopping-lists`, `products`), and a route's `[id]` folder is called `detail/` there. Code that more than one area uses stays in the shared folders (`components`, `constants`, `context`, `hooks`, `lib`, `utils` and the rest).

`frontend/.fallowrc.json` enforces the direction, and `pnpm check` and CI fail on a wrong import: `app` may import features and shared code, a feature may import only shared code (never another feature or `app`), and shared code imports neither. Every folder under `src/features` becomes its own zone automatically, so a new area needs no config change.
