import { act, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw/http";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  useCopyShoppingList,
  useGetShoppingListById,
} from "@/lib/api/shopping-lists/hooks";
import type { ShoppingListDto } from "@/lib/api/types";
import { setCacheIdentity } from "@/lib/offline/cache/cache-identity";
import {
  forgetGuestList,
  rememberGuestList,
} from "@/lib/offline/guest-lists/guest-list-store";
import { server } from "@/test/msw-server";
import { renderHookWithProviders } from "@/test/render";

vi.mock("@/lib/offline/guest-lists/guest-list-store", () => ({
  rememberGuestList: vi.fn(async () => undefined),
  forgetGuestList: vi.fn(async () => undefined),
}));

const LIST_ID = "5b0e6c1a-7d2f-4e8a-9c3b-1f4d6a8e2c70";

const sharedList: ShoppingListDto = {
  id: LIST_ID,
  title: "Tjedna kupnja",
  ownerId: null,
  linkAccess: null,
  myAccess: "VIEW",
  aisleOrder: null,
  updatedAt: "2026-11-01T10:00:00",
  createdAt: "2026-11-01T09:00:00",
  items: [],
};

function answerWith(response: () => Response) {
  server.use(http.get(`*/api/shopping-lists/${LIST_ID}`, response));
}

beforeEach(() => {
  vi.mocked(rememberGuestList).mockClear();
  vi.mocked(forgetGuestList).mockClear();
});

describe("a shared list opened without an account", () => {
  it("is saved on the device for offline use", async () => {
    answerWith(() => HttpResponse.json(sharedList));
    setCacheIdentity(null);

    const { result } = renderHookWithProviders(() =>
      useGetShoppingListById(LIST_ID),
    );

    await waitFor(() => expect(result.current.data).toEqual(sharedList));
    expect(rememberGuestList).toHaveBeenCalledWith(sharedList);
  });

  it("is not saved as a guest list when an account opens it", async () => {
    answerWith(() => HttpResponse.json(sharedList));
    setCacheIdentity("account-a");

    const { result } = renderHookWithProviders(() =>
      useGetShoppingListById(LIST_ID),
    );

    await waitFor(() => expect(result.current.data).toEqual(sharedList));
    expect(rememberGuestList).not.toHaveBeenCalled();
    setCacheIdentity(null);
  });

  it("is forgotten once the owner stops sharing it", async () => {
    answerWith(() =>
      HttpResponse.json(
        { type: "about:blank", title: "Not Found", status: 404 },
        {
          status: 404,
          headers: { "Content-Type": "application/problem+json" },
        },
      ),
    );
    setCacheIdentity(null);

    const { result } = renderHookWithProviders(() =>
      useGetShoppingListById(LIST_ID),
    );

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(forgetGuestList).toHaveBeenCalledWith(LIST_ID);
  });

  it("is forgotten once copied into the account", async () => {
    server.use(
      http.post(`*/api/shopping-lists/${LIST_ID}/copy`, () =>
        HttpResponse.json({ ...sharedList, id: "copy", myAccess: "OWNER" }),
      ),
    );
    setCacheIdentity("account-a");

    const { result } = renderHookWithProviders(() => useCopyShoppingList());
    await act(() =>
      result.current.mutateAsync({
        id: LIST_ID,
        data: {
          title: "Moja kupnja",
          includeItems: true,
          includeProgress: false,
          includeSharing: false,
        },
      }),
    );

    expect(forgetGuestList).toHaveBeenCalledWith(LIST_ID);
    setCacheIdentity(null);
  });
});
