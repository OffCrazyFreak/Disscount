# Landing page

The landing page is the public marketing home of PingAI, served at `/` to logged-out and logged-in visitors alike. It explains what the app does (grocery price comparison across Croatian retail chains), shows the live and upcoming features, and funnels people into the product (search, scan, sign up). It is built to be fully server-rendered for SEO, translated through next-intl like the rest of the app, with small client-side islands only where interactivity is genuinely needed.

This document covers how the page is composed, the server-vs-client rendering model, the shared visual primitives (fades, glows, doodles), the data that drives the copy, the SEO plumbing, the fonts, and the traps that will bite you if you touch it.

## What it is, end to end

The route lives in the `(root)` route group, which adds no URL segment, so `app/[locale]/(root)/page.tsx` is the page for `/`. It is a React Server Component: it renders a `metadata` export and a single stack of section components separated by vertical spacing. Every section is itself a Server Component; the only client-side code runs inside small nested islands (animation wrappers, the search bar, the barcode scanner trigger, etc.).

The trick that keeps the page SEO-friendly while still animated is that all text lives in Server Components and is passed as `children` into client animation wrappers. React streams that server-rendered text through the client boundary as part of the RSC payload, so crawlers see the real copy in the initial HTML even though a client component wraps it.

```mermaid
flowchart TD
  Layout["app/[locale]/layout.tsx (Server)\nfonts, metadata, background layers,\nHeader, WindowScrollFade"] --> Page["app/[locale]/(root)/page.tsx (Server)\nmetadata + LandingJsonLd + sections"]

  Page --> Hero[HeroSection]
  Page --> Stats[StatsBand]
  Page --> How[HowItWorksSection]
  Page --> Feat[FeaturesSection]
  Page --> Price[PriceHistorySection]
  Page --> Stores[StoresSection]
  Page --> Pwa[PwaSection]
  Page --> Pricing[PricingSection]
  Page --> Faq[FaqSection]
  Page --> Cta[FinalCtaSection]

  Hero -.client island.-> HeroActions["HeroActions + ProductSearchBar + scanner"]
  Hero -.client island.-> HeroCart["HeroCart (cursor pose + CartChaser)"]
  Feat -.client island.-> FCA["FeatureCardAction (scanner / notifications)"]
  Stores -.client island.-> Marquee["StoreChainLogo (CSS marquee)"]
  Page -.client island.-> Reveal["ScrollReveal (CSS, started on scroll)"]
  Page -.client island.-> Doodles["DoodleCanvas doodles (CSS, started on scroll)"]
```

## Sections, in order

`page.tsx` renders these sections top to bottom inside a `space-y-14 pb-10` wrapper, with `SavedLocaleRedirect` before them and the `ScrollCue` button after. Each has its own file under `app/[locale]/(root)/components/sections/`.

| #   | Section       | File                                 | Purpose                                                                                       | Client islands inside                                       |
| --- | ------------- | ------------------------------------ | --------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| 1   | Hero          | `hero/hero-section.tsx`              | Logo, wordmark, rotating tagline, search + scan card                                          | `HeroActions`, `HeroTagline`, `HeroCart`, `StaggerChildren` |
| 2   | Stats band    | `stats-band.tsx`                     | Green band with real numbers (25+ lanaca, 100% besplatno)                                     | `ScrollReveal`                                              |
| 3   | How it works  | `how-it-works-section.tsx`           | Three steps with animated doodles                                                             | `ScrollReveal`, doodles                                     |
| 4   | Features      | `feature-cards/features-section.tsx` | Grid of feature cards, live and USKORO                                                        | `ScrollReveal`, `FeatureCardAction`                         |
| 5   | Price history | `price-history-section.tsx`          | "Is the discount real?" with a chart doodle                                                   | `ScrollReveal`, `PriceLineDoodle`                           |
| 6   | Stores        | `stores/stores-section.tsx`          | Marquee of every chain in `storeNamesMap` (loop time grows with the count), link to discounts | `StoresMarquee`                                             |
| 7   | PWA           | `pwa-section.tsx`                    | Install + offline perks, phone + desktop screenshots                                          | `ScrollReveal`                                              |
| 8   | Pricing       | `pricing/pricing-section.tsx`        | Two receipt cards (free + premium USKORO)                                                     | `ScrollReveal`                                              |
| 9   | FAQ           | `faq-section.tsx`                    | Native `<details>` accordion, `FAQPage` schema source                                         | `ScrollReveal`                                              |
| 10  | Final CTA     | `final-cta-section.tsx`              | Green block, two CTA buttons                                                                  | `ScrollReveal`                                              |

`SectionHeading` (`section-heading.tsx`) is the shared title + subtitle block used by the How it works, Features, Stores, Pricing, and FAQ sections. It also carries the white `TextGlow` behind the heading, so adding the glow in one place covers every heading. The Stats band and the Final CTA style their own headings instead, and the Stats band's `<h2>` is `sr-only` (visually the numbers are the heading), which keeps the one-`<h2>`-per-section rule intact for crawlers.

Sections 3 to 10 sit in `BelowTheFold` (`below-the-fold.tsx`), which lets the browser skip laying them out until they are near the screen (`content-visibility: auto`). Without it a slow phone worked out the whole page, 7,111 pixels at 390 wide on 2026-12-28, before it showed the top. Each one is given its real height per screen width through `--skipped-height`, so the scrollbar and links to `#faq` keep their place; measure again when a section grows a lot. The box is a little larger than its section, because a skippable box cuts off shadows at its edge. `useRevealOnView` measures that box while its section is skipped, since measuring anything inside would lay the section out after all.

## Server vs client rendering model

The rule is: sections are Server Components, and interactivity is pushed into the smallest possible client leaf. Text is never trapped inside a client component; it is always passed as `children` so it stays in the server-rendered HTML.

| Concern                      | Where it runs                                | Why                                                                    |
| ---------------------------- | -------------------------------------------- | ---------------------------------------------------------------------- |
| Section layout and copy      | Server                                       | SEO; the whole page must be in the initial HTML                        |
| Scroll-in reveals            | Client (`ScrollReveal`)                      | An `IntersectionObserver` starts the CSS animation (`useRevealOnView`) |
| Hand-drawn doodle animations | Client (`DoodleCanvas` + doodles)            | Same observer, CSS path-draw                                           |
| Search + scan in the hero    | Client (`HeroActions`)                       | Uses router, react-hook-form, camera scanner                           |
| Cursor-aware hero cart       | Client (`InteractiveHeroCart`, `CartChaser`) | Pointer tracking, motion springs, body portal                          |
| Feature card actions         | Client (`FeatureCardAction`)                 | Opens scanner / notifications; router                                  |
| Store logo marquee           | Client leaf (`StoreChainLogo`)               | Image error fallback uses `useState`                                   |
| Bottom page fade             | Client (`WindowScrollFade`)                  | Reads window scroll                                                    |

The key pattern for feature cards: `FeatureCard` stays a Server Component and renders the Lucide icon server-side. When a card needs a client action (scanner or notifications), it wraps its already-rendered content in `FeatureCardAction`, a client component that receives only serializable props (`action` string, `className`) plus the server-rendered `children`. The icon function is never handed across the boundary. See the RSC gotcha below for what happens if you break this.

## Interactivity and actions

Feature cards can navigate or trigger a client action. The behaviour is data-driven from `features.ts`:

| Field on a feature        | Effect                                                  | Rendered as                    |
| ------------------------- | ------------------------------------------------------- | ------------------------------ |
| `href`                    | Navigate to a page                                      | `<Link>` (server)              |
| `action: "scanner"`       | Open the camera scanner, then go to the scanned product | `<FeatureCardAction>` (client) |
| `action: "notifications"` | Open the header bell (or the login modal if a guest)    | `<FeatureCardAction>` (client) |
| none                      | Not clickable                                           | plain `<div>`                  |

Coming-soon cards keep their `href` commented out in `features.ts` so they render as non-clickable divs today; uncommenting the line turns them into working links the moment their page ships.

The notifications action needs the header bell to open from elsewhere on the page, so the notifications context carries an open _request_, not the open state: `INotificationsContext` exposes `openBellSignal` (a counter) and `requestOpenBell()`, `NotificationsProvider` owns the counter, and `NotificationsPopover` keeps its own local `useState` for whether it is open. The instance flagged `openViaContext` (the header one) watches the counter and opens when it moves past the value it saw at mount, so a remount never replays a stale request. `FeatureCardAction` calls `requestOpenBell()` for a logged-in user, or opens the login modal (`openModalUrl({ name: "login" })`) for a guest, because the bell only mounts when authenticated.

A round double-arrow button (`components/custom/fab/scroll-cue.tsx`) sits centred above the bottom nav on the landing page and the products list, so a signed-out visitor sees the page goes on below the fold ([#170](https://github.com/OffCrazyFreak/Disscount/issues/170), the illusion of completeness). It shows only at the very top of a page that is taller than the screen, bounces three times and then rests (no motion under `prefers-reduced-motion`), and a tap scrolls one screen down minus the header and 48 px, so a sliver of the current screen stays in view below the header. It renders nothing for a signed-in user, or while the session is still loading so it never flashes at them, and it is `inert` when hidden. It sits at `--z-fab`, under sheets and dialogs, and hides while a sheet or the install banner is open (it would cover the banner's install button). The bounce starts only once the button is visible. The bottom edge fade is the layout's `WindowScrollFade`, which every page already has.

Store logos in the marquee are `<Link>`s to `/products?chain=<chain>`, matching the exact URL param the products page and the sidebar filter already use. The duplicated (aria-hidden) marquee row uses `tabIndex={-1}` so keyboard users do not tab through the logos twice.

## The cursor-aware hero cart

The hero `CartLogo` behaves like a small pet on desktop: it watches the cursor, and once you scroll it jumps out of the hero and chases it. `HeroCart` (`sections/hero/hero-cart.tsx`) is the client island that replaced the bare `CartLogo` in `hero/hero-section.tsx`; because client components still SSR their HTML, the SVG stays in the initial payload and the section itself remains a Server Component.

`HeroCart` shows a still cart with a CSS idle spin and loads `InteractiveHeroCart` (with `motion`) once the browser is idle, and only for a mouse without reduced motion, so phones never download it. Everything in it is gated by `interactive = useFinePointer() && !useReducedMotionSafe()`. `useFinePointer` (shared, `hooks/viewport/use-fine-pointer.ts`) is a `useMediaQuery` hook on `(hover: hover) and (pointer: fine)` with a `false` server snapshot, so touch devices, reduced-motion users, the server render, and the first client render all get the plain static cart with no hydration mismatch.

Three behaviours, in escalating order:

| Behaviour   | Where                                              | What happens                                                                                       |
| ----------- | -------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Idle spin   | `HeroCart`                                         | A subtle full `rotateY` turn (with `transformPerspective`) every 10s, like the search button shine |
| Cursor pose | `use-cursor-pose.ts`                               | Flips (`scaleX`) toward the cursor's half of the viewport and tilts (`rotate`) up/down at it       |
| Chaser      | `doodles/cart-chaser.tsx` + `use-cursor-follow.ts` | After 10px of scroll the hero cart shrinks away and a mini cart trails the cursor                  |

The pose hook writes raw pointer-derived values into `useMotionValue`s that feed `useSpring`s, so the motion is fully fluid; routing it through React state would quantize it into visible steps. It stays neutral (and lets the idle spin run) while the cursor is over the hero copy: the copy block's vertical band, narrowed horizontally to the h1's rect, plus a 32px buffer, so the cart does not fidget while the visitor reads. Pointer listeners are window-level, passive, and rAF-throttled.

The chaser activates once `useScrolledPast(10)` trips. `useCursorFollow` `.jump()`s its springs to the hero cart's current center (so it visibly escapes from the hero), then lazily trails the pointer with a soft spring, always aiming `STOP_DISTANCE_PX` (64px) short of the cursor along the approach direction so it never sits under it. It re-orients on both pointer moves and its own position changes, flipping only outside a 12px horizontal deadzone so it does not flap on near-vertical approaches. Visually it is a `pointer-events-none aria-hidden` fixed element at `--z-doodle` (30), under the window scroll fade at `--z-scroll-fade` (40) and the back-to-top FAB at `--z-fab` (42), and above the header at `--z-header` (20). The mobile bottom nav lowered the FAB and the header out of the 50s, and the whole ladder now lives as `--z-*` tokens in `globals.css` (see [MOBILE-NAV.md](MOBILE-NAV.md#layer-stack)). It is portaled to `document.body`, with a masked `backdrop-blur` disc plus a `TextGlow` behind the SVG so the green cart stays readable over the green stats band. Scrolling back to the top exits the chaser (`AnimatePresence`) and restores the hero cart.

`cursorTiltDeg` (`app/[locale]/(root)/utils/cursor.ts`) holds the one non-obvious bit of math: with `scaleX(-1)` applied before `rotate(r)`, the rendered rotation is mirrored to `-r`, so tilt is computed as `atan2(dy, |dx|)`; the same value then aims the nose at the cursor under both facings. It clamps via the shared `clamp` in `utils/format/generic.ts`.

## Shared visual primitives

These generic, presentational components live in `components/custom/common/` and `components/custom/animation/`, and are reused across the landing (and elsewhere).

| Component          | File                                        | What it does                                                            | Server/client |
| ------------------ | ------------------------------------------- | ----------------------------------------------------------------------- | ------------- |
| `EdgeFade`         | `common/scroll-fade/edge-fade.tsx`          | Gradient overlay that fades content against one edge                    | Server        |
| `ScrollFade`       | `common/scroll-fade/scroll-fade.tsx`        | Scroll-aware `EdgeFade` for an overflow container (sidebar, dropdowns)  | Client        |
| `WindowScrollFade` | `common/scroll-fade/window-scroll-fade.tsx` | Fixed bottom fade for the whole page; hides at the end of the document  | Client        |
| `TextGlow`         | `common/display/text-glow.tsx`              | Soft white radial glow behind a text block                              | Server        |
| `ScrollReveal`     | `animation/scroll-reveal.tsx`               | Staggered scroll-in reveal (CSS); what is on screen at load never waits | Client        |
| `StaggerChildren`  | `animation/stagger-children.tsx`            | Staggered fade/rise of children on load (hero), CSS only                | Server        |
| `DoodleCanvas`     | `doodles/doodle-canvas.tsx`                 | `svg` shell whose child paths draw on when scrolled into view           | Client        |
| `SparkleField`     | `doodles/sparkle-field.tsx`                 | Seeded scatter of twinkling sparkles                                    | Server        |

Three doodles (`barcode-doodle`, `price-line-doodle`, `scale-doodle`) are hand-drawn SVGs built on `DoodleCanvas` with `drawIn` and `popIn`, so their strokes draw themselves on scroll. `squiggle-underline` and `sparkle-doodle` are pure CSS-animated Server Components. `WindowScrollFade` is mounted once in `app/[locale]/layout.tsx`, so every page gets a bottom fade that self-hides when there is nothing more to scroll.

`TextGlow` uses `radial-gradient(ellipse closest-side ...)` so the glow reaches full transparency exactly at the wrapper edges (no hard rectangular cut-off), plus a solid `spread` core so it reads strongly while still showing the dot pattern faintly through it. It must sit as the first child of a `relative isolate` wrapper; the `isolate` keeps its `-z-10` contained behind the section text instead of escaping behind the page background.

## Data files

The `data/` files hold ids and message keys; the copy itself lives in the `landing` namespace of the message catalogs (see [I18N.md](I18N.md)).

| File               | Exports                                                                         | Used by                                         |
| ------------------ | ------------------------------------------------------------------------------- | ----------------------------------------------- |
| `data/landing.ts`  | `tagLineIds`, `howItWorksStepIds`, `statIds`, `freePlanRowIds`, `proPlanRowIds` | Hero tagline, How it works, Stats band, Pricing |
| `data/features.ts` | `featureItems` (id, icon, `comingSoon`, `href`, `action`)                       | Features grid                                   |
| `data/faq.ts`      | `faqIds`                                                                        | FAQ section and the `FAQPage` JSON-LD           |

Because `faqIds` feeds both the visible accordion and the structured data, the two can never drift apart.

## SEO

The landing is the app's most SEO-sensitive surface, so several layers work together.

| Layer                    | Where                                                                | Notes                                                                                                                                                                                                                    |
| ------------------------ | -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Page title + description | `page.tsx` `metadata`                                                | Title fills the `PingAI - %s` template from the layout; translated description                                                                                                                                           |
| Site-wide metadata       | `app/[locale]/layout.tsx`                                            | `openGraph` (locale per language), `twitter` (`summary_large_image`), keywords, robots index/follow (noindex outside production)                                                                                         |
| Structured data          | `components/json-ld.tsx`                                             | One `<script type="application/ld+json">` with a `@graph`                                                                                                                                                                |
| Sitemap                  | `app/sitemap.ts`, `app/products/sitemap.ts`                          | Public routes; pulls `/updates/<id>` from `templatePosts`. Products live in 20 files at `/products/sitemap/<id>.xml`, filled per request from the backend catalogue                                                      |
| Robots                   | `app/robots.ts`                                                      | Allows `/`, disallows user/admin/auth routes; points at the sitemap index ([SEO.md §9](SEO.md#9-sitemaps))                                                                                                               |
| Noindex headers          | `next.config.ts` `headers()`                                         | `X-Robots-Tag: noindex, nofollow` and `Referrer-Policy: no-referrer` on `/shopping-lists/*`, which is where a shared list lives; `noindex, nofollow` on everything when `NEXT_PUBLIC_APP_URL` is not `https://pingai.eu` |
| Social images            | `app/[locale]/opengraph-image.tsx`, `app/[locale]/twitter-image.tsx` | Generated with `next/og` (see the OG-image work)                                                                                                                                                                         |

The JSON-LD `@graph` contains a `WebSite` node with a `SearchAction` (`/products?q={search_term_string}`), an `Organization` node (logo, `sameAs` socials), a `SoftwareApplication` node (category `ShoppingApplication`, a free `Offer`, screenshots), and a `FAQPage` node built from `faqIds`. Heading semantics matter: the hero `<h1>` carries the keyword copy ("Pronađi najbolje cijene u Hrvatskoj"), the wordmark is a styled `<p>`, and each section contributes exactly one `<h2>`.

Temper FAQ expectations: since 2023 Google shows FAQ rich results almost exclusively for government and health sites. Keep the `FAQPage` schema anyway (it costs nothing, and other engines and LLMs consume it), just do not expect visible rich snippets from it.

The page is also fully static: neither `page.tsx` nor `app/[locale]/layout.tsx` touches request-time APIs (`cookies()`, `headers()`, `searchParams`), so Next prerenders `/` to static HTML at build time. Crawlers and users get the finished page with zero server work per request. Keep it that way: adding a request-time API anywhere in the root layout would silently turn every page dynamic (the production build output marks static routes with a circle, dynamic with an f).

## Fonts

Three fonts are loaded through `next/font/local` in `app/fonts/index.ts`.

| Font                   | Variable                   | Role                                                | Note                                                                                                                                       |
| ---------------------- | -------------------------- | --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Huninn                 | `--font-huninn`            | Body font (`--font-sans`)                           | Self-hosted 28 KB latin + latin-ext subset; the full Google TTF is a 4.5 MB CJK font and `next/font/google` has no fallback metrics for it |
| Baseline ellipsis      | `--font-baseline-ellipsis` | U+2026 only, ahead of Huninn in `--font-sans`       | 588 byte face with one glyph, limited by `unicode-range`; see below                                                                        |
| Saira Stencil SemiBold | `--font-saira-stencil`     | The "PingAI" wordmark, stat numbers, big CTA titles | 17 KB latin + latin-ext subset, applied via the `.font-saira-stencil-semibold` utility in `globals.css`                                    |

The latin-ext subset is what makes Croatian diacritics (č, ć, đ, š, ž) render; a plain latin subset would show tofu.

Huninn carries a `descent-override: 26%` declaration. The file, Google's original included, declares an 18% descent while its descenders reach 23%, so at fractional display scaling (125% is the common case) Chromium cut the bottom pixel row off `g`, `j`, `p` and `y` inside inputs. Keep the override if the subset is ever regenerated.

Huninn draws U+2026 vertically centred and one em wide, so every CSS `text-overflow: ellipsis` showed floating dots. `app/fonts/Ellipsis/baseline-ellipsis.woff2` holds only a U+2026 glyph built from three of Huninn's own period outlines, with Huninn's metrics, so it looks like three typed periods and cannot grow a line box. A string value such as `text-overflow: "..."` is not an alternative: Chromium does not support it. Its `adjustFontFallback: false` is required: the fallback face `next/font` generates has no `unicode-range`, so it would sit ahead of Huninn and take over every character. The glyph is derived from Huninn under the SIL OFL 1.1 (`app/fonts/Ellipsis/OFL.txt`) and named "PingAI Ellipsis". Rebuild it with fontTools and the FontBuilder API if Huninn ever changes; nothing in the repository depends on the tool.

## Styling and animation

Landing animation is CSS keyframes in `globals.css`; only the cursor-aware cart uses `motion`. Content is hidden only while it waits below the fold, so nothing on the first screen depends on scripts to show.

| Keyframe / utility                | Used by                                                                                                                                                    |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `reveal-in`, `doodle-draw`        | `ScrollReveal` and the doodles, started by `data-reveal="shown"`                                                                                           |
| `stagger-in`                      | `StaggerChildren`; the hero uses 150 ms, 40 ms apart; starts at 1 % opacity, as Chrome does not count invisible text as shown                              |
| `hero-spin`                       | The hero cart's idle spin                                                                                                                                  |
| `dis-draw`                        | `squiggle-underline` self-drawing stroke                                                                                                                   |
| `dis-twinkle`                     | `sparkle-doodle`                                                                                                                                           |
| `dis-marquee`                     | `stores-marquee` infinite scroll (pauses on `group/marquee` hover); each row's trailing `pr-*` must equal its `gap-*` so the loop seam stays evenly spaced |
| `dis-scanline`                    | `barcode-doodle` red scanline                                                                                                                              |
| `.faq-item` + `::details-content` | FAQ accordion open/close (`interpolate-size: allow-keywords`)                                                                                              |

Every CSS animation is disabled under `@media (prefers-reduced-motion: reduce)`, and the cursor-aware cart uses the hydration-safe `useReducedMotionSafe` hook so they render the static branch identically on the server and first client render.

## Automatic vs manual

| Thing                              | Automatic                                                        | Manual                                                                                                                                                                                                                                    |
| ---------------------------------- | ---------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Metadata, JSON-LD, sitemap, robots | Regenerate from code on every build                              | Editing the copy/routes they list                                                                                                                                                                                                         |
| FAQ structured data                | Built from `faqIds`                                              | Editing the questions/answers                                                                                                                                                                                                             |
| Store logos grid                   | Derived from `storeNamesMap` keys + `/public/store-chains/*.png` | Adding a new chain: add the PNG and its name to `contracts/chain-names.json`, then run `node scripts/sync-chain-names.mjs` from the repository root, and `node scripts/optimize-store-logos.mjs` and `pnpm logos:colors` from `frontend/` |
| Feature grid                       | Rendered from `featureItems`                                     | Adding/reordering/retiring a feature                                                                                                                                                                                                      |
| Coming-soon card links             | Render as non-clickable divs                                     | Uncomment the `href` in `features.ts` when the page ships                                                                                                                                                                                 |
| OG / social images                 | Rendered by the image routes                                     | Redesigning the artwork                                                                                                                                                                                                                   |

## Key files

| Path                                                                                                      | Role                                                                                        |
| --------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `app/[locale]/(root)/components/sections/feature-cards/feature-card.tsx`                                  | Server card; chooses `<Link>` / action / div                                                |
| `app/[locale]/(root)/components/sections/feature-cards/feature-card-action.tsx`                           | Client action island (scanner / notifications)                                              |
| `app/[locale]/(root)/components/sections/hero/hero-cart.tsx`                                              | Still cart; loads `interactive-hero-cart.tsx` (cursor-aware, mounts the chaser) for a mouse |
| `app/[locale]/(root)/utils/cursor.ts`, `hooks/viewport/use-fine-pointer.ts`                               | Mirror-safe tilt math; desktop-pointer matchMedia hook                                      |
| `components/custom/common/{scroll-fade/{edge-fade,scroll-fade,window-scroll-fade},display/text-glow}.tsx` | Shared fade/glow primitives                                                                 |
| `components/custom/animation/{scroll-reveal,stagger-children}.tsx`                                        | Scroll-in reveal and mount stagger wrappers                                                 |
| `context/notifications/notifications-context.tsx`                                                         | The request to open the bell                                                                |

## Config, env, and feature flags

| Name                           | Where                                    | Effect                                                       |
| ------------------------------ | ---------------------------------------- | ------------------------------------------------------------ |
| `NEXT_PUBLIC_APP_URL`          | JSON-LD, sitemap, robots, `metadataBase` | Absolute URLs for SEO; falls back to `http://localhost:3000` |
| `NEXT_PUBLIC_UMAMI_WEBSITE_ID` | `app/[locale]/layout.tsx`                | Injects the privacy-friendly analytics script when set       |

There are no landing-specific secrets. All copy comes from the `landing` message namespace in every supported language.

## Libraries

`motion` drives only the cursor-aware cart and its chaser. The rest is the app's usual stack; versions are in `frontend/package.json`.

## Gotchas

The RSC boundary is the big one. Passing a non-serializable value (a Lucide icon is a function/object) from a Server Component to a Client Component throws "Only plain objects can be passed to Client Components" and "Functions cannot be passed directly to Client Components". This happened when `FeatureCard` was briefly a Client Component receiving the whole `feature` (with its icon). The fix is the pattern above: keep sections and cards server-rendered, render the icon server-side, and pass only serializable props plus already-rendered `children` into the tiny client island.

The Tailwind spacing scale is rescaled. `globals.css` sets `--spacing: 0.2rem` (Tailwind's default is `0.25rem`), so every spacing/size utility is 0.8x: `w-64` is `205px`, not `256px`; `p-2.5` is `8px`. Any pixel math for positioning (the PWA screenshot overlap, marquee tile sizes) has to account for this. `max-w-*` uses a separate rem scale and is not affected.

`useReducedMotion` from `motion` reads `matchMedia` during render, not in an effect, and can cause a server/client markup mismatch. Verified against framer-motion 14.9.1: it calls `initPrefersReducedMotion()` in the render body, which returns early when there is no `window`, so the hook returns `null` on the server and the visitor's real preference on the very first client render. Use `useReducedMotionSafe` (our own media query hook, `false` on the server and while hydrating) for anything that branches markup on reduced motion. Motion does not document this either way, so recheck the source on a `motion` major before switching to its hook.

A `drop-shadow` filter on the same element as a `clip-path` gets clipped away, because the browser applies `filter` before `clip-path`. The pricing receipt's torn (zigzag) bottom needs its shadow on the outer wrapper, not on the clipped element, or the tear is invisible on the white card.

`Math.random()` at render time breaks SSR determinism (hydration mismatch). The sparkle scatter uses a seeded PRNG (`SparkleField`), and the hero tagline renders `tagLines[0]` deterministically on the server and only starts rotating after mount. Reduced-motion users skip the rotation but still get variety: the mount effect picks one random tagline per load instead (safe because it runs post-hydration).

Filled and outline buttons look different sizes when only the outline one has a border. Give the filled button a matching `border-2 border-transparent` so both share the same box model. This also fixes the submit-vs-outline size mismatch in modals.

Opening notifications from the landing only does something when authenticated, because `NotificationsPopover` mounts only for logged-in users. Guests are sent to the login modal instead.

`TextGlow` and the section glows depend on their `relative isolate` wrapper. Without `isolate`, the `-z-10` glow can escape its section and render behind the page background layers.

CSS transform order mirrors rotation. With `scaleX(-1)` before `rotate(r)`, the element visually rotates by `-r`, so a tilt computed naively flips sign whenever the cart flips. Compute the tilt from `atan2(dy, |dx|)` (see `cursorTiltDeg`) and one value is correct for both facings.

`position: fixed` breaks inside a transformed ancestor: any ancestor with a transform (here, `StaggerChildren` animating the hero) becomes the containing block, so a "fixed" chaser would move with the hero instead of the viewport. That is why `CartChaser` portals to `document.body`. It can do so safely only because it never renders on the server (`InteractiveHeroCart` mounts it behind the `interactive` flag, which is `false` until after hydration).

Mixing an `animate` prop with `style` MotionValues on one element makes them fight over the same transforms. `InteractiveHeroCart` and `CartChaser` both nest two `motion.div`s instead: the outer one owns `animate` (opacity/scale/rotateY enter-exit states), the inner one owns the continuous `style` springs (`scaleX`, `rotate`).

Decorative overflow becomes a horizontal scrollbar unless it is clipped. `TextGlow` is positioned with negative insets (`-inset-6`/`-inset-8`) so its halo intentionally sits ~25px outside its text box; on a narrow viewport a near-full-width heading pushes that transparent overhang past the right edge (~13px at 390px). The doodle glows do the same to a smaller degree. This surfaces as a scrollbar because of a CSS rule: when one overflow axis is `hidden` (not `visible`/`clip`), the other axis computes to `auto`. `<main>` in `app/[locale]/layout.tsx` therefore uses `overflow-x-clip` (clips, no scroll container) rather than `overflow-y-hidden`, which had silently made the x-axis scrollable. Clip the x axis only. This started as `overflow-clip`, which clips both axes, and the vertical half was not free: `main` carries `px-4 pt-4` and no bottom padding, so the last child sits flush against the content edge and its bottom border and shadow were sliced off. Restoring `pb-4` is the wrong fix, since 809441bb694ec5ecfc4e57c4aa2358ce2aab6637 removed that padding deliberately to let the footer supply the spacing. Prefer `overflow-*-clip` over `overflow-*-hidden` for containing decorative bleed, and clip only the axis that actually bleeds.

The exact chain count is never hardcoded. The number of covered retail chains grows over time, so the copy, metadata, OG image, and FAQ all say `25+ trgovačkih lanaca` rather than a fixed number. The marquee derives its logos from `storeNamesMap` directly, so it always matches the data.

## Future improvements and TODOs

- Wire the last coming-soon feature card (Analiza potrošnje) once its page ships, by uncommenting the `href` in `features.ts` and dropping `comingSoon`.
- If the filled-vs-outline button box-model fix is wanted app-wide, bake a transparent border into the filled button variants in `components/ui/button.tsx` instead of per-usage.
