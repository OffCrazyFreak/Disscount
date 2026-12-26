import { z } from "zod";

import { sanitizeCoordinates } from "../croatia-bounds.js";
import { fetchJson } from "../http.js";
import type { IResolvedLocation } from "../store-location-types.js";
import {
  geoapifyQuery,
  geoapifyResultSchema,
  pickGeoapifyResult,
} from "./geoapify-query.js";

const ENDPOINT = "https://api-eu.geoapify.com/v1/geocode/search";

const responseSchema = z.object({
  results: z.array(geoapifyResultSchema).default([]),
});

// A wrong pin is worse than none, so only the building with the right house number is accepted.
export async function geocodeWithGeoapify(
  apiKey: string,
  address: string,
  city: string | null,
  signal: AbortSignal,
): Promise<IResolvedLocation | null> {
  const { text, houseNumbers } = geoapifyQuery(address, city);

  // Without a house number no result can pass, so no request is spent.
  if (houseNumbers.length === 0) return null;

  const params = new URLSearchParams({
    text,
    filter: "countrycode:hr",
    lang: "hr",
    limit: "1",
    format: "json",
    apiKey,
  });

  const parsed = responseSchema.safeParse(
    await fetchJson(`${ENDPOINT}?${params}`, signal),
  );
  const result = parsed.success
    ? pickGeoapifyResult(parsed.data.results, houseNumbers)
    : undefined;
  const coordinates = result && sanitizeCoordinates(result.lat, result.lon);

  if (!coordinates) return null;

  return { ...coordinates, source: "geoapify", precision: "building" };
}
