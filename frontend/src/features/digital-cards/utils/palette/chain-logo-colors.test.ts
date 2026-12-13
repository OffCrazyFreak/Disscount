import { readdirSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { describe, expect, it } from "vitest";

import { logoPaletteColor } from "./logo-color";

const LOGOS = "public/store-chains";

async function colourOf(file: string) {
  // Full size, because resampling can tip a close vote differently on another machine.
  const { data } = await sharp(path.join(LOGOS, file))
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  return logoPaletteColor(data);
}

// `pnpm logos:colors` rewrites the file, so a new or changed logo cannot ship without its colour.
describe("chain-logo-colors.json", () => {
  it("holds the colour of every chain logo", async () => {
    const files = readdirSync(LOGOS)
      .filter((file) => file.endsWith(".png"))
      .sort();
    const colours: Record<string, string> = {};

    for (const file of files) colours[file.slice(0, -4)] = await colourOf(file);

    await expect(`${JSON.stringify(colours, null, 2)}\n`).toMatchFileSnapshot(
      "./chain-logo-colors.json",
    );
  });
});
