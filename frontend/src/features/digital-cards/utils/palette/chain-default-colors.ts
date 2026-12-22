import {
  CARD_PALETTE,
  DEFAULT_CARD_COLOR,
  type PaletteColorId,
} from "./card-palette";
import logoColors from "./chain-logo-colors.json";

// Where the largest colour in the logo is not the brand colour shoppers know.
const EXCEPTIONS: Record<string, PaletteColorId> = {
  // The yellow circle covers more of the logo than the blue.
  lidl: "blueberry",
};

const HEX_BY_ID = new Map(CARD_PALETTE.map((color) => [color.id, color.hex]));

/** Each chain's palette colour, keyed by store-chain code, computed from its logo by `pnpm logos:colors`. */
export const CHAIN_DEFAULT_COLORS: Record<string, string> = Object.fromEntries(
  Object.entries({ ...logoColors, ...EXCEPTIONS }).map(([chain, id]) => [
    chain,
    HEX_BY_ID.get(id as PaletteColorId) ?? DEFAULT_CARD_COLOR,
  ]),
);

export function defaultColorForChain(chainCode: string | null) {
  return chainCode && Object.hasOwn(CHAIN_DEFAULT_COLORS, chainCode)
    ? CHAIN_DEFAULT_COLORS[chainCode]
    : DEFAULT_CARD_COLOR;
}
