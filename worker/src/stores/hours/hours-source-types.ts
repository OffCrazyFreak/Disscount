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
  /** Set only when the source states the store keeps its Sunday hours every week. */
  sundays?: SundayRule;
  /** True only when the source read every announcement for the chain this run, so an absent date means withdrawn. */
  datesComplete?: boolean;
}

/** Where a store's hours came from: the chain's own site or OpenStreetMap. */
export type HoursSource = "chain" | "osm";

/** A source without coordinates (Studenac) is matched by code alone. */
export interface IHoursRecord extends Omit<ILocatorStore, "lat" | "lon"> {
  lat?: number;
  lon?: number;
  hours: IParsedHours;
}

export interface IHoursSource {
  chain: string;
  /** Only returns regular hours, so a dated refresh can skip the source. */
  templateOnly?: boolean;
  /** `codes` are the price data's store codes for the chain, so a crawl can skip the rest. */
  fetchHours(
    signal: AbortSignal,
    codes: ReadonlySet<string>,
  ): Promise<IHoursRecord[]>;
}
