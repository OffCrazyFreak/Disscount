// Module state, because the message that asks for the fix lives far from the settings form.
import type { UserRequest } from "@/lib/api/schemas/user/auth-user";

export interface IUsernameFix {
  patch: UserRequest;
  message?: string;
}

let pending: IUsernameFix | null = null;
const listeners = new Set<() => void>();

function set(next: IUsernameFix | null) {
  pending = next;
  for (const listener of listeners) listener();
}

export function requestUsernameFix(patch: UserRequest, message?: string) {
  set({ patch, message });
}

export function clearUsernameFix() {
  set(null);
}

export function subscribeUsernameFix(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getUsernameFix() {
  return pending;
}

export function getNoUsernameFix() {
  return null;
}
