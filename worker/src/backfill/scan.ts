import { existsSync } from "node:fs";
import { join } from "node:path";

import type { DuckDBConnection } from "@duckdb/node-api";

import { PRICE_CAP_CENTS } from "../import/peer-medians.js";
import { quote } from "../import/sql.js";

const INTEGER_CENTS_MAX = 2_147_483_647;
const EXAMPLES = 3;

export interface IScanFinding {
  chain: string;
  file: string;
  kind: string;
  rows: number;
  examples: string[];
}

interface ICheck {
  file: "stores" | "products" | "prices";
  kind: string;
  // A condition on the raw text row `r`, read with every column as text and nothing cleaned; `column` gives a column
  // as a decimal, or NULL in an older archive that lacks it (special_price before about 2025-05-20).
  where: (column: (name: string) => string) => string;
}

function decimalOf(columns: Set<string>) {
  return (name: string) =>
    columns.has(name)
      ? `TRY_CAST(nullif(trim(r.${name}), '') AS DECIMAL(18, 2))`
      : "NULL";
}

// What made a day fail or a price wrong in the past: NUL bytes (KTC, 2026-06-10), prices of millions (Kaufland store
// 4130, 2026-01-03), rows whose columns shifted so a price became a product name (KTC, 2026-02-19).
const CHECKS: ICheck[] = [
  ...(["stores", "products", "prices"] as const).map((file) => ({
    file,
    kind: "nul_bytes",
    where: () => "contains(r::VARCHAR, chr(0))",
  })),
  {
    file: "prices",
    kind: "price_not_a_number",
    where: (d) =>
      `nullif(trim(r.price), '') IS NOT NULL AND ${d("price")} IS NULL`,
  },
  {
    file: "prices",
    kind: "over_integer_cents",
    where: (d) =>
      `greatest(${d("price")}, ${d("special_price")}, ${d("unit_price")}, ${d("anchor_price")}) * 100 > ${INTEGER_CENTS_MAX}`,
  },
  {
    file: "prices",
    kind: "over_cap",
    where: (d) =>
      `greatest(${d("price")}, ${d("special_price")}) * 100 >= ${PRICE_CAP_CENTS}`,
  },
  {
    file: "products",
    kind: "name_is_a_number",
    where: () => "regexp_matches(trim(r.name), '^[0-9 .,]+$')",
  },
];

function rawCsv(path: string) {
  return `read_csv(${quote(path)}, header = true, all_varchar = true, delim = ',', quote = '"', escape = '"')`;
}

async function runCheck(
  connection: DuckDBConnection,
  path: string,
  check: ICheck,
): Promise<{ rows: number; examples: string[] }> {
  const described = await connection.runAndReadAll(
    `DESCRIBE SELECT * FROM ${rawCsv(path)}`,
  );
  const columns = new Set(described.getRows().map((row) => String(row[0])));
  const reader = await connection.runAndReadAll(
    `SELECT count(*) AS n, list(replace(r::VARCHAR, chr(0), '\\0'))[1:${EXAMPLES}] AS examples
     FROM ${rawCsv(path)} r WHERE ${check.where(decimalOf(columns))}`,
  );
  const row = reader.getRowObjectsJson()[0] as {
    n: string;
    examples: string[] | null;
  };

  return { rows: Number(row.n), examples: row.examples ?? [] };
}

// Lists the rows of one chain's files that the import would fail on, hide or keep wrongly, so a long backfill learns
// about them before it reaches their day.
export async function scanChain(
  connection: DuckDBConnection,
  csvDir: string,
  chain: string,
): Promise<IScanFinding[]> {
  const findings: IScanFinding[] = [];

  for (const check of CHECKS) {
    const path = join(csvDir, chain, `${check.file}.csv`);

    if (!existsSync(path)) {
      continue;
    }

    try {
      const { rows, examples } = await runCheck(connection, path, check);

      if (rows > 0) {
        findings.push({
          chain,
          file: check.file,
          kind: check.kind,
          rows,
          examples,
        });
      }
    } catch (error) {
      findings.push({
        chain,
        file: check.file,
        kind: "unreadable",
        rows: 0,
        examples: [String(error)],
      });
    }
  }

  return dedupeUnreadable(findings);
}

// A file DuckDB cannot read fails every check on it; one finding per file says so.
function dedupeUnreadable(findings: IScanFinding[]) {
  const seen = new Set<string>();

  return findings.filter((finding) => {
    if (finding.kind !== "unreadable") {
      return true;
    }

    const key = `${finding.chain}/${finding.file}`;
    const first = !seen.has(key);

    seen.add(key);

    return first;
  });
}
