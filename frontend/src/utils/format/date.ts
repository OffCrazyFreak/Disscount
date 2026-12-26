import { formatLocale } from "@/i18n/formatting";

export const MILLISECONDS_PER_DAY = 1000 * 60 * 60 * 24;

// A date and time carrying neither "Z" nor a numeric offset.
const ZONELESS_DATE_TIME =
  /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2})?(\.\d+)?$/;

/** LocalDateTime is stamped in UTC with no zone, but JS reads it as local, shifting by the reader's offset. */
export function parseServerDate(value: string | number | Date): Date {
  if (typeof value !== "string") return new Date(value);

  return new Date(ZONELESS_DATE_TIME.test(value) ? `${value}Z` : value);
}

const relativeTimeFormatters = new Map<string, Intl.RelativeTimeFormat>();

function getRelativeTimeFormatter(locale: string) {
  let formatter = relativeTimeFormatters.get(locale);

  if (!formatter) {
    formatter = new Intl.RelativeTimeFormat(formatLocale(locale), {
      numeric: "auto",
    });
    relativeTimeFormatters.set(locale, formatter);
  }

  return formatter;
}

const DIVISIONS: { amount: number; unit: Intl.RelativeTimeFormatUnit }[] = [
  { amount: 60, unit: "seconds" },
  { amount: 60, unit: "minutes" },
  { amount: 24, unit: "hours" },
  { amount: 7, unit: "days" },
  { amount: 4.34524, unit: "weeks" },
  { amount: 12, unit: "months" },
];

/** Of a past moment, a Date or epoch millis; one newer than a clock that ticks each minute reads as now. */
export function formatRelativeTime(
  date: Date | number,
  now: Date,
  locale: string,
): string {
  const timestamp = typeof date === "number" ? date : date.getTime();
  // Seconds, negative for the past.
  let duration = Math.min(timestamp - now.getTime(), 0) / 1000;

  const formatter = getRelativeTimeFormatter(locale);

  for (const division of DIVISIONS) {
    if (Math.abs(duration) < division.amount) {
      return formatter.format(Math.round(duration), division.unit);
    }
    duration /= division.amount;
  }

  return formatter.format(Math.round(duration), "years");
}
