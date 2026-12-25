# Testing

The frontend uses Vitest with Testing Library, jsdom and MSW. The backend has its own JUnit suite on H2 with Flyway off (Hibernate creates the tables there), plus tests on real Postgres built from `db/Dockerfile` (`PingaiPostgres`, `postgres:17-alpine` with the Croatian search dictionary), so `mvn -B verify` needs Docker. A test class marked `@MigratedPostgres` runs on one shared Postgres container that Flyway migrated as the migrator login, with Hibernate only validating and the app connected as the `disscount_backend` login of `db/database-roles.sql`, the way dev and production run (`BackendLoginTest` checks the login and that it cannot rewrite `admin_audit`): `SchemaDriftTest` compares the migrated tables with what Hibernate would create from the entities (nullability, enum checks, keys, indexes, an index on every foreign key), `EnumColumnsTest` inserts every value of every enum column, `ReadOnlyDefaultTest` checks that a service write method without `@Transactional` cannot write (H2 ignores a read-only connection, PostgreSQL refuses the statement), `SoftDeletePostgresTest` runs every native query that reads soft-deleted rows, and the `erasure-backfill` step twice, through the full app, and `LastAdminDeletionTest` checks the last-admin demote and delete guards, including two concurrent deletions, on real row locks. `DatabaseRolesTest` runs `db/database-roles.sql` over the Flyway and drizzle migrations on its own container and checks what each login may and may not do, that a second run changes nothing, and that the script refuses tables still in `public`. `MigrationPathsTest` runs Flyway on its own container: a new database, production's baseline at 1 and dev's at 2 all end with the same tables, a database with tables but no baseline is refused, and the watchlist cleanup keeps the newest of each duplicate. Anything that needs a partial index, a CHECK, Postgres-only SQL or a race between transactions belongs on `@MigratedPostgres`, because H2's locks only imitate PostgreSQL's row locks: the cap races of cards, card photos, lists, list items, the watchlist and product photos run there. Tests ignore `backend/.env` (`springdotenv.enabled=false` in the test properties, and in `PublicApiDocsTest`, which skips them), because the `spring-dotenv` library would otherwise load a developer's local database URL over the H2 one and fail most of the suite. Scheduled jobs are off in tests (`scheduling.enabled=false` in the test properties), so a test calls a job itself: before that, the avatar cleanup retry fired a minute into the shared context and deleted queue rows `AvatarEndpointsTest` was deleting, which failed 6 of its tests in a full run. The rest of this file covers the frontend.

## What the backend suite covers

`mvn -B verify` covers digital cards, store names, account deletion, security chains, JWT decoding, JSON dates, problem responses, per-feature ownership and the ownership guards (`OwnershipGuardsTest` fails when an owner-scoped by-id service method has no `@PreAuthorize` guard, [BACKEND.md section 5.2](BACKEND.md#52-owner-scoped-methods-guard-beans)), admin gating and the admin demotion and deletion guards, the fields the frontend reads, the read-only transaction default of services and the backend dependency rules (`DependencyRulesTest` reads the main sources: `user` and `shared` name no other feature, and other features use only `ActiveUsers`, `AccountErased`, `AdminAuditLog` and `AdminAction` from `user`). `AnonymousAccessTest` walks every mapped route and fails when one outside `PublicRoutes` answers an anonymous caller with anything but 401, so a new controller method is covered the day it lands. The public price, search and category reads (`/v1/*`) have their own tests in `pingai/price`. The list item merge and the work each scheduled job calls (product photo imports, the card purge, photo and avatar cleanup, avatar moves, retention) have their own tests; the `@Scheduled` wrappers that only call that work do not.

A backend test earns its place when it can fail for a reason a user or the database would notice. Delete one that only checks a mock returns what it was stubbed with, that repeats another test of the same rule through a less real path, or that pins framework behaviour such as Spring binding a settings record, and keep the startup failures a missing setting causes. Before deleting, run `git log -S <method name>` on it: a test that came in with a `fix(...)` commit stays unless another test still guards that bug, because it is often the only one. Prefer a `FullStackTest` over a slice full of `@MockitoBean`s, and assert what a caller can observe (a status, a stored row, a refused write) over how the code is wired.

Soft-deleted rows are hidden from JPA ([AUTH.md 7.3](AUTH.md#73-soft-delete-and-the-erasure-ledger)), which changes two habits in backend tests. Read a deleted row with `support/IncludingDeleted.find(entityManager, Entity.class, id)`, never `findById`. Clean tables with `JdbcTestUtils.deleteFromTables`, because `deleteAll()` and JPQL deletes skip soft-deleted rows and leave foreign keys behind. In a transactional test, `findById` can still return a just-deleted instance from the persistence context, so flush and clear before reading as a new request would.

## Commands

Run from `frontend/`:

- `pnpm test` runs the whole suite once. CI runs the same command.
- `pnpm test:watch` reruns affected tests as files change.
- `pnpm test:coverage` writes a V8 coverage report to `frontend/coverage/`.
- `pnpm exec vitest run --project unit` or `--project dom` runs one half; a path argument (`pnpm test src/utils`) narrows it further.

`pnpm check` runs every frontend done-check in one go: route types, `tsc`, both Prettier runs, the translation catalogs, ESLint, the Fallow verdict and Vitest.

Local `pnpm check` reuses ESLint and Prettier results for unchanged files in `src/`. Both tools compare file contents and store results under `frontend/node_modules/.cache/`. ESLint also rechecks the full source tree when the lint rules, requested or installed dependencies, TypeScript settings or route file names change. Without pnpm’s installed lockfile, ESLint checks every file. To check every source file without those caches, run `pnpm lint` and `pnpm exec prettier --check src`, the same commands CI runs.

## Two projects

`vitest.config.mts` splits the suite by file extension:

- **`unit`** runs `*.test.ts` in plain Node. Utilities, schemas, formatting, offline queue logic. No DOM, so these start fast.
- **`dom`** runs `*.test.tsx` in jsdom. Components and hooks. Its files go through the React Compiler with the same options as `next.config.ts`, because the compiler changes when effects and memoised values rerun, and a test of uncompiled code can pass while production misbehaves.

A hook test is a `.tsx` file even when it renders no JSX of its own, because it needs the providers.

Both projects share `src/test/setup.ts`, which starts the MSW server. The `dom` project adds `src/test/setup-dom.ts`, which loads the jest-dom matchers and, after every test, unmounts what was rendered, clears cookies and web storage, and resets the API client's cached auth token and the session user it is checked against.

The `dom` project raises two limits, because jsdom tests that take a few hundred milliseconds idle can blow past the defaults on a loaded machine (a busy laptop, a shared CI runner):

- `testTimeout` is 30 s in `vitest.config.mts` (Vitest's default is 5 s).
- Testing Library's `asyncUtilTimeout`, which bounds `findBy*` and Testing Library's `waitFor`, is 10 s in `setup-dom.ts` (the default is 1 s).

A query that finds its element returns at once, so a larger limit only delays a test that was going to fail anyway. Do not lower them, and do not add per-file `configure` calls or `{ timeout }` options to fit a slow test: they are margins for a starved worker, not waits a test relies on. `vi.waitFor` is Vitest's own helper and keeps its 1 s default, so pass it `{ timeout }` or use Testing Library's `waitFor`. The `unit` project keeps Vitest's defaults, since Node tests have no such spread. The limits do not cure a `waitFor` hang under fake timers (see "Control time" below).

The time zone is pinned to `Europe/Zagreb` in the config. Most readers are in Croatia, and a zone with an offset catches UTC-versus-local mistakes that a UTC machine would hide.

## Where tests live

- Next to the file they test, named `<file>.test.ts` or `<file>.test.tsx`: `src/utils/price/price.ts` and `src/utils/price/price.test.ts`. No `__tests__` folders.
- Import the code under test through `@/`, even from the same folder. Feature folders move (the i18n rollout moved every route under `[locale]`), and an alias import survives a move that a relative one may not.
- A test file in `src/app/` never becomes a route, since only `page`, `layout`, `route` and the other special names do.
- Shared helpers live in `src/test/`. Keep fixtures that one file needs inside that file.

## Shared helpers

- **`render.tsx`**: `renderWithProviders(ui, { locale, queryClient })` and `renderHookWithProviders(hook, options)` wrap the real `NextIntlClientProvider`, with the real catalogs and the Zagreb time zone, and a fresh `QueryClient` with retries off. Croatian is the default. They also set `<html lang>`, which the API client sends as `Accept-Language`.
- **`fixtures/price-fixtures.ts`**: `chain(code, min, max, avg)` and `product(chains, overrides)` build parsed cijene-api products with numeric prices, so a change to their shape edits one file; `wireProduct(product)` turns one back into the text prices a route sends, for msw handlers.
- **`backend/http-error.ts`**: `httpError(status, data)` builds a failed Axios request.
- **`msw-server.ts`**: the MSW server, with no handlers. Each test declares the endpoints it expects with `server.use(...)`. Any request nobody declared fails the test that made it, even when the code under test catches the network error, so a forgotten call cannot pass silently.
- **`search-bar-harness.tsx`** and **`fixtures/user-context-mocks.ts`**: the module mocks and state the search bar and `UserProvider` tests share. A `vi.mock` in an imported helper only applies from when the helper loads, so import these first in the test file. A test's own `vi.mock` of the same module loses to the helper's.
- **Navigation** has no general shared mock. `@/i18n/navigation` hooks need a mounted App Router, so a component that uses them mocks the module in its test file: `vi.mock("@/i18n/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => "/" }))`.

## Writing a test

- **Every test asserts something.** `expect.requireAssertions` is on, so a test that reaches its end without one fails.
- **Test behaviour, not structure.** Query the way a person finds things: `getByRole` with the accessible name first, then `getByLabelText`, and `getByTestId` only as a last resort. A role query that cannot find a button is usually an accessibility bug.
- **Use real translations.** Render with the catalogs instead of mocking `useTranslations`, the way next-intl's testing guide does. Assert on the Croatian text the user sees, or pass `locale` to check another language.
- **Click with `userEvent.setup()`**, created before the action, and `await` every interaction.
- **Wait for async results** with `findBy*` or `waitFor`. Never wrap `render` in `act` yourself. A toast that sonner dismisses is removed on a 200 ms timer, so wait for it to disappear before the test ends, or the timer fires against a torn-down jsdom.
- **Mock the network with MSW,** not axios or the service module, so the real interceptors, headers and zod parsing run. The API client sends no token, so a test needs no session handler; to assert which account Spring would act as, call `actingAs(request)` from `test/backend/backend-identity.ts` in the handler (it applies the backend proxy's identity rules against `serverSession`, see [BACKEND-PROXY.md](BACKEND-PROXY.md#10-testing)).
- **Mock modules only at a boundary** you cannot run: the better-auth session hook, the router, a hook that writes cookies and navigates. `vi.mock` must sit at the top of the file, or of a helper the test imports first, and any variable its factory uses comes from `vi.hoisted`.
- **Control time** with `vi.useFakeTimers({ now })` and switch back in `afterEach`. Testing Library's `waitFor` only detects Jest's fake timers and hangs under Vitest's, so flush with `act(() => vi.advanceTimersByTimeAsync(0))` instead (see `shopping-lists/hooks.test.tsx`). If user-event clicks under fake timers, pass `advanceTimers: vi.advanceTimersByTime` to `userEvent.setup`, or the click waits for a timer that never fires. When a test switches back to real timers before the code under test checks an age (queued writes expire, `queued-write-expiry.ts`), start from `vi.useFakeTimers({ now: Date.now() })` rather than a fixed date: a fixed date ages past the limit and the test starts failing on a later day, as `list-queue.test.tsx` did on 2026-12-13 (#875).
- **Fake IndexedDB per module.** The offline tests replace `idb-keyval` with a `Map` (see `card-photo-outbox.test.ts`). That keeps unit tests fast and needs no extra dependency.
- **Run axe on dialogs.** `expect(await axeDialog(document.body)).toHaveNoViolations()` with `axeDialog` from `test/harness/axe-dialog.ts` catches an untitled dialog or an unnamed button in under 100 ms. It turns off colour contrast, which jsdom cannot paint, and the page landmark rule, so pass real children rather than a stub. See `modal-shell.test.tsx`.
- jsdom has no `matchMedia`, `ResizeObserver`, `IntersectionObserver`, canvas or camera. `setup-dom.ts` gives every `dom` test a no-op `ResizeObserver` and a `matchMedia` that answers false. For a real answer, or anything else, stub with `vi.stubGlobal`; the config restores stubs after each test.

The config sets `restoreMocks`, `unstubEnvs` and `unstubGlobals`, and Vitest 5 clears mock calls before every test by default, so tests do not need their own cleanup for spies, stubs or env vars.

## Keeping and deleting tests

A test earns its place by failing on a plausible bug. Grade each case, not each file, and check its history with `git log -S '<test name>'` before deleting it: T3 Code deleted 11k tests in one pass (PR #22557) and had to restore 29 that were the only guard for a bug.

Delete a test or case when it:

- checks something TypeScript already guarantees;
- mirrors the implementation line for line;
- asserts only what a mock was told to return;
- pins class names, markup structure or copy text with no behaviour behind it;
- tests a library (zod's own messages, React rendering);
- is a duplicate table row that adds no new branch;
- only proves that something renders, with no assertion on behaviour;
- waits on real timers where fake ones would do.

Always keep:

- auth, session and permission guards, and the backend proxy's checks (CSRF, identity pin, header allow-list, path guard, body limits);
- money and price math, dates and time zones;
- the offline queue, replay and persistence;
- parsing of cijene-api and backend payloads, and the backend contract test;
- deterministic race fixes;
- any test or case whose adding commit was a `fix(...)` commit.

Mark a kept case with `// regression: <short reason or #issue>` when the reason is not obvious from its name, so the next pruning pass leaves it alone.

ESLint guards two of these rules on test files: any `setTimeout` with a non-zero delay is refused (use fake timers, or `findBy` and `waitFor` for a condition), and so is `toHaveClass`. Switching either off needs an `eslint-disable` comment that names the rule and gives the reason after `--`, which a local rule checks; keep it for a class that is the only signal, such as layout jsdom cannot paint.

## Backend contract

`src/lib/api/schemas/backend-contract.test.ts` compares every zod schema that mirrors a backend DTO or enum with `contracts/backend-api.json`. That covers fields, types, nullability and enum values. A failure means the two sides disagree; [API-CONTRACT.md](API-CONTRACT.md) has the steps to fix it.

Read a file from `contracts/` while the test runs, with `readFileSync`, and never import it. The frontend image is built from `frontend/` alone, so an import would pass the type check and the tests and then stop the dev deploy, as happened before #948 (Let dev deploy again after the price alert tests). ESLint refuses a static import of that folder.

## The offline test

`pnpm test:offline` (Playwright, `frontend/e2e/`) opens the built app in Chromium, waits until the service worker runs and the nearby prices are downloaded, cuts the connection and opens a product that was never opened before. It exists because the price lookup once failed only in a built app served by its own service worker (#964, Show nearby prices in shops without signal). The prices come from `contracts/offline-prices.json`; no server is asked. CI runs it in the "Frontend build" job. Locally, build first with `NEXT_PUBLIC_PRICE_API_URL=https://prices-test.pingai.eu`, then run `pnpm exec playwright install --only-shell chromium` once. Playwright supports service workers only in Chromium, so an iPhone still needs a check by hand.

## What unit tests do not cover

- **Async Server Components, `generateMetadata` and server actions.** Vitest cannot render async Server Components (the Next.js testing guide says so too). Move the logic into a plain function and test that, and leave the page itself to end-to-end tests.
- **The proxy's `config.matcher`, the service worker, camera scanning, canvas images and pointer gestures.** These need a real browser or a production build. Apart from the offline test above, they are checked by hand for now (see `PWA.md` and `MOBILE-NAV.md`). The `proxy()` function itself runs in the `unit` project: `src/proxy.test.ts` calls it with a `NextRequest` and checks the status and `Location` it answers.
- **End-to-end flows.** Only the offline test above exists. Others go in `frontend/e2e/` too, with `*.spec.ts` names, so they never mix with Vitest's `*.test.*`.

## Dev test accounts and seed data

Manual checks and agents comparing screens use throwaway accounts on a local or dev database, never production. Their credentials live in `frontend/.env.local` as `DEV_ACCOUNT_EMAIL` and `DEV_ACCOUNT_PASSWORD`, plus an optional second pair, `DEV_ACCOUNT_2_EMAIL` and `DEV_ACCOUNT_2_PASSWORD`, used to open the first account's shared list as another person and to switch accounts.

Creating an account, once per database:

1. `POST <base-url>/api/account/register` with `{ "email", "password", "locale" }` and the headers `Content-Type: application/json`, `X-Pingai-Client: web` and `Origin: <base-url>`, so better-auth hashes the password itself (`/api/auth/sign-up/email` answers 404 over HTTP). The name becomes the part of the address before `@`, and the route allows 10 tries per 15 minutes per address. Sign-up still mails a verification link, which bounces for a made-up address; that is one send per account. Under a local `pnpm dev` without a Resend key, the link is printed in the terminal instead, and opening it verifies the account.
2. In that database, `update auth."user" set email_verified = true where email = '<address>';`. Sign-in refuses an unverified address and mails it another link, so do this before the first sign-in.

Filling it, from `frontend/`:

```bash
node scripts/seed-dev-account.mjs --base-url https://dev.pingai.eu
```

Without `--base-url` the script targets `NEXT_PUBLIC_APP_URL`, and it refuses `pingai.eu` and `www.pingai.eu` (a trailing dot included). It signs in and creates everything through the app's own endpoints, so ids and business rules match what a real user produces: profile (username, generated avatar, onboarding done), pinned chains and places, favourite stores, 11 watched products, 4 shopping lists (one shared by link at shop level, some items ticked with the shop price), 3 loyalty cards with fake numbers (one pinned, with recent use dates and generated front and back photos when the server has card photos enabled), 2 contact messages and sessions from three devices. EANs and store codes are real cijene-api values, kept in `scripts/lib/dev-seed-data.mjs`. With the second pair set, that account gets a list of its own and ticks one item on the shared list.

A rerun only adds what is missing and prints what it added, so it is safe to run after a database reset or a fixture change. Two limits: contact messages go out only on a first seed (empty account), because the API cannot list them back, and the script signs its own session out so reruns leave no extra sessions.

Every row comes out stamped "now". To spread them over six weeks, run the optional back-dating SQL on the same database, once per account. It fails on an unknown address, and a rerun counts back from that day, so it moves the history forward:

```bash
ssh <server> "docker exec -i <dev-db-container> psql -U <db-user> -d <db-name> -v email=<address>" \
  < frontend/scripts/seed-dev-account-backdate.sql
```

It sets account, list, item, watchlist (three with a past price alert), card, contact and session dates, all in UTC to match the zone-less columns.

## Coverage

`pnpm test:coverage` measures every file under `src/` except tests, `src/test/` and the vendored `components/ui/`. Nothing fails on a percentage. Coverage is a map of what is untested, not a target, and a gate tends to reward shallow tests. Use the report to pick the next file worth testing: money, dates, auth and offline sync first.

## Gotchas

- Brackets and parentheses in a config glob are pattern syntax, so `include` or `exclude` patterns that name `[locale]` or `(user)` need escaping. A path passed on the command line is matched as plain text and needs nothing.
- `vi.mock` inside a `describe` or a function throws in Vitest 5. Keep it at the top of the file.
- jsdom 31 needs Node `^22.22.2`, `^24.15.0` or `>=26.0.0`, so Node 25 and early 24 releases cannot run the DOM tests. CI uses Node 24.
- A `.tsx` test that renders a component with `useForm` reads the same compiled code as production, so reading form state with `useWatch` and `useFormState` matters in tests too.
- `vitest.config.mts` sets an empty inline PostCSS config. Without it, a component that imports a library stylesheet (`react-image-crop/dist/ReactCrop.css`) makes Vite load the app's Tailwind PostCSS config, which fails under Vitest.

## Sources

- [Vitest projects](https://vitest.dev/guide/projects), [mocking](https://vitest.dev/guide/mocking) and the [v5 migration guide](https://vitest.dev/guide/migration)
- [Next.js: setting up Vitest](https://nextjs.org/docs/app/guides/testing/vitest)
- [next-intl: testing](https://next-intl.dev/docs/environments/testing)
- [TanStack Query: testing](https://tanstack.com/query/v5/docs/framework/react/guides/testing) and [TkDodo on testing React Query](https://tkdodo.eu/blog/testing-react-query)
- [MSW with Node](https://mswjs.io/docs/integrations/node)
- [Testing Library query priority](https://testing-library.com/docs/queries/about/#priority) and [user-event setup](https://testing-library.com/docs/user-event/setup)
- [Kent C. Dodds: Write tests. Not too many. Mostly integration.](https://kentcdodds.com/blog/write-tests)
- [Formbricks' Vitest config](https://github.com/formbricks/formbricks/blob/main/apps/web/vite.config.mts), the model for the two-project split
