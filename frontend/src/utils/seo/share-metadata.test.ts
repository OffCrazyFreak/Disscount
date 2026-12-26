import type { ResolvingMetadata } from "next";
import { describe, expect, it } from "vitest";

import { withSharePreview } from "@/utils/seo/share-metadata";

const brandImage = [{ url: "https://pingai.eu/opengraph-image.png" }];

const parent = Promise.resolve({
  openGraph: { locale: "hr_HR", images: brandImage },
  twitter: { images: brandImage },
}) as unknown as ResolvingMetadata;

describe("withSharePreview", () => {
  it("shares the page's own title, description and URL with the brand image", async () => {
    const metadata = await withSharePreview(
      {
        title: "Karta trgovina",
        description: "Sve trgovine na karti.",
        alternates: { canonical: "https://pingai.eu/map" },
      },
      parent,
    );

    expect(metadata.title).toBe("Karta trgovina");
    expect(metadata.openGraph).toMatchObject({
      title: "PingAI - Karta trgovina",
      description: "Sve trgovine na karti.",
      url: "https://pingai.eu/map",
      locale: "hr_HR",
      images: brandImage,
    });
    expect(metadata.twitter).toMatchObject({
      title: "PingAI - Karta trgovina",
      images: brandImage,
    });
  });
});
