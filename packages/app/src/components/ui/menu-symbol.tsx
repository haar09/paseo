import type { SFSymbol } from "expo-symbols";
import type { ReactElement } from "react";

/** Preserve the existing glyph on platforms without SF Symbols. */
export function menuSymbol(_name: SFSymbol, fallback: ReactElement) {
  return fallback;
}
