export const CATEGORIES_PATH = "/categories";

/** Page 1 has no query, so `?page=1` and the bare URL never compete as two canonicals. */
export function withPage(path: string, page = 1): string {
  return page > 1 ? `${path}?page=${page}` : path;
}

/** Croatian slugs in every locale, as only the Croatian pages are indexed. */
export function aislePath(aisleSlug: string, page = 1): string {
  return withPage(`${CATEGORIES_PATH}/${encodeURIComponent(aisleSlug)}`, page);
}

export function typePath(
  aisleSlug: string,
  typeSlug: string,
  page = 1,
): string {
  return withPage(
    `${aislePath(aisleSlug)}/${encodeURIComponent(typeSlug)}`,
    page,
  );
}
