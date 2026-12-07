// A path or code inside a DuckDB or Postgres string literal.
export function quote(text: string): string {
  return `'${text.replaceAll("'", "''")}'`;
}

export function readCsv(path: string): string {
  return `read_csv(${quote(path)}, header = true, all_varchar = true)`;
}
