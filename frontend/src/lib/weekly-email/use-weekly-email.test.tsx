import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { expect, it, vi } from "vitest";

const account = vi.hoisted(() => ({ id: "ana" }));
vi.mock("@/lib/offline/cache/cache-identity", () => ({
  getCacheIdentity: () => account.id,
}));
vi.mock("@/context/user-context", () => ({
  useUser: () => ({ isAuthenticated: true }),
}));
const { turnWeeklyEmail } = vi.hoisted(() => ({ turnWeeklyEmail: vi.fn() }));
vi.mock("@/lib/api/weekly-email/queries", () => ({
  WEEKLY_EMAIL_KEY: ["weekly-email", "me"],
  getWeeklyEmail: async () => ({ isOn: false, day: 6 }),
  setWeeklyEmailDay: vi.fn(),
  turnWeeklyEmail,
}));

const { useWeeklyEmail } = await import("@/lib/weekly-email/use-weekly-email");

function wrapper({ children }: { children: ReactNode }) {
  return (
    <NextIntlClientProvider locale="hr">
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    </NextIntlClientProvider>
  );
}
const client = new QueryClient();

it("drops a slow answer when another account signed in meanwhile", async () => {
  turnWeeklyEmail.mockImplementation(async () => {
    account.id = "ivo";
  });
  const setData = vi.spyOn(client, "setQueryData");
  const { result } = renderHook(useWeeklyEmail, { wrapper });
  await waitFor(() => expect(result.current.isLoaded).toBe(true));

  await act(() => result.current.turn(true, "SETTINGS"));

  expect(turnWeeklyEmail).toHaveBeenCalledOnce();
  expect(setData).not.toHaveBeenCalled();
  expect(result.current.isOn).toBe(false);
});
