import { Button, Host, Label, Menu } from "@expo/ui/swift-ui";
import {
  accessibilityLabel,
  contentShape,
  frame,
  labelStyle,
  shapes,
} from "@expo/ui/swift-ui/modifiers";
import { useMemo } from "react";
import { View } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { TOUCH_TARGET } from "@/components/ui/control-geometry";
import type { Theme } from "@/styles/theme";
import type { RowActionsProps } from "./row-actions";

const ThemedHost = withUnistyles(Host);
const size = { width: TOUCH_TARGET, height: TOUCH_TARGET };
const labelModifiers = [labelStyle("iconOnly"), frame(size), contentShape(shapes.rectangle())];
const hostTheme = (theme: Theme) => ({
  colorScheme: theme.colorScheme,
  seedColor: theme.colors.foregroundMuted,
});

/** Keep the task itself easy to open, with secondary actions in one native menu. */
export function RowActions({
  rowId,
  children,
  displayLabel,
  onArchivePress,
  onDetachPress,
}: RowActionsProps) {
  const { t } = useTranslation();
  const title = t("sidebar.actions.moreActions");
  const menuLabel = useMemo(
    () => <Label title={title} systemImage="ellipsis" modifiers={labelModifiers} />,
    [title],
  );
  return (
    <View style={styles.row}>
      <View style={styles.task}>{children}</View>
      <ThemedHost uniProps={hostTheme} ignoreSafeArea="all" style={size}>
        <Menu label={menuLabel} modifiers={[accessibilityLabel(`${displayLabel}, ${title}`)]}>
          {onDetachPress ? (
            <Button
              testID={`subagents-track-detach-${rowId}`}
              label={t("subagents.detachTooltip")}
              systemImage="arrow.up.forward.app"
              onPress={onDetachPress}
            />
          ) : null}
          <Button
            testID={`subagents-track-archive-${rowId}`}
            label={t("subagents.archiveTooltip")}
            systemImage="archivebox"
            onPress={onArchivePress}
          />
        </Menu>
      </ThemedHost>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", paddingRight: 12 },
  task: { flex: 1, minWidth: 0 },
});
