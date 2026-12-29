"use client";

import { createContext, type ReactNode, useContext } from "react";

import type { StoreHoursDto } from "@/lib/api/schemas";
import type { OpeningStatus } from "@/lib/store-hours/status/opening-status";
import {
  type IStoreHoursNow,
  openingOf,
} from "@/lib/store-hours/status/store-opening";

const StoreHoursContext = createContext<IStoreHoursNow | null>(null);
const StoreHoursRetryContext = createContext<(() => void) | undefined>(
  undefined,
);

interface IStoreHoursProviderProps {
  /** From `useStoreHoursNow`, read once per page. */
  hours: IStoreHoursNow | null;
  /** Set only when the hours did not load. */
  onRetry?: () => void;
  children: ReactNode;
}

/** One fetch and one clock for every row on a page, so no two badges disagree. */
export default function StoreHoursProvider({
  hours,
  onRetry,
  children,
}: IStoreHoursProviderProps) {
  return (
    <StoreHoursRetryContext value={onRetry}>
      <StoreHoursContext value={hours}>{children}</StoreHoursContext>
    </StoreHoursRetryContext>
  );
}

/** Undefined unless the hours did not load. */
export function useStoreHoursRetry() {
  return useContext(StoreHoursRetryContext);
}

export interface IStoreOpening {
  status: OpeningStatus;
  now: Date;
  /** Null when no source has hours for the store. */
  hours: StoreHoursDto | null;
  holidays: ReadonlySet<string>;
}

export function useStoreOpening(key: string): IStoreOpening | null {
  const hours = useContext(StoreHoursContext);

  if (!hours) return null;

  return {
    status: openingOf(key, hours),
    now: hours.now,
    hours: hours.data.stores[key] ?? null,
    holidays: hours.holidays,
  };
}
