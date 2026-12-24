import { zagrebClock } from "../stores/hours/zagreb-clock.js";

import type { IManifest } from "./manifest.js";

// The day's first complete archive comes out at about 11; the one at 9 misses chains that publish later.
const FULL_ARCHIVE_FROM = 11 * 60;

// When no such archive came, the newest one goes out so phones are at most a day behind.
const LATEST_AT = 16 * 60;

/** At once when there are no files phones can use, else once a day, because a phone downloads what changed at most once a day too. */
export function isOfflineDue(
  now: Date,
  newest: string,
  last: Pick<IManifest, "version" | "writtenAt"> | null,
): boolean {
  if (!last) return true;
  if (last.version === newest) return false;

  const clock = zagrebClock(now);

  if (zagrebClock(new Date(last.writtenAt)).date === clock.date) return false;

  const published = zagrebClock(new Date(newest.split("|")[1]!));

  return (
    (published.date === clock.date && published.minutes >= FULL_ARCHIVE_FROM) ||
    clock.minutes >= LATEST_AT
  );
}
