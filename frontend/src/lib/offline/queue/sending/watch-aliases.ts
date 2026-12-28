import { isQueuedWriteExpired } from "@/lib/offline/writes/queued-write-expiry";

const PREFIX = "pingai-watch-alias:";
interface IAlias {
  id: string;
  savedAt: number;
}

const fallback = new Map<string, IAlias>();

function readAlias(key: string): IAlias | undefined {
  const local = fallback.get(key);
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return local;
    const value = JSON.parse(raw);
    if (
      typeof value?.id === "string" &&
      /^[a-zA-Z0-9-]+$/.test(value.id) &&
      Number.isFinite(value.savedAt)
    )
      return local && local.savedAt > value.savedAt ? local : value;
  } catch {
    return local;
  }
}

function forget(key: string) {
  fallback.delete(key);
  try {
    localStorage.removeItem(key);
  } catch {
    // Blocked storage leaves only this tab's map.
  }
}

export function forgetWatchAliases(identity: string, except = false) {
  const keys = new Set(fallback.keys());
  try {
    for (const key of Object.keys(localStorage))
      if (key.startsWith(PREFIX)) keys.add(key);
  } catch {
    // The fallback still needs purging.
  }
  for (const key of keys) {
    const alias = readAlias(key);
    if (
      key.startsWith(PREFIX + identity + ":") !== except ||
      !alias ||
      isQueuedWriteExpired(alias.savedAt)
    )
      forget(key);
  }
}

export function rememberWatch(identity: string, from: string, to: string) {
  const key = PREFIX + identity + ":" + from;
  const alias = { id: to, savedAt: Date.now() };
  try {
    localStorage.setItem(key, JSON.stringify(alias));
    fallback.delete(key);
  } catch {
    fallback.set(key, alias);
  }
}

export function keptWatchId(identity: string, original: string) {
  let id = original;
  const seen = new Set<string>();
  while (!seen.has(id)) {
    seen.add(id);
    const key = PREFIX + identity + ":" + id;
    const alias = readAlias(key);
    if (!alias) break;
    if (isQueuedWriteExpired(alias.savedAt)) {
      forget(key);
      break;
    }
    id = alias.id;
  }
  return id;
}
