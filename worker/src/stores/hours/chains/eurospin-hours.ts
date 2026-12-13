import type { IParsedHours } from "../hours-source-types.js";
import { weekFromLabelled } from "../parse/hours-text.js";
import { labelledLines } from "../parse/labelled-lines.js";

export function parseEurospinHours(content: string): IParsedHours | undefined {
  const table = /timetables_container'?"?>([\s\S]*?)<\/div>/.exec(content)?.[1];
  const lines = table ? labelledLines(table) : [];

  return lines.length
    ? { weekly: weekFromLabelled(lines), dated: [] }
    : undefined;
}
