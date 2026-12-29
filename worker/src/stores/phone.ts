// Croatian numbers run 8 or 9 digits after the country code (01 234 5678, 091 234 5678, 051 505 170).
const NATIONAL_DIGITS = /^[1-9]\d{7,8}$/;

/** A chain's spelling ("+385/51/505-170", "044 494 168") as the E.164 form cijene.dev used, or null when it is not one. */
export function normalizeCroatianPhone(
  raw: string | null | undefined,
): string | null {
  const digits = (raw ?? "").replace(/\D/g, "");
  const national = digits.startsWith("385")
    ? digits.slice(3)
    : digits.startsWith("0")
      ? digits.slice(1)
      : null;

  return national && NATIONAL_DIGITS.test(national) ? `+385${national}` : null;
}
