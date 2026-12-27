import { getLocale, getTranslations } from "next-intl/server";

import { typeName } from "@/app/[locale]/categories/utils/category-names";
import IntentLink from "@/components/custom/common/links/intent-link";
import type { CategoryAisle } from "@/lib/api/types";
import { typePath } from "@/utils/links/category-links";

interface ICategoryTypeLinksProps {
  aisle: CategoryAisle;
}

/** The aisle's types that list products, as plain links crawlers follow to each type's page. */
export default async function CategoryTypeLinks({
  aisle,
}: ICategoryTypeLinksProps) {
  const t = await getTranslations("categories");
  const locale = await getLocale();
  const count = new Intl.NumberFormat(locale);
  const listed = aisle.types.filter((type) => type.products > 0);

  if (listed.length === 0) return null;

  return (
    <nav aria-labelledby="aisle-types" className="space-y-3">
      <h2 id="aisle-types" className="text-lg font-semibold">
        {t("aisle.typesHeading")}
      </h2>

      <ul className="flex flex-wrap gap-2">
        {listed.map((type) => (
          <li key={type.id}>
            <IntentLink
              href={typePath(aisle.slug, type.slug)}
              className="inline-flex items-baseline gap-1.5 rounded-full border bg-card px-3 py-1.5 text-sm font-medium shadow-sm transition-shadow hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {typeName(t, type, locale)}

              <span className="text-xs text-muted-foreground">
                {count.format(type.products)}
              </span>
            </IntentLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
