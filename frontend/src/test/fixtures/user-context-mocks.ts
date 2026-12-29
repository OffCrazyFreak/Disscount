import { beforeEach, vi } from "vitest";

/** Import before anything reaching the mocked modules so its mocks win; a test file's own vi.mock of one would lose. */
export const tab = {
  userId: null as string | null,
  sessionId: "session-1",
  error: null as Error | null,
  isPending: false,
};

beforeEach(() => {
  tab.userId = null;
  tab.sessionId = "session-1";
  tab.error = null;
  tab.isPending = false;
});

// Only useSession is faked; authClient stays real so MSW answers its requests.
vi.mock("@/lib/auth/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth/client")>();
  return {
    authClient: actual.authClient,
    useSession: () => ({
      data: tab.userId
        ? {
            user: { id: tab.userId },
            session: { id: tab.sessionId, userId: tab.userId },
          }
        : null,
      isPending: tab.isPending,
      error: tab.error,
    }),
  };
});

vi.mock("@/i18n/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

vi.mock("@/lib/offline/cache/purge", () => ({ purgeOfflineCache: vi.fn() }));

vi.mock("@/lib/sentry/browser/browser-sentry");

vi.mock("@sentry/nextjs", () => ({
  setUser: vi.fn(),
  captureException: vi.fn(),
}));
