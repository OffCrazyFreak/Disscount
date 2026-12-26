import type { getTranslations } from "next-intl/server";

import type aisles from "@/i18n/messages/hr/aisles.json";
import type categories from "@/i18n/messages/hr/categories.json";
import type { CategoryType } from "@/lib/api/types";

type CategoriesTranslator = Awaited<
  ReturnType<typeof getTranslations<"categories">>
>;

type AislesTranslator = Awaited<ReturnType<typeof getTranslations<"aisles">>>;

type TypeKey = `types.${keyof typeof categories.types}`;
type AisleKey = keyof typeof aisles;

function ownName(category: CategoryType, locale: string): string {
  return locale === "hr" ? category.nameHr : category.nameEn;
}

// The casts are checked at runtime by t.has, since ids come from the backend.
/** An aisle or type the taxonomy adds before its translations ship shows the taxonomy's own name. */
export function aisleName(
  t: AislesTranslator,
  aisle: CategoryType,
  locale: string,
): string {
  const key = aisle.id as AisleKey;

  return t.has(key) ? t(key) : ownName(aisle, locale);
}

export function typeName(
  t: CategoriesTranslator,
  type: CategoryType,
  locale: string,
): string {
  const key = `types.${type.id}` as TypeKey;

  return t.has(key) ? t(key) : ownName(type, locale);
}
