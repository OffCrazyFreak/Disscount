import { tab } from "@/test/fixtures/user-context-mocks";
import { fireEvent, screen } from "@testing-library/react";
import { QueryClient } from "@tanstack/react-query";
import { http, HttpResponse } from "msw/http";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { UserProvider, useUser } from "@/context/user-context";
import { setCacheIdentity } from "@/lib/offline/cache/cache-identity";
import { server } from "@/test/msw-server";
import { renderWithProviders } from "@/test/render";
import { storedUser } from "@/test/fixtures/stored-user";

const profile = { status: 500 };

function Probe() {
  const { user, isSignedOut, hasUnverifiedAccount, recheckAccount } = useUser();

  return (
    <>
      <button onClick={() => void recheckAccount()}>try again</button>
      {isSignedOut && <p>signed out</p>}
      {hasUnverifiedAccount && <p>unverified</p>}
      {user && <p>profile {user.id}</p>}
    </>
  );
}

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  setCacheIdentity("user-a");
  tab.userId = "user-a";
  server.use(
    http.get("*/api/users/me", () =>
      profile.status === 200
        ? HttpResponse.json({
            ...storedUser,
            id: "user-a",
            pinnedStores: [],
            pinnedPlaces: [],
          })
        : HttpResponse.json({}, { status: profile.status }),
    ),
  );
});

function renderAccount(status: number) {
  profile.status = status;
  renderWithProviders(
    <UserProvider>
      <Probe />
    </UserProvider>,
    {
      queryClient: new QueryClient({
        defaultOptions: { queries: { retry: false } },
      }),
    },
  );
}

describe("UserProvider when the profile does not load", () => {
  it("does not call a signed in person signed out, and loads the profile again when asked", async () => {
    renderAccount(500);
    expect(await screen.findByText("unverified")).toBeInTheDocument();
    expect(screen.queryByText("signed out")).toBeNull();

    profile.status = 200;
    fireEvent.click(screen.getByRole("button", { name: "try again" }));

    expect(await screen.findByText("profile user-a")).toBeInTheDocument();
    expect(screen.queryByText("unverified")).toBeNull();
  });

  it("keeps an account the server refuses signed out", async () => {
    renderAccount(403);

    expect(await screen.findByText("signed out")).toBeInTheDocument();
    expect(screen.queryByText("unverified")).toBeNull();
  });
});
