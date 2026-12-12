import { getLocale, getTranslations } from "next-intl/server";

import type { ICategoryPriceFacts } from "@/app/[locale]/categories/utils/category-price-facts";
import { getChainLabel } from "@/utils/format/labels";
import { formatPrice } from "@/utils/price/price";

interface ICategoryIntroProps {
  productCount: number;
  /** Null when no shown product has a price, so the intro states the count alone. */
  facts: ICategoryPriceFacts | null;
}

export default async function CategoryIntro({
  productCount,
  facts,
}: ICategoryIntroProps) {
  const t = await getTranslations("categories");
  const locale = await getLocale();

  return (
    <p className="text-muted-foreground text-pretty">
      {t("intro.count", { count: productCount })}

      {facts && (
        <>
          {" "}
          {t("intro.prices", {
            chains: facts.chainCount,
            low: formatPrice(facts.lowAverage, locale),
            high: formatPrice(facts.highAverage, locale),
          })}{" "}
          {t("intro.cheapest", {
            chain: getChainLabel(facts.cheapest.chain),
            wins: facts.cheapest.wins,
            priced: facts.priced,
          })}
        </>
      )}
    </p>
  );
}
