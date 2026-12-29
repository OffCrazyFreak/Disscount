import { Suspense } from "react";
import { preload } from "react-dom";
import type { Metadata, ResolvingMetadata } from "next";
import { withSharePreview } from "@/utils/seo/share-metadata";
import { getTranslations } from "next-intl/server";

import MapClient from "@/features/map/components/map-client";
import { MAP_STYLE_URL } from "@/features/map/utils/canvas/map-style";
import { pageMetadata } from "@/i18n/alternates";

// A page built ahead would hold only the loading state, because the map reads its filters from the address.
export const dynamic = "force-dynamic";

export async function generateMetadata(
  _props: PageProps<"/[locale]/map">,
  parent: ResolvingMetadata,
): Promise<Metadata> {
  return withSharePreview(await pageMetadata("map", "/map"), parent);
}

export default async function MapPage() {
  const t = await getTranslations("map");
  preload(MAP_STYLE_URL, { as: "fetch", crossOrigin: "anonymous" });

  return (
    <>
      <h1 className="sr-only">{t("heading")}</h1>

      <Suspense fallback={null}>
        <MapClient />
      </Suspense>
    </>
  );
}
