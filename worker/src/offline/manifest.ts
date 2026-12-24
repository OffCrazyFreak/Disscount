/** A file's name, taken from its unpacked content, and its size as downloaded. */
export type FileEntry = [name: string, bytes: number];

export interface ISquareFiles {
  prices: FileEntry;
  /** What turns the last day's price file, named here, into this one */
  change: { from: string; file: FileEntry } | null;
  names: FileEntry | null;
}

export interface IManifest {
  form: number;
  /** Which numbering of products the files use; another one means every kept file is worthless */
  ids: string;
  /** The archive version the prices come from */
  version: string;
  writtenAt: string;
  names: {
    /** Written once a week, since a new set costs every phone the whole download */
    writtenAt: string;
    /** Products sold in many squares, one file for the whole country */
    shared: FileEntry;
    /** Products that came since, for the whole country */
    recent: FileEntry | null;
  };
  squares: Record<string, ISquareFiles>;
}
