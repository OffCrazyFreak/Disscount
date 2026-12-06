import { act } from "@testing-library/react";
import { toast } from "sonner";
import { describe, expect, it, vi } from "vitest";

import { useShoppingListMutations } from "@/features/shopping-lists/detail/hooks/use-shopping-list-mutations";
import { renderHookWithProviders } from "@/test/render";

const push = vi.fn();
const deleteList = vi.fn();

vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock("@/i18n/navigation", () => ({
  useRouter: () => ({ push, replace: vi.fn() }),
}));
vi.mock("@/lib/offline/list-queue/list-changes", () => ({
  listChanges: () => ({ deleteList }),
}));

const LIST_ID = "5b0e6c1a-7d2f-4e8a-9c3b-1f4d6a8e2c70";

describe("useShoppingListMutations", () => {
  it("leaves the list as soon as its delete is queued", async () => {
    deleteList.mockResolvedValue(undefined);
    const { result } = renderHookWithProviders(() =>
      useShoppingListMutations(LIST_ID),
    );

    await act(() => result.current.confirmDelete());

    expect(deleteList).toHaveBeenCalledWith(LIST_ID);
    expect(push).toHaveBeenCalledWith("/shopping-lists");
    expect(toast.success).toHaveBeenCalled();
  });

  it("stays and says so when the device cannot store the delete", async () => {
    deleteList.mockRejectedValue(new Error("storage blocked"));
    push.mockClear();
    const { result } = renderHookWithProviders(() =>
      useShoppingListMutations(LIST_ID),
    );

    await act(() => result.current.confirmDelete());

    expect(push).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalled();
  });
});
