"use client";

import OpeningStatusBadge from "@/components/custom/store-hours/opening-status-badge";
import { useStoreOpening } from "@/components/custom/store-hours/store-hours-context";

interface IStoreOpeningBadgeProps {
  /** `chain:code`, as `toStoreKey` builds it. */
  storeKey: string;
  id?: string;
  /** Leaves out the badge where hours are unconfirmed, which in a long price list is noise. */
  hidesUnconfirmed?: boolean;
}

/** Nothing until the hours load, so no badge flashes a wrong state. */
export default function StoreOpeningBadge({
  storeKey,
  id,
  hidesUnconfirmed = false,
}: IStoreOpeningBadgeProps) {
  const opening = useStoreOpening(storeKey);

  if (!opening) return null;
  if (hidesUnconfirmed && opening.status.state === "unconfirmed") return null;

  return (
    <OpeningStatusBadge status={opening.status} now={opening.now} id={id} />
  );
}
