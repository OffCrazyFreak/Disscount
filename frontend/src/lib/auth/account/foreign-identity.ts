import "server-only";

import type { GenericEndpointContext } from "better-auth";

import { readVerificationToken } from "@/lib/auth/email/verification-token";

interface ILinkedAccount {
  userId: string;
  providerId: string;
  idToken?: string | null;
}

/** better-auth compares with the address from when the link was started, so one changed since then slips through. */
export async function isForeignIdentity(
  { userId, providerId, idToken }: ILinkedAccount,
  ctx: GenericEndpointContext | null | undefined,
): Promise<boolean> {
  if (providerId === "credential" || !idToken || !ctx) return false;

  const owner = await ctx.context.internalAdapter.findUserById(userId);
  const { email } = readVerificationToken(idToken);

  return !!owner && email?.toLowerCase() !== owner.email.toLowerCase();
}
