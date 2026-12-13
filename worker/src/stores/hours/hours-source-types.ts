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
}
