import { existsSync } from "node:fs";
import { join } from "node:path";

import type { DuckDBConnection } from "@duckdb/node-api";

import { PRICE_CAP_CENTS } from "../import/peer-medians.js";
import { quote } from "../import/sql.js";

const INTEGER_CENTS_MAX = 2_147_483_647;
const EXAMPLES = 3;
// Every price column the import turns into cents.
const MONEY = [
  "price",
  "special_price",
  "unit_price",
  "best_price_30",
  "anchor_price",
];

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
  // Columns the check cannot run without; an older archive may lack some (special_price before about 2025-05-20).
  needs: string[];
  where: (sql: IColumnSql) => string;
}

interface IColumnSql {
  // The column as the import sees it, NUL bytes dropped, or NULL when the file lacks it.
  text: (name: string) => string;
  decimal: (name: string) => string;
}

function columnSql(columns: Set<string>): IColumnSql {
  const text = (name: string) =>
    columns.has(name)
      ? `nullif(trim(replace(r.${name}, chr(0), '')), '')`
      : "NULL";

  return {
    text,
    decimal: (name) => `TRY_CAST(${text(name)} AS DECIMAL(18, 2))`,
  };
}

// What made a day fail or a price wrong in the past: NUL bytes (KTC, 2026-06-10), prices of millions (Kaufland store
// 4130, 2026-01-03), rows whose columns shifted so a price became a product name (KTC, 2026-02-19).
const CHECKS: ICheck[] = [
  ...(["stores", "products", "prices"] as const).map((file) => ({
    file,
    kind: "nul_bytes",
    needs: [],
    where: () => "contains(r::VARCHAR, chr(0))",
  })),
  {
    file: "prices",
    kind: "price_not_a_number",
    needs: ["price"],
    where: ({ text, decimal }) =>
      MONEY.map(
        (name) => `(${text(name)} IS NOT NULL AND ${decimal(name)} IS NULL)`,
      ).join(" OR "),
  },
  {
    file: "prices",
    kind: "over_integer_cents",
    needs: ["price"],
    where: ({ decimal }) =>
      `greatest(${MONEY.map(decimal).join(", ")}) * 100 > ${INTEGER_CENTS_MAX}`,
  },
  {
    file: "prices",
    kind: "over_cap",
    needs: ["price"],
    where: ({ decimal }) =>
      `greatest(${decimal("price")}, ${decimal("special_price")}) * 100 >= ${PRICE_CAP_CENTS}`,
  },
  {
    file: "products",
    kind: "name_is_a_number",
    needs: ["name"],
    where: ({ text }) => `regexp_matches(${text("name")}, '^[0-9 .,]+$')`,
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
  // DuckDB resolves column names regardless of case, as the import's reads do.
  const columns = new Set(
    described.getRows().map((row) => String(row[0]).toLowerCase()),
  );

  if (!check.needs.every((name) => columns.has(name))) {
    return { rows: 0, examples: [] };
  }

  const matching = `FROM ${rawCsv(path)} r WHERE ${check.where(columnSql(columns))}`;
  const counted = await connection.runAndReadAll(`SELECT count(*) ${matching}`);
  const rows = Number(counted.getRows()[0]![0]);

  if (rows === 0) {
    return { rows, examples: [] };
  }

  const sampled = await connection.runAndReadAll(
    `SELECT replace(r::VARCHAR, chr(0), '\\0') ${matching} LIMIT ${EXAMPLES}`,
  );

  return { rows, examples: sampled.getRows().map((row) => String(row[0])) };
}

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
