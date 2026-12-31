import { createContext, useCallback, useContext, useMemo, useState } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import * as Clipboard from "expo-clipboard";
import { useTranslation } from "react-i18next";
import { Button } from "./button";
import { CopyIconButton } from "./copy-icon-button";
import { PressHighlight } from "./press-highlight";
import { previewRange, previewSelectionText } from "./preview-selection";
import type { PreviewLinesProps, PreviewLineProps } from "./preview-lines.types";

interface Selection {
  range: ReturnType<typeof previewRange> | null;
  begin(index: number): void;
  extend(index: number): void;
}

const LineContext = createContext<Selection | null>(null);

// Native text selection cannot cross separately rendered rows or reach unmounted list items.
// Keep the selection on the document and read the actual rows only when copying.
export function PreviewLines<T>({ rows, text, firstNumber = 1, children }: PreviewLinesProps<T>) {
  const { t } = useTranslation();
  const [selection, setSelection] = useState<{
    rows: readonly T[];
    anchor: number;
    focus: number;
  } | null>(null);
  if (selection && selection.rows !== rows) setSelection(null);
  const controls = useMemo<Selection>(
    () => ({
      range: selection?.rows === rows ? previewRange(selection.anchor, selection.focus) : null,
      begin: (index) => setSelection({ rows, anchor: index, focus: index }),
      extend: (index) => setSelection((value) => value && { ...value, focus: index }),
    }),
    [selection, rows],
  );
  const { range } = controls;
  const close = useCallback(() => setSelection(null), []);
  const copy = useCallback(async () => {
    if (!range) return false;
    const value = previewSelectionText(rows, range, text);
    return value !== null && Clipboard.setStringAsync(value);
  }, [range, rows, text]);
  return (
    <LineContext.Provider value={controls}>
      {range ? (
        <View style={styles.bar} testID="preview-selection">
          <Text style={styles.range}>
            {range.start + firstNumber}
            {range.start === range.end ? "" : `–${range.end + firstNumber}`}
          </Text>
          <CopyIconButton
            key={`${range.start}-${range.end}`}
            label={t("common.actions.copy")}
            testID="preview-selection-copy"
            onCopy={copy}
          />
          <Button size="sm" variant="ghost" onPress={close}>
            {t("common.actions.close")}
          </Button>
        </View>
      ) : null}
      {children}
    </LineContext.Provider>
  );
}

export function PreviewLine({ index, style, children }: PreviewLineProps) {
  const selection = useContext(LineContext);
  const begin = useCallback(() => selection?.begin(index), [selection, index]);
  const extend = useCallback(() => selection?.extend(index), [selection, index]);
  if (!selection) return <View style={style}>{children}</View>;
  const { range } = selection;
  const selected = !!range && index >= range.start && index <= range.end;
  return (
    <PressHighlight
      accessibilityRole="button"
      aria-selected={selected}
      style={[style, selected && styles.selected]}
      highlightStyle={styles.selected}
      onLongPress={begin}
      onPress={range ? extend : undefined}
    >
      {children}
    </PressHighlight>
  );
}

const styles = StyleSheet.create((theme) => ({
  bar: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    paddingHorizontal: theme.spacing[3],
    backgroundColor: theme.colors.surface2,
  },
  range: { flex: 1, color: theme.colors.foreground, fontFamily: theme.fontFamily.mono },
  selected: { backgroundColor: theme.colors.terminal.selectionBackground },
}));
