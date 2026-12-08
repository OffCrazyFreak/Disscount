// A path or code inside a DuckDB or Postgres string literal.
export function quote(text: string): string {
  return `'${text.replaceAll("'", "''")}'`;
}

// The format is set, not sniffed: a quoted field after the sniffer's sample would otherwise split the row.
export function readCsv(path: string): string {
  return `read_csv(${quote(path)}, header = true, all_varchar = true, delim = ',', quote = '"', escape = '"')`;
}
