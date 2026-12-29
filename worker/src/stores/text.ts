const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
};

export function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (whole, body: string) => {
    if (body[0] !== "#")
      return Object.hasOwn(ENTITIES, body) ? ENTITIES[body]! : whole;

    const code =
      body[1] === "x" || body[1] === "X"
        ? parseInt(body.slice(2), 16)
        : parseInt(body.slice(1), 10);

    // fromCodePoint throws past Unicode's last code point, which would fail a whole feed.
    return code <= 0x10ffff ? String.fromCodePoint(code) : whole;
  });
}

export function normalizeForSearch(s: string): string {
  if (!s) return "";

  return (
    s
      .normalize("NFD")
      // Not redundant: each strip removes marks the other misses (^ and ` versus U+0363 to U+036F).
      .replace(/\p{Diacritic}/gu, "")
      .replace(/[\u0300-\u036f]/g, "")
      // đ, Đ and ß have no NFD decomposition, so the strips above leave them.
      .toLowerCase()
      // After lowercasing, so a capital ẞ folds like ß.
      .replace(/đ/g, "d")
      .replace(/ß/g, "ss")
  );
}
