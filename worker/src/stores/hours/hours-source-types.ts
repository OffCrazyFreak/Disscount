import type { IStoreRow } from "../pin-repository.js";
import type { ILocatorStore } from "../store-location-types.js";

/** Equal times never occur (feeds write a closed day as `00:00-00:00`); closes before opens runs past midnight. */
export interface TimeRangeDto {
  opens: string;
  closes: string;
}

export type SundayRule = "dated" | "weekly";

export interface IDatedRanges {
  date: string;
  ranges: TimeRangeDto[];
}

export interface IParsedHours {
  /** Monday first; `null` for a day the source does not describe. */
  weekly: (TimeRangeDto[] | null)[];
  dated: IDatedRanges[];
  /** Use weekly for exempt stores. An unknown Sunday still has a null weekly slot. */
  sundays?: SundayRule;
  /** True only when the source read every announcement for the chain this run, so an absent date means withdrawn. */
  datesComplete?: boolean;
  /** Dates this branch's current calendar no longer lists. */
  withdrawnDates?: string[];
}

/** Where a store's hours came from: the chain's own site or OpenStreetMap. */
export type HoursSource = "chain" | "osm";

/** A source without coordinates (Studenac) is matched by code alone. */
export interface IHoursRecord extends Omit<ILocatorStore, "lat" | "lon"> {
  lat?: number;
  lon?: number;
  hours: IParsedHours;
}

export type HoursStoreTarget = Pick<
  IStoreRow,
  "chain" | "code" | "address" | "city" | "zipcode"
>;

export interface IHoursSource {
  chain: string;
  /** Only returns regular hours, so a dated refresh can skip the source. */
  templateOnly?: boolean;
  /** This feed publishes explicit dated exceptions on any weekday. */
  explicitDatedHours?: boolean;
  /** Keeps dated entries separate from the template so an incomplete calendar cannot erase them. */
  datedInOverlay?: boolean;
  /** Price data targets let per-store crawls skip unrelated branches. */
  fetchHours(
    signal: AbortSignal,
    codes: ReadonlySet<string>,
    stores?: readonly HoursStoreTarget[],
  ): Promise<IHoursRecord[]>;
}
