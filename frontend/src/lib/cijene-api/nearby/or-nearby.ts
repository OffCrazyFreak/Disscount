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

/** The online answer, or the phone's own when there is no connection. */
export async function orNearbyIfGone<T>(
  askOnline: () => Promise<T>,
  askFiles: () => Promise<T | null>,
): Promise<T> {
  if (isOffline()) return (await askFiles()) ?? askOnline();

  try {
    return await askOnline();
  } catch (error) {
    const nearby = isNetworkFailure(error) ? await askFiles() : null;
    if (nearby) return nearby;

    throw error;
  }
}

/** Also the phone's own when nothing gets through in time; an online answer that still comes later replaces it. */
export async function orNearby<T>(
  { client, queryKey }: { client: Client; queryKey: QueryKey },
  askOnline: () => Promise<T>,
  askFiles: () => Promise<T | null>,
): Promise<T> {
  const answer = orNearbyIfGone(askOnline, askFiles);
  const first = await Promise.race([answer, after(SLOW_AFTER_MS)]);
  if (first !== SLOW) return first as T;

  const nearby = await askFiles();
  if (!nearby) return answer;

  // It may have come while the files were read.
  const second = await Promise.race([answer, after(0)]);
  if (second !== SLOW) return second as T;

  answer.then(
    (late) => client.setQueryData(queryKey, late),
    () => undefined,
  );

  return nearby;
}
