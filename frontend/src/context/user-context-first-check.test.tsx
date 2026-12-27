import { tab } from "@/test/fixtures/user-context-mocks";
import { screen, waitFor } from "@testing-library/react";
import { QueryClient } from "@tanstack/react-query";
import { http, HttpResponse } from "msw/http";
import { describe, expect, it } from "vitest";

import { UserProvider, useUser } from "@/context/user-context";
import { USER_QUERY_KEYS } from "@/lib/api/users/keys";
import { expectSignInReturn } from "@/lib/auth/account/expected-account";
import { setCacheIdentity } from "@/lib/offline/cache/cache-identity";
import { isUnverifiedSession } from "@/lib/offline/queue/sending/unverified-session";
import { storedUser } from "@/test/fixtures/stored-user";
import { server } from "@/test/msw-server";
import { renderWithProviders } from "@/test/render";

const PROFILE = {
  ...storedUser,
  id: "user-a",
  pinnedStores: [],
  pinnedPlaces: [],
};

function Probe() {
  const { accountUser, isSignedOut } = useUser();
  const screenName = isSignedOut ? "sign-in screen" : "loading";

  return <p>{accountUser ? `data of ${accountUser.username}` : screenName}</p>;
}

function renderDuringFirstCheck() {
  tab.isPending = true;
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  queryClient.setQueryData(USER_QUERY_KEYS.me, PROFILE);
  server.use(http.get("*/api/users/me", () => HttpResponse.json(PROFILE)));

  const ui = () => (
    <UserProvider>
      <Probe />
    </UserProvider>
  );
  const { rerender } = renderWithProviders(ui(), { queryClient });

  return function finishCheck(userId: string | null) {
    Object.assign(tab, { isPending: false, userId });
    rerender(ui());
  };
}

describe("UserProvider during the first session check", () => {
  it("shows the remembered account's saved data, but sends nothing directly until checked", async () => {
    setCacheIdentity("user-a");
    const finishCheck = renderDuringFirstCheck();

    expect(screen.getByText("data of ana")).toBeInTheDocument();
    expect(isUnverifiedSession()).toBe(true);

    finishCheck("user-a");

    await waitFor(() => expect(isUnverifiedSession()).toBe(false));
    expect(screen.getByText("data of ana")).toBeInTheDocument();
  });

  it("moves to the sign-in screen when the remembered sign-in has expired", async () => {
    setCacheIdentity("user-a");
    const finishCheck = renderDuringFirstCheck();

    finishCheck(null);

    expect(await screen.findByText("sign-in screen")).toBeInTheDocument();
  });

  it("opens on the sign-in screen when the device remembers nobody", () => {
    renderDuringFirstCheck();

    expect(screen.getByText("sign-in screen")).toBeInTheDocument();
  });

  it("shows loading after Google, and the sign-in screen if that sign-in was abandoned", async () => {
    expectSignInReturn();
    const finishCheck = renderDuringFirstCheck();
    expect(screen.getByText("loading")).toBeInTheDocument();

    finishCheck(null);

    expect(await screen.findByText("sign-in screen")).toBeInTheDocument();
  });
});
