import { fetchText } from "../http.js";
import type { ILookupAddress } from "../store-location-types.js";

export const STRIDON_STORE_FINDER =
  "https://stridon.hr/hr/distribucija/maloprodaja-4";

// The page spells Croatian letters as named entities and writes č as ĉ ("Oriovĉanina").
const ENTITIES: Record<string, string> = {
  nbsp: " ",
  amp: "&",
  quot: '"',
  scaron: "š",
  Scaron: "Š",
  zcaron: "ž",
  Zcaron: "Ž",
  ccaron: "č",
  Ccaron: "Č",
  cacute: "ć",
  Cacute: "Ć",
  dstrok: "đ",
  Dstrok: "Đ",
};

function cellText(html: string): string {
  return html
    .replace(/<[^>]*>/g, " ")
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCodePoint(+code))
    .replace(/&#x([0-9a-f]+);/gi, (_, code: string) =>
      String.fromCodePoint(parseInt(code, 16)),
    )
    .replace(/&(\w+);/g, (whole, name: string) => ENTITIES[name] ?? whole)
    .replace(/ĉ/g, "č")
    .replace(/Ĉ/g, "Č")
    .replace(/\s+/g, " ")
    .trim();
}

interface IStridonStore extends ILookupAddress {
  code: string;
  workdays: string;
  saturday: string;
}

/** No coordinates, but addresses are spelled out; the table's "Prod. 10" is cijene-api's "Prod.10". */
export async function fetchStridonStores(
  signal: AbortSignal,
): Promise<IStridonStore[]> {
  const html = await fetchText(STRIDON_STORE_FINDER, signal);
  const stores = new Map<string, IStridonStore>();

  for (const [, row = ""] of html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)) {
    const cells = [...row.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map(
      ([, cell = ""]) => cellText(cell),
    );
    const code = /^Prod\.\s*\d+$/.test(cells[0] ?? "")
      ? cells[0]!.replace(/\s+/g, "")
      : null;
    // "10410 Velika Gorica"
    const place = /^\d{5}\s+(.+)$/.exec(cells[2] ?? "");

    if (!code || !place || !cells[3]) continue;

    stores.set(code, {
      code,
      address: cells[3]!,
      city: place[1]!,
      workdays: cells[5] ?? "",
      saturday: cells[6] ?? "",
    });
  }

  if (stores.size === 0) throw new Error("Stridon page has no store table");

  return [...stores.values()];
}

export async function fetchStridonAddresses(
  signal: AbortSignal,
): Promise<Map<string, ILookupAddress>> {
  return new Map(
    (await fetchStridonStores(signal)).map(({ code, address, city }) => [
      code,
      { address, city },
    ]),
  );
}
