// A path or code inside a DuckDB or Postgres string literal.
export function quote(text: string): string {
  return `'${text.replaceAll("'", "''")}'`;
}

// The format is set, not sniffed: a quoted field after the sniffer's sample would otherwise split the row.
// NUL bytes are dropped at the read, since Postgres text cannot hold them (KTC filled its product brands with them on
// 2026-06-10) and codes must match on both sides; a field of only NUL bytes is empty.
export function readCsv(path: string): string {
  return `(SELECT nullif(replace(COLUMNS(*), chr(0), ''), '')
    FROM read_csv(${quote(path)}, header = true, all_varchar = true, delim = ',', quote = '"', escape = '"'))`;
}
