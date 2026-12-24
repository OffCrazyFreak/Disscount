/** Tells an open page that a push was tapped, so it opens the bell without loading again. */
export const PUSH_OPENED_MESSAGE = { type: "push-opened" } as const;

/** Asks the running service worker whether it can show a push; one from before push never answers. */
export const CAN_SHOW_PUSH_MESSAGE = { type: "can-show-push" } as const;

export function isWorkerMessage(
  data: unknown,
  message: { type: string },
): boolean {
  return (
    typeof data === "object" &&
    data !== null &&
    (data as { type?: unknown }).type === message.type
  );
}
