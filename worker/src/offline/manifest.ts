/** A file's name, taken from its unpacked content, and its size as downloaded. */
export type FileEntry = [name: string, bytes: number];

export interface ISquareFiles {
  prices: FileEntry;
  names: FileEntry | null;
}

export interface IManifest {
  form: number;
  /** Which numbering of products the files use; another one means every kept file is worthless */
  ids: string;
  /** The archive version the prices come from */
  version: string;
  writtenAt: string;
  /** The names of products sold in many squares, one file for the whole country */
  names: FileEntry;
  squares: Record<string, ISquareFiles>;
}
