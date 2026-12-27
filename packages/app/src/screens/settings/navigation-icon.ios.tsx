import { SymbolView, type SFSymbol } from "expo-symbols";
import { useMemo } from "react";
import { withUnistyles } from "react-native-unistyles";
import { DensityIcon } from "@/components/ui/density-icon";
import { ICON_SIZE, type Theme } from "@/styles/theme";
import type { SettingsNavigationIconProps } from "./navigation-icon";

const symbols = {
  general: "gearshape",
  hosts: "desktopcomputer",
  appearance: "circle.lefthalf.filled",
  sidebar: "sidebar.left",
  chat: "bubble.left.and.bubble.right",
  shortcuts: "keyboard",
  notifications: "bell",
  about: "info.circle",
  providers: "shippingbox",
  "agent-profiles": "person.crop.circle",
  tools: "wrench.and.screwdriver",
  projects: "folder",
  workspaces: "rectangle.stack",
  voice: "waveform",
  usage: "chart.bar",
  terminals: "terminal",
  plugins: "puzzlepiece.extension",
  devices: "iphone",
  "mcp-server": "network",
  daemon: "server.rack",
} satisfies Record<SettingsNavigationIconProps["section"], SFSymbol>;
const ThemedSymbol = withUnistyles(SymbolView);
const tint = (theme: Theme) => ({ tintColor: theme.colors.foreground });

export function SettingsNavigationIcon({ section, icon }: SettingsNavigationIconProps) {
  const fallback = useMemo(() => <DensityIcon icon={icon} size="md" color="foreground" />, [icon]);
  return (
    <ThemedSymbol
      name={symbols[section]}
      size={ICON_SIZE.lg}
      weight="regular"
      uniProps={tint}
      accessible={false}
      fallback={fallback}
    />
  );
}
