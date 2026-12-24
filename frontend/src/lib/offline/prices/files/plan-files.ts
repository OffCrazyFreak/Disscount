import type {
  FileEntry,
  OfflineManifest,
} from "@/lib/offline/prices/files/manifest";

// About ten towns; the rest wait until fewer are pinned.
const LIMIT_BYTES = 40_000_000;

export interface IFilePlan {
  prices: string[];
  /** By price file: the last day's file and the one that turns it into this one */
  changes: Map<string, { from: string; file: string }>;
  names: string[];
  squares: string[];
  /** Squares that did not fit */
  leftOut: string[];
  bytes: number;
}

/** What the phone should hold, the first squares first, up to the limit. */
export function planFiles(
  manifest: OfflineManifest,
  wanted: string[],
): IFilePlan {
  const sizes = new Map<string, number>();
  const plan: IFilePlan = {
    prices: [],
    changes: new Map(),
    names: [],
    squares: [],
    leftOut: [],
    bytes: 0,
  };

  function newBytes(entries: FileEntry[]) {
    return entries.reduce(
      (sum, [name, bytes]) => sum + (sizes.has(name) ? 0 : bytes),
      0,
    );
  }

  function take(entries: FileEntry[]) {
    plan.bytes += newBytes(entries);
    for (const [name, bytes] of entries) sizes.set(name, bytes);
  }

  // The recent ones first, since a barcode that moved to another product is named anew there.
  const forEveryone = [manifest.names.recent, manifest.names.shared].flatMap(
    (entry) => (entry ? [entry] : []),
  );
  take(forEveryone);
  plan.names.push(...forEveryone.map(([name]) => name));

  for (const square of wanted) {
    const files = manifest.squares[square];
    // A square with no store has no files.
    if (!files) continue;

    const entries = files.names ? [files.prices, files.names] : [files.prices];

    if (plan.bytes + newBytes(entries) > LIMIT_BYTES) {
      plan.leftOut.push(square);
      continue;
    }

    take(entries);
    plan.squares.push(square);
    plan.prices.push(files.prices[0]);
    if (files.change) {
      plan.changes.set(files.prices[0], {
        from: files.change.from,
        file: files.change.file[0],
      });
    }
    if (files.names) plan.names.push(files.names[0]);
  }

  return plan;
}
