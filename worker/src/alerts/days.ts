const DAY_MS = 24 * 60 * 60 * 1000;

function utcDay(date: string): number {
  return Date.parse(`${date}T00:00:00Z`);
}

export function daysBetween(from: string, to: string): number {
  return (utcDay(to) - utcDay(from)) / DAY_MS;
}

/** The given day and the ones before it, oldest first. */
export function lastDays(until: string, count: number): string[] {
  return Array.from({ length: count }, (_, index) =>
    new Date(utcDay(until) - (count - 1 - index) * DAY_MS)
      .toISOString()
      .slice(0, 10),
  );
}
