import type { TFunction } from "i18next";
import Archive from "lucide-react-native/icons/archive";
import Blocks from "lucide-react-native/icons/blocks";
import FolderPlus from "lucide-react-native/icons/folder-plus";
import Server from "lucide-react-native/icons/server";
import Settings from "lucide-react-native/icons/settings";
import { pluginIconComponent } from "@/plugins/icons";
import { builtinSidebarNavIcon } from "./model";
import type { PhoneShortcut } from "./phone-shortcuts";

export const phoneActions = {
  hosts: {
    icon: Server,
    symbol: "desktopcomputer",
    label: "sidebar.actions.hosts",
    testID: "sidebar-hosts-trigger",
  },
  settings: {
    icon: Settings,
    symbol: "gearshape",
    label: "sidebar.actions.settings",
    testID: "sidebar-settings",
  },
  usage: {
    icon: builtinSidebarNavIcon("usage"),
    symbol: "chart.bar",
    label: "sidebar.footer.usage",
    testID: "sidebar-usage-icon",
  },
  archived: {
    icon: Archive,
    symbol: "archivebox",
    label: "sidebar.archived.title",
    testID: "sidebar-more-archived",
  },
  schedules: {
    icon: builtinSidebarNavIcon("schedules"),
    symbol: "calendar",
    label: "sidebar.sections.schedules",
    testID: "sidebar-schedules",
  },
  plugins: {
    icon: Blocks,
    symbol: "puzzlepiece.extension",
    label: "sidebar.plugins.title",
    testID: "sidebar-plugins",
  },
  "add-project": {
    icon: FolderPlus,
    symbol: "folder.badge.plus",
    label: "sidebar.actions.addProject",
    testID: "sidebar-add-project",
  },
} as const;

export function shortcutLabel(t: TFunction, row: PhoneShortcut) {
  return row.kind === "action" ? t(phoneActions[row.key].label) : row.item.group.title;
}
export function shortcutIcon(row: PhoneShortcut) {
  if (row.kind === "action") return phoneActions[row.key].icon;
  return row.item.group.kind === "legacy" ? pluginIconComponent(row.item.group.icon) : Blocks;
}
