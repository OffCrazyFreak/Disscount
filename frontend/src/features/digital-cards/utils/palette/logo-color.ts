import { CARD_PALETTE, type PaletteColorId } from "./card-palette";

type Lab = [number, number, number];

// Below this OKLab chroma a pixel is white, black or grey: background, text or anti-aliasing.
const MIN_CHROMA = 0.06;

// A logo with fewer coloured pixels than this is a black or grey wordmark.
const MIN_COLOURED_SHARE = 0.02;

const OPAQUE = 128;

function toLinear(channel: number) {
  const srgb = channel / 255;
  return srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
}

function toOklab(red: number, green: number, blue: number): Lab {
  const r = toLinear(red);
  const g = toLinear(green);
  const b = toLinear(blue);

  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);

  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

function hexToLab(hex: string): Lab {
  return toOklab(
    parseInt(hex.slice(1, 3), 16),
    parseInt(hex.slice(3, 5), 16),
    parseInt(hex.slice(5, 7), 16),
  );
}

const PALETTE_LAB = CARD_PALETTE.map((color) => ({
  id: color.id,
  lab: hexToLab(color.hex),
}));

// OKLab, because RGB distance snapped logos to visibly wrong neighbours.
function nearestPaletteColor(lab: Lab): PaletteColorId {
  let best = PALETTE_LAB[0];
  let bestDistance = Infinity;

  for (const color of PALETTE_LAB) {
    const distance = Math.hypot(
      lab[0] - color.lab[0],
      lab[1] - color.lab[1],
      lab[2] - color.lab[2],
    );

    if (distance < bestDistance) {
      best = color;
      bestDistance = distance;
    }
  }

  return best.id;
}

/** The palette colour most of a logo's coloured pixels snap to, from RGBA bytes. */
export function logoPaletteColor(rgba: Uint8Array): PaletteColorId {
  const votes = new Map<PaletteColorId, number>();
  let opaque = 0;
  let coloured = 0;

  for (let i = 0; i < rgba.length; i += 4) {
    if (rgba[i + 3] < OPAQUE) continue;
    opaque++;

    const lab = toOklab(rgba[i], rgba[i + 1], rgba[i + 2]);
    if (Math.hypot(lab[1], lab[2]) < MIN_CHROMA) continue;
    coloured++;

    const id = nearestPaletteColor(lab);
    votes.set(id, (votes.get(id) ?? 0) + 1);
  }

  if (coloured === 0 || coloured < opaque * MIN_COLOURED_SHARE) {
    return "graphite";
  }

  return [...votes].reduce((top, entry) =>
    entry[1] > top[1] ? entry : top,
  )[0];
}
