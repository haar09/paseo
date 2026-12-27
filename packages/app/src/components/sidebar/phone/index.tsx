import { usePhoneShortcuts } from "@/sidebar-nav/use-phone-shortcuts";
import type { PhoneShortcut } from "@/sidebar-nav/phone-shortcuts";
import { ShortcutRows } from "./internal/shortcut-rows";
import Server from "lucide-react-native/icons/server";
import X from "lucide-react-native/icons/x";
import { memo, useCallback, useMemo, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { isIOS } from "@/constants/platform";
import { View } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { SidebarDisplayPreferencesMenu } from "@/components/sidebar/display-preferences/menu";
import { SidebarHostPicker } from "@/components/sidebar/sidebar-host-picker";
import {
  SidebarListBottomInsetsProvider,
  type SidebarListBottomInsets,
} from "@/components/sidebar/sidebar-list-scroll";
import { leadingLineGap, sidebarMetrics } from "@/components/sidebar/sidebar-metrics";
import { SidebarSectionRule } from "@/components/sidebar/sidebar-section-header";
import { iconSizeFor } from "@/components/ui/control-geometry";
import { FloatingCapsule } from "@/components/ui/floating-action-button";
import { FLOATING_CONTROL_SIZE, FLOATING_RAIL } from "@/components/ui/floating-control";
import { useIconButtonChromeGlyphSize } from "@/components/ui/icon-button-chrome";
import { foregroundIconColorMapping } from "@/components/ui/icon-color";
import { ToolbarButton } from "@/components/ui/pane-content-toolbar";
import { useIsDefaultSidebarViewShown } from "@/plugins/sidebar-view";
import { useViewportSnapshot } from "@/shell-layout/viewport-context";
import { shownSidebarItems, type PluginSidebarNavItem } from "@/sidebar-nav";
import { UsageSidebarItem, UsageSidebarRoot, useUsageInSidebar } from "@/usage";
import {
  PhoneFloatingControls,
  phoneFloatingControlsInsets,
  type PhoneMoreActions,
} from "./internal/floating-controls";
import { PhoneListLeading } from "./internal/list-leading";
import { PhoneHostResources } from "./internal/host-resources";
import { PhonePluginsGroup } from "./internal/plugins-group";

export type { PhoneMoreActions };
export { PhoneHostResources };

const NO_BOTTOM_INSETS: SidebarListBottomInsets = { list: 0, toasts: 0 };
const ThemedServer = withUnistyles(Server);
const ThemedX = withUnistyles(X);

/**
 * The phone sidebar's chrome around its list: what leads the list (the Paseo mark, the plugin
 * items, and an optional pointer close button), and the controls floating over the list's bottom
 * (Search, Settings, More, and New workspace). `children` renders the list with what leads it;
 * the list leaves room at its end for the controls. When `enabled` is false, the wrapper providers
 * stay mounted so the sidebar list keeps its tree identity across compact <-> wide transitions.
 */
export const PhoneSidebarChrome = memo(function PhoneSidebarChrome({
  enabled = true,
  navigationButton,
  showCloseButton = false,
  actions,
  children,
}: {
  enabled?: boolean;
  /** Keep Search and the collapse control pinned when the sidebar shares the window. */
  navigationButton?: ReactNode;
  showCloseButton?: boolean;
  actions: PhoneMoreActions;
  /** Renders the list, led by `top`, or what a plugin puts in the list's place, under `top`. */
  children: (top: ReactNode) => ReactNode;
}) {
  const { safeArea } = useViewportSnapshot();
  const { arrangement, shortcuts, showHostStatus } = usePhoneShortcuts();
  const isDefaultSidebarView = useIsDefaultSidebarViewShown();
  const plugins = useMemo(() => shownSidebarItems(arrangement.plugins), [arrangement.plugins]);
  const bottomInsets = useMemo<SidebarListBottomInsets>(
    () => (enabled ? phoneFloatingControlsInsets(safeArea.bottom) : NO_BOTTOM_INSETS),
    [enabled, safeArea.bottom],
  );
  const listTop = useMemo(
    () =>
      enabled ? (
        <PhoneListTopView
          pinnedToolbar={Boolean(navigationButton)}
          plugins={plugins}
          mainShortcuts={isIOS ? shortcuts.main : undefined}
          showHostStatus={showHostStatus}
          showCloseButton={showCloseButton}
          actions={actions}
        />
      ) : undefined,
    [actions, enabled, navigationButton, plugins, showCloseButton, shortcuts.main, showHostStatus],
  );
  return (
    <UsageSidebarRoot>
      {enabled && navigationButton ? (
        <SidebarToolbar navigationButton={navigationButton} actions={actions} />
      ) : null}
      <SidebarListBottomInsetsProvider insets={navigationButton ? NO_BOTTOM_INSETS : bottomInsets}>
        {children(listTop)}
      </SidebarListBottomInsetsProvider>
      {/* In a shared window the narrow column ends above the controls. The launcher
          still owns the full panel overlay for its recent-project gesture. */}
      {enabled && navigationButton ? (
        <View aria-hidden pointerEvents="none" style={styles.toolbarSpace(bottomInsets.toasts)} />
      ) : null}
      {enabled ? (
        <PhoneFloatingControls
          more={arrangement.more}
          shortcuts={isIOS ? shortcuts.more : undefined}
          actions={actions}
          bottomSafeArea={safeArea.bottom}
          scrimOverhang={isDefaultSidebarView ? undefined : 0}
        />
      ) : null}
    </UsageSidebarRoot>
  );
});

/**
 * The top line's fixed frame: matches `FLOATING_CONTROL_SIZE` so the inline top-right capsule sits
 * flush in the line and stays vertically centred with the Paseo lockup.
 */
const TOP_LINE_HEIGHT = FLOATING_CONTROL_SIZE;

function PhoneHostsButton({
  onAddHost,
  onManageHosts,
  onOpenHostSettings,
}: Pick<PhoneMoreActions, "onAddHost" | "onManageHosts" | "onOpenHostSettings">) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<View | null>(null);
  const glyphSize = useIconButtonChromeGlyphSize("floating", true);
  const hostsLabel = t("sidebar.actions.hosts");
  const openHosts = useCallback(() => setOpen(true), []);

  return (
    <SidebarHostPicker
      label={hostsLabel}
      open={open}
      onOpenChange={setOpen}
      anchorRef={triggerRef}
      onAddHost={onAddHost}
      onManageHosts={onManageHosts}
      onOpenHostSettings={onOpenHostSettings}
    >
      <View ref={triggerRef} collapsable={false}>
        <ToolbarButton
          size="floating"
          compact
          label={hostsLabel}
          onPress={openHosts}
          testID="sidebar-hosts-trigger"
        >
          <ThemedServer size={glyphSize} uniProps={foregroundIconColorMapping} />
        </ToolbarButton>
      </View>
    </SidebarHostPicker>
  );
}

function SidebarToolbar({
  navigationButton,
  actions,
  showCloseButton = false,
}: {
  navigationButton?: ReactNode;
  actions: PhoneMoreActions;
  showCloseButton?: boolean;
}) {
  const { t } = useTranslation();
  const glyphSize = useIconButtonChromeGlyphSize("floating", true);
  const showDisplayMenu = useIsDefaultSidebarViewShown();
  const showHosts = !isIOS;
  return (
    <View style={styles.leadingLine}>
      <View style={styles.closeLine}>
        {navigationButton}
        <PhoneListLeading />
        {showHosts || showDisplayMenu || showCloseButton ? (
          <FloatingCapsule
            floating={false}
            style={styles.topCapsule}
            testID="sidebar-phone-top-capsule"
          >
            {showDisplayMenu ? <SidebarDisplayPreferencesMenu variant="capsule" /> : null}
            {showHosts ? (
              <PhoneHostsButton
                onAddHost={actions.onAddHost}
                onManageHosts={actions.onManageHosts}
                onOpenHostSettings={actions.onOpenHostSettings}
              />
            ) : null}
            {showCloseButton ? (
              <ToolbarButton
                size="floating"
                compact
                label={t("sidebar.actions.closeSidebar")}
                onPress={actions.closeSidebar}
                testID="sidebar-close"
                nativeID="sidebar-close"
              >
                <ThemedX size={glyphSize} uniProps={foregroundIconColorMapping} />
              </ToolbarButton>
            ) : null}
          </FloatingCapsule>
        ) : null}
      </View>
    </View>
  );
}

/**
 * iOS shows Search, an optional host card and the shortcuts from Settings › Sidebar.
 * The top line (Paseo lockup on the 16pt left rail and the non-floating display/hosts capsule —
 * plus pointer close button inside the capsule when `showCloseButton` is set — on the right rail),
 * then the Usage summary strip when enabled in the sidebar, then the Plugins group, then the rule
 * above the list. The first section bar follows the line as it follows a section.
 */
export const PhoneListTopView = memo(function PhoneListTopView({
  plugins,
  mainShortcuts,
  showHostStatus = true,
  pinnedToolbar = false,
  showCloseButton = false,
  actions,
}: {
  plugins: readonly PluginSidebarNavItem[];
  mainShortcuts?: readonly PhoneShortcut[];
  showHostStatus?: boolean;
  pinnedToolbar?: boolean;
  showCloseButton?: boolean;
  actions: PhoneMoreActions;
}) {
  const { inSidebar: showUsage } = useUsageInSidebar();
  const hasPlugins = !isIOS && plugins.length > 0;
  return (
    <View>
      {pinnedToolbar ? null : (
        <SidebarToolbar actions={actions} showCloseButton={showCloseButton} />
      )}
      {isIOS && showHostStatus ? (
        <PhoneHostResources onOpenHostSettings={actions.onOpenHostSettings} />
      ) : null}
      {mainShortcuts ? <ShortcutRows rows={mainShortcuts} actions={actions} /> : null}
      {!mainShortcuts && showUsage ? (
        <View style={styles.usageStrip}>
          <UsageSidebarItem />
        </View>
      ) : null}
      {hasPlugins ? (
        <PhonePluginsGroup items={plugins} ruled={false} onBeforeNavigate={actions.closeSidebar} />
      ) : null}
      {hasPlugins ? <SidebarSectionRule testID="sidebar-nav-separator" /> : null}
    </View>
  );
});

const styles = StyleSheet.create((theme) => ({
  toolbarSpace: (barTop: number) => ({ height: barTop + theme.spacing[2] }),
  leadingLine: {
    paddingTop: theme.spacing[2],
    marginBottom: leadingLineGap(TOP_LINE_HEIGHT, iconSizeFor("md")),
  },
  closeLine: {
    height: TOP_LINE_HEIGHT,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[2],
    paddingLeft: theme.spacing[4],
    paddingRight: FLOATING_RAIL,
  },
  topCapsule: {
    flexShrink: 0,
  },
  usageStrip: {
    paddingHorizontal: theme.spacing[2],
    paddingTop: theme.spacing[1],
    paddingBottom: sidebarMetrics(theme.fontSize.base).itemGap,
  },
}));
