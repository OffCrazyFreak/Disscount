import type { IKnownSession } from "@/typings/local-storage";

export const TARGET_USER = "x-pingai-target-user";
export const TARGET_SESSION = "x-pingai-target-session";

export function sessionTargetHeaders(target: IKnownSession) {
  return {
    [TARGET_USER]: target.userId,
    ...(target.sessionId && { [TARGET_SESSION]: target.sessionId }),
  };
}
