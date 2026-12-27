import type { Inventory, Seen } from "./inventory.js";

const QUIET_MS = 3 * 24 * 60 * 60 * 1000;

function fileOf(part: string): string {
  return part.split(": ", 1)[0]!;
}

/**
 * A chain without one of its files keeps the parts seen before for three days, because single days without a file
 * happen; a file several chains had and none has now is news at once.
 */
export function withMissingFiles(
  seen: Seen,
  current: Inventory,
  now: Date,
): Pick<Seen, "parts" | "missingSince"> {
  function isGoneEverywhere(file: string) {
    const owners = Object.keys(seen.parts).filter((chain) =>
      seen.parts[chain]!.includes(file),
    );

    // A chain that was not read today says nothing about its files.
    return (
      owners.length > 1 &&
      owners.every(
        (chain) =>
          Object.hasOwn(current, chain) && !current[chain]!.includes(file),
      )
    );
  }

  const parts: Inventory = {};
  // A chain missing altogether keeps its dates, as it keeps its parts.
  const missingSince = Object.fromEntries(
    Object.entries(seen.missingSince).filter(
      ([key]) => !Object.hasOwn(current, key.split("/", 1)[0]!),
    ),
  );

  for (const [chain, chainToday] of Object.entries(current)) {
    const before = Object.hasOwn(seen.parts, chain) ? seen.parts[chain]! : [];

    const kept = before.filter((part) => {
      const file = fileOf(part);
      if (chainToday.includes(file) || isGoneEverywhere(file)) return false;

      const key = `${chain}/${file}`;
      const since = seen.missingSince[key] ?? now.toISOString();
      if (now.getTime() - Date.parse(since) >= QUIET_MS) return false;

      missingSince[key] = since;
      return true;
    });

    parts[chain] = [...chainToday, ...kept];
  }

  return { parts, missingSince };
}
