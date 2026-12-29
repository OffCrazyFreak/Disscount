import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import CardPhotoThumb from "@/features/digital-cards/components/view/card-photo-thumb";
import { renderWithProviders } from "@/test/render";

const photo = vi.hoisted(() => ({ fetch: vi.fn() }));

vi.mock("@/lib/api/digital-cards/photo-queries", () => ({
  fetchCardPhotoBlob: photo.fetch,
}));
vi.mock("@/lib/offline/card-photos/card-photo-store", async (original) => ({
  ...(await original<
    typeof import("@/lib/offline/card-photos/card-photo-store")
  >()),
  readPhoto: async () => undefined,
  writePhoto: async () => undefined,
}));

afterEach(() => vi.restoreAllMocks());

describe("CardPhotoThumb", () => {
  it("says a photo did not load and shows it after another try", async () => {
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:photo");
    vi.spyOn(URL, "revokeObjectURL").mockReturnValue(undefined);
    photo.fetch
      .mockRejectedValueOnce(new Error("down"))
      .mockResolvedValueOnce(new Blob());

    renderWithProviders(
      <CardPhotoThumb
        cardId="card-1"
        photo={{ slot: "front", sha256: "abc" }}
      />,
    );
    await userEvent.click(
      await screen.findByRole("button", { name: "Pokušaj ponovno" }),
    );

    expect(await screen.findByRole("img")).toBeInTheDocument();
  });
});
