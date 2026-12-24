import type { AppLocale } from "@/i18n/locales";

type Names = Record<string, string | undefined>;

export interface ICategoryNames {
  aisles: Names;
  types: Names;
}

/** Loaded only where a search names its filters, so no other page carries the 294 product type names. */
export async function loadCategoryNames(
  locale: AppLocale,
): Promise<ICategoryNames> {
  const [aisles, categories] = await Promise.all([
    import(`./messages/${locale}/aisles.json`),
    import(`./messages/${locale}/categories.json`),
  ]);

  return { aisles: aisles.default, types: categories.default.types };
}
