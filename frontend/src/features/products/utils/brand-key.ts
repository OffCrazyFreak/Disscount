/** Case alone, as the backend compares brands, since "Kraš" and "Kras" are two brands. */
export function brandKey(brand: string): string {
  return brand.toLowerCase();
}
