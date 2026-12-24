import { expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const getVerifiedProductImages = vi.fn();
vi.mock("@/lib/api/product-images/server", () => ({
  getVerifiedProductImages,
}));

const { findPhotos } = await import("@/lib/weekly-email/sending/find-photos");

it("takes the small photo, and knows which one needs a credit", async () => {
  const photos: Record<string, object[]> = {
    butter: [{ smallUrl: "https://img/s1", source: "OPEN_FOOD_FACTS" }],
    bread: [{ smallUrl: "https://img/s2", source: "USER_UPLOAD" }],
    salt: [],
  };
  getVerifiedProductImages.mockImplementation(async (key: string) =>
    key in photos ? { data: { images: photos[key] } } : null,
  );

  const found = await findPhotos(new Set(["butter", "bread", "salt", "slow"]));

  expect(Object.fromEntries(found)).toEqual({
    butter: { url: "https://img/s1", needsCredit: true },
    bread: { url: "https://img/s2", needsCredit: false },
  });
});
