const zagrebDate = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Zagreb",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

// Business dates are Europe/Zagreb calendar days, written YYYY-MM-DD.
export function toZagrebDate(instant: Date): string {
  return zagrebDate.format(instant);
}

export function previousDate(date: string): string {
  const day = new Date(`${date}T12:00:00Z`);
  day.setUTCDate(day.getUTCDate() - 1);

  return day.toISOString().slice(0, 10);
}
