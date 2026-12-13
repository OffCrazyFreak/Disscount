import type { ILookupAddress } from "@/lib/store-locations/store-location-types";

/** A store the hours sync matches against a chain's store finder records. */
export interface ISyncTarget {
  chain: string;
  code: string;
  address: string | null;
  city: string | null;
  zipcode: string | null;
  lookup?: ILookupAddress;
}
