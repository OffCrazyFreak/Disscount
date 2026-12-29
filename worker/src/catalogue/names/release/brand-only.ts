// The model travels through both release files and published names, including on a second export.
export const BRAND_ONLY_PREFIX = "brand-only:";

export function conflictingLabel(original: string, brand: string) {
  return `EXISTS (SELECT FROM catalogue.brand_label b
    WHERE b.brand = ${original} OR (b.brand = ${brand} AND b.label IS DISTINCT FROM ${brand}))`;
}

// A later label can disqualify the published winner after the view has ranked it above an earlier title.
export const CURRENT_NAMES = `(
  SELECT w.product_key, w.original_name, w.original_brand, w.source_hash,
         CASE WHEN blocked THEN prior.load_id ELSE w.batch_id END AS batch_id,
         CASE WHEN blocked THEN prior.name ELSE w.name END AS name,
         CASE WHEN blocked THEN prior.brand ELSE w.brand END AS brand,
         CASE WHEN blocked THEN prior.model ELSE w.model END AS model
  FROM catalogue.current_product_name w
  CROSS JOIN LATERAL (
    SELECT w.reason = 'published' AND starts_with(w.model, '${BRAND_ONLY_PREFIX}')
      AND ${conflictingLabel("w.original_brand", "w.brand")} AS blocked OFFSET 0
  ) eligibility
  LEFT JOIN LATERAL (
    SELECT p.load_id, p.name, p.brand, p.model
    FROM catalogue.published_name p
    WHERE blocked AND p.product_key = w.product_key AND p.source_hash = w.source_hash
      AND p.original_name = w.original_name AND p.original_brand IS NOT DISTINCT FROM w.original_brand
      AND p.name IS NOT NULL AND (NOT starts_with(p.model, '${BRAND_ONLY_PREFIX}')
           OR NOT ${conflictingLabel("p.original_brand", "p.brand")})
    ORDER BY p.published_at DESC, p.load_id DESC LIMIT 1
  ) prior ON true
  WHERE NOT blocked OR prior.load_id IS NOT NULL)`;
