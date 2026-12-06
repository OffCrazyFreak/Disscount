import { APIError } from "better-auth/api";

import { usernameSchema } from "@/lib/api/schemas/user/auth-user";

const UPDATE_USER_PATH = "/update-user";

// Google is the only live sign-in provider; any other host would let one account make every viewer fetch its URL.
const PROVIDER_PICTURE_HOST = /^lh\d+\.googleusercontent\.com$/;

function isProviderPicture(image: unknown): boolean {
  if (image === null) return true;
  if (typeof image !== "string" || !URL.canParse(image)) return false;

  const url = new URL(image);

  return url.protocol === "https:" && PROVIDER_PICTURE_HOST.test(url.hostname);
}

function refuse(field: string): never {
  throw new APIError("BAD_REQUEST", {
    code: "PROFILE_FIELD_INVALID",
    message: `Invalid ${field}`,
  });
}

/** name and image go into the backend token and on to Spring, so /update-user keeps them to what sign-in would set. */
export function assertProfileFieldsAllowed(path: string, body: unknown) {
  if (path !== UPDATE_USER_PATH || !body || typeof body !== "object") return;

  const { name, image } = body as { name?: unknown; image?: unknown };

  if (name !== undefined && !usernameSchema.safeParse(name).success)
    refuse("name");
  if (image !== undefined && !isProviderPicture(image)) refuse("image");
}
