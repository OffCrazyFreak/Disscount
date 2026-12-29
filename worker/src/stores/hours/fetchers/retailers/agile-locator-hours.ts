import { z } from "zod";

import { fetchJson, fetchText } from "../../../http.js";
import type { IHoursRecord } from "../../hours-source-types.js";
import { parseDayText } from "../../parse/hours-text.js";

const WEEKDAYS = ["mon", "tue", "wed", "thu", "fri", "sat"];

const rowSchema = z.object({
  title: z.string(),
  street: z.string().nullish(),
  city: z.string().nullish(),
  postal_code: z.string().nullish(),
  open_hours: z.string().nullish(),
});
const scheduleSchema = z.record(z.string(), z.unknown());

function decodeSchedule(text: string) {
  try {
    const schedule = scheduleSchema.safeParse(JSON.parse(text));
    return schedule.success ? schedule.data : null;
  } catch {
    return null;
  }
}

function parseDay(value: unknown) {
  if (value === "0") return [];
  if (!Array.isArray(value) || value.length === 0) return null;

  const ranges = value.map((range) =>
    typeof range === "string" ? parseDayText(range) : null,
  );
  return ranges.some((range) => range === null)
    ? null
    : ranges.flatMap((range) => range ?? []);
}

function hoursRecord(
  raw: unknown,
  finder: string,
  branchCode: (title: string) => string | undefined,
): IHoursRecord | null {
  const row = rowSchema.safeParse(raw);
  if (!row.success || !row.data.open_hours) return null;

  const { title, street, city, postal_code: zipcode, open_hours } = row.data;
  const code = branchCode(title.trim());
  const schedule = decodeSchedule(open_hours);
  if (!code || !schedule) return null;

  const weekly = [...WEEKDAYS.map((day) => parseDay(schedule[day])), null];
  if (!weekly.some((day) => day && day.length > 0)) return null;

  // The locator's points can be misplaced. Match the published branch code only.
  return {
    code,
    address: street ?? "",
    city: city ?? undefined,
    zipcode: zipcode ?? undefined,
    hours: { weekly, dated: [] },
    pageUrl: finder,
  };
}

export async function fetchAgileLocatorHours(
  finder: string,
  branchCode: (title: string) => string | undefined,
  signal: AbortSignal,
): Promise<IHoursRecord[]> {
  const page = await fetchText(finder, signal);
  const locatorConfig = /\bASL_REMOTE\s*=\s*(\{[^\r\n]*?\})/.exec(page)?.[1];
  const nonce =
    locatorConfig && /"nonce"\s*:\s*"([a-z0-9]+)"/i.exec(locatorConfig)?.[1];
  if (!nonce)
    throw new Error("Store finder did not publish its locator request nonce");

  const payload = await fetchJson(
    new URL("/wp-admin/admin-ajax.php", finder).href,
    signal,
    {
      method: "POST",
      body: new URLSearchParams({
        action: "asl_load_stores",
        nonce,
        load_all: "1",
        layout: "0",
      }),
    },
  );
  return z
    .array(z.unknown())
    .parse(payload)
    .flatMap((row) => {
      const record = hoursRecord(row, finder, branchCode);
      return record ? [record] : [];
    });
}
