import { isAxiosError } from "axios";

import { parseProblem } from "@/lib/api/problem-details";
import { isNetworkFailure } from "@/lib/offline/writes/is-network-failure";

/** Resending can never succeed for these, so the queued entry is dropped. */
const PERMANENT_STATUSES = new Set([400, 404, 409, 413, 422]);

// Photo storage is switched off for the deployment, so resending cannot succeed.
const PHOTOS_UNAVAILABLE_CODE = "error.cardPhoto.unavailable";

/** "keep" stops the replay and stays queued; unknown statuses keep too, so no answer loses a photo. */
export function failureAction(error: unknown): "keep" | "drop" {
  if (isNetworkFailure(error)) return "keep";

  const status = httpStatus(error);
  if (status === 503 && parseProblem(error)?.code === PHOTOS_UNAVAILABLE_CODE) {
    return "drop";
  }

  return status !== undefined && PERMANENT_STATUSES.has(status)
    ? "drop"
    : "keep";
}

/** The HTTP status itself, since a 404 from a proxy carries no Problem Details body. */
export function httpStatus(error: unknown): number | undefined {
  return isAxiosError(error) ? error.response?.status : undefined;
}
