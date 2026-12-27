// Module state, because the message that asks for the fix lives far from the settings form.
export interface IUsernameFix {
  username: string;
  message?: string;
}

let pending: IUsernameFix | null = null;
const listeners = new Set<() => void>();

function set(next: IUsernameFix | null) {
  pending = next;
  for (const listener of listeners) listener();
}

export function requestUsernameFix(username: string, message?: string) {
  set({ username, message });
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
