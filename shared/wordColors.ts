const PALETTE = {
  VIOLET: "#8c6fd4",
  GOLD: "#e4b44f",
  MINT: "#69a88f",
  CORAL: "#e18b78",
} as const;

type PaletteColor = keyof typeof PALETTE;
type HexColor = `#${string}`;
export type WordColor = PaletteColor | HexColor;
export const DEFAULT_WORD_COLOR: PaletteColor = "VIOLET";

function isHexColor(value: unknown): value is HexColor {
  return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value);
}

function isPaletteColor(value: unknown): value is PaletteColor {
  return typeof value === "string" && Object.hasOwn(PALETTE, value);
}

export function isWordColor(value: unknown): value is WordColor {
  return isHexColor(value) || isPaletteColor(value);
}

export function wordColorHex(value: string) {
  if (isHexColor(value)) return value;
  return PALETTE[isPaletteColor(value) ? value : DEFAULT_WORD_COLOR];
}
