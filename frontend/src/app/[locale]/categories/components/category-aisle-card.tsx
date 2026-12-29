import { getLocale, getTranslations } from "next-intl/server";

import {
  aisleName,
  typeName,
} from "@/app/[locale]/categories/utils/category-names";
import IntentLink from "@/components/custom/common/links/intent-link";
import type { CategoryAisle } from "@/lib/api/types";
import { aislePath, typePath } from "@/utils/links/category-links";

// Enough to show what an aisle holds while the index stays a few screens tall (owner, 2026-12-12).
const TYPES_SHOWN = 6;

interface ICategoryAisleCardProps {
  aisle: CategoryAisle;
}

/** One aisle on the index: its name and count, its biggest types, and the way to the rest. */
export default async function CategoryAisleCard({
  aisle,
}: ICategoryAisleCardProps) {
  const t = await getTranslations("categories");
  const tAisles = await getTranslations("aisles");
  const locale = await getLocale();
  const listed = aisle.types.filter((type) => type.products > 0);
  const biggest = [...listed]
    .sort((a, b) => b.products - a.products)
    .slice(0, TYPES_SHOWN);

  return (
    <section className="flex h-full flex-col gap-3 rounded-xl border bg-card px-4 py-3 shadow-sm">
      <h2 className="font-semibold">
        <IntentLink
          href={aislePath(aisle.slug)}
          className="hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {aisleName(tAisles, aisle, locale)}
        </IntentLink>{" "}
        <span className="text-sm font-normal text-muted-foreground whitespace-nowrap">
          {t("index.productCount", { count: aisle.products })}
        </span>
      </h2>

      <ul className="flex flex-wrap gap-x-3 gap-y-1 text-sm">
        {biggest.map((type) => (
          <li key={type.id}>
            <IntentLink
              href={typePath(aisle.slug, type.slug)}
              className="text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {typeName(t, type, locale)}
            </IntentLink>
          </li>
        ))}
      </ul>

      {listed.length > biggest.length && (
        <IntentLink
          href={aislePath(aisle.slug)}
          className="mt-auto text-sm text-muted-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {t("index.allTypes", { count: listed.length })}
        </IntentLink>
      )}
    </section>
  );
}
