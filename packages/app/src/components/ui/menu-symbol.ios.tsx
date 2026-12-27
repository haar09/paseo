import { SymbolView, type SFSymbol } from "expo-symbols";
import type { ReactElement } from "react";
import { withUnistyles } from "react-native-unistyles";
import type { Theme } from "@/styles/theme";

const ThemedSymbol = withUnistyles(SymbolView);
const tint = (theme: Theme) => ({ tintColor: theme.colors.foreground });
export function menuSymbol(name: SFSymbol, fallback: ReactElement) {
  return (
    <ThemedSymbol
      name={name}
      size={19}
      weight="regular"
      uniProps={tint}
      accessible={false}
      fallback={fallback}
    />
  );
}
