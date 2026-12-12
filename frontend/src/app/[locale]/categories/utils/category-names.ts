import type { getTranslations } from "next-intl/server";

import type categories from "@/i18n/messages/hr/categories.json";
import type { CategoryType } from "@/lib/api/types";

type CategoriesTranslator = Awaited<
  ReturnType<typeof getTranslations<"categories">>
>;

type NameKey =
  | `aisles.${keyof typeof categories.aisles}`
  | `types.${keyof typeof categories.types}`;

// The cast is checked at runtime by t.has, since ids come from the backend.
function translatedOrOwn(
  t: CategoriesTranslator,
  key: string,
  category: CategoryType,
  locale: string,
): string {
  if (t.has(key as NameKey)) return t(key as NameKey);

  return locale === "hr" ? category.nameHr : category.nameEn;
}

/** An aisle or type the taxonomy adds before its translations ship shows the taxonomy's own name. */
export function aisleName(
  t: CategoriesTranslator,
  aisle: CategoryType,
  locale: string,
): string {
  return translatedOrOwn(t, `aisles.${aisle.id}`, aisle, locale);
}

export function typeName(
  t: CategoriesTranslator,
  type: CategoryType,
  locale: string,
): string {
  return translatedOrOwn(t, `types.${type.id}`, type, locale);
}
