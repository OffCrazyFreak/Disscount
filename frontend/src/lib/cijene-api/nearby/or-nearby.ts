import type { QueryFunctionContext, QueryKey } from "@tanstack/react-query";

import { isOffline } from "@/lib/api/query-client-defaults";
import { isNetworkFailure } from "@/lib/offline/writes/is-network-failure";

// In a shop the phone often counts as connected while nothing gets through.
const SLOW_AFTER_MS = 4_000;

type Client = QueryFunctionContext["client"];

const SLOW = Symbol("slow");

function after(ms: number): Promise<typeof SLOW> {
  return new Promise((resolve) => setTimeout(() => resolve(SLOW), ms));
}

/** The online answer, or the phone's own when nothing gets through in time; a late online one still replaces it. */
export async function orNearby<T>(
  { client, queryKey }: { client: Client; queryKey: QueryKey },
  askOnline: () => Promise<T>,
  askFiles: () => Promise<T | null>,
): Promise<T> {
  if (isOffline()) return (await askFiles()) ?? askOnline();

  const online = askOnline();

  try {
    const first = await Promise.race([online, after(SLOW_AFTER_MS)]);
    if (first !== SLOW) return first as T;
  } catch (error) {
    const nearby = isNetworkFailure(error) ? await askFiles() : null;
    if (nearby) return nearby;

    throw error;
  }

  const nearby = await askFiles();
  if (!nearby) return online;

  online.then(
    (answer) => client.setQueryData(queryKey, answer),
    () => undefined,
  );

  return nearby;
}
