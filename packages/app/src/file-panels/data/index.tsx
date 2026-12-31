import { useCallback, useDeferredValue, useMemo, useState } from "react";
import { FlatList, ScrollView, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { TreeChevron, treeRowPaddingLeft } from "@/components/tree-primitives";
import { PressHighlight } from "@/components/ui/press-highlight";
import { isIOS } from "@/constants/platform";
import { PreviewLine, PreviewLines } from "@/components/ui/preview-lines";
import { PreviewText } from "@/components/ui/text-input/preview-text";
import { SearchField } from "@/components/ui/search-field";
import { filePanelExtension } from "../resolve";
import type { TextFilePreviewProps } from "../source/panel";
import {
  parseData,
  tableRows,
  visibleNodes,
  type Sort,
  type Table,
  type Tree,
  type TreeNode,
} from "./model";

export function DataPreview({ text, params }: Pick<TextFilePreviewProps, "text" | "params">) {
  const { t } = useTranslation();
  const [query, setQuery] = useState("");
  const filter = useDeferredValue(query);
  const extension = filePanelExtension(params.path);
  const data = useMemo(() => parseData(text, extension), [text, extension]);

  if (data.kind === "limit") return <Text style={styles.notice}>{t("panels.file.dataLimit")}</Text>;
  if (data.kind === "empty") return <Text style={styles.notice}>{t("panels.file.noPreview")}</Text>;
  if (data.kind === "invalid") {
    return (
      <Text style={styles.notice}>
        {t("panels.file.dataInvalid", { format: extension.toUpperCase() })}
      </Text>
    );
  }

  return (
    <View testID="file-data-preview" style={styles.container}>
      <View style={styles.search}>
        <SearchField
          size="sm"
          fullWidth
          clearOnEscape
          value={query}
          onChangeText={setQuery}
          placeholder={t("common.placeholders.search")}
          clearAccessibilityLabel={t("shell.commandCenter.clearSearch")}
        />
      </View>
      {data.kind === "tree" ? (
        <JsonTree tree={data} query={filter} />
      ) : (
        <DataTable table={data} query={filter} />
      )}
    </View>
  );
}

function NoResults() {
  const { t } = useTranslation();
  return <Text style={styles.notice}>{t("common.empty.noResults")}</Text>;
}

function tableRowText(row: string[]) {
  return row.join("\t");
}

function dataRowKey(_: string[], index: number) {
  return String(index);
}

function DataTable({ table, query }: { table: Table; query: string }) {
  const [sort, setSort] = useState<Sort | null>(null);
  const rows = useMemo(() => tableRows({ table, query, sort }), [table, query, sort]);
  const columns = useMemo(
    () =>
      table.columns.map((name, column) => ({
        id: column + ":" + name,
        title: name || "#" + (column + 1),
        column,
        onPress() {
          setSort((current) => {
            if (current?.column !== column) return { column, descending: false };
            return current.descending ? null : { column, descending: true };
          });
        },
      })),
    [table],
  );

  const renderRow = useCallback(
    ({ item, index }: { item: string[]; index: number }) => {
      return (
        <PreviewLine index={index} style={styles.row}>
          {columns.map(({ id, column }) => (
            <View key={id} style={styles.cell}>
              <Text selectable={!isIOS} style={styles.value}>
                {item[column]}
              </Text>
            </View>
          ))}
        </PreviewLine>
      );
    },
    [columns],
  );

  return (
    <PreviewLines rows={rows} text={tableRowText}>
      <ScrollView horizontal style={styles.container} keyboardShouldPersistTaps="handled">
        <View>
          <View style={styles.header}>
            {columns.map(({ id, title, column, onPress }) => (
              <PressHighlight
                key={id}
                accessibilityRole="button"
                aria-selected={sort?.column === column}
                style={styles.cell}
                highlightStyle={styles.pressed}
                onPress={onPress}
              >
                <Text numberOfLines={3} style={styles.heading}>
                  {title}
                  {sort?.column === column && (sort.descending ? " ↓" : " ↑")}
                </Text>
              </PressHighlight>
            ))}
          </View>
          <FlatList
            key={query}
            data={rows}
            keyExtractor={dataRowKey}
            keyboardShouldPersistTaps="handled"
            windowSize={5}
            ListEmptyComponent={query.trim() ? NoResults : null}
            renderItem={renderRow}
          />
        </View>
      </ScrollView>
    </PreviewLines>
  );
}

function treeRowKey(node: TreeNode) {
  return String(node.id);
}

function JsonTree({ tree, query }: { tree: Tree; query: string }) {
  const [expanded, setExpanded] = useState(() => new Set([0]));
  const rows = useMemo(() => visibleNodes({ tree, query, expanded }), [tree, query, expanded]);

  const toggle = useCallback((id: number) => {
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);
  const renderNode = useCallback(
    ({ item }: { item: TreeNode }) => (
      <NodeRow
        item={item}
        searching={Boolean(query.trim())}
        open={expanded.has(item.id)}
        toggle={toggle}
      />
    ),
    [query, expanded, toggle],
  );
  return (
    <FlatList
      key={query}
      data={rows}
      keyExtractor={treeRowKey}
      keyboardShouldPersistTaps="handled"
      ListEmptyComponent={NoResults}
      renderItem={renderNode}
    />
  );
}

interface NodeRowProps {
  item: TreeNode;
  open: boolean;
  searching: boolean;
  toggle: (id: number) => void;
}

function NodeRow({ item, open, searching, toggle }: NodeRowProps) {
  const handlePress = useCallback(() => toggle(item.id), [toggle, item.id]);
  const style = [styles.node, { paddingLeft: treeRowPaddingLeft(Math.min(item.depth, 6)) }];
  const Label = item.children.length ? Text : PreviewText;
  const label = (
    <Label selectable={!item.children.length} style={styles.value}>
      <Text style={styles.label}>{item.label} </Text>
      {item.value}
      {item.children.length > 0 && " " + item.children.length}
    </Label>
  );
  if (!item.children.length || searching) return <View style={style}>{label}</View>;

  return (
    <PressHighlight
      accessibilityRole="button"
      aria-expanded={open}
      style={style}
      highlightStyle={styles.pressed}
      onPress={handlePress}
    >
      <TreeChevron expanded={open} />
      {label}
    </PressHighlight>
  );
}

const styles = StyleSheet.create((theme) => ({
  container: { flex: 1, minHeight: 0 },
  search: { padding: theme.spacing[2] },
  notice: {
    padding: theme.spacing[4],
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.base,
  },
  row: { flexDirection: "row" },
  header: { flexDirection: "row", backgroundColor: theme.colors.surface2 },
  cell: {
    width: 156,
    padding: theme.spacing[2],
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderRightWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.border,
  },
  heading: {
    color: theme.colors.foreground,
    fontWeight: theme.fontWeight.medium,
    fontSize: theme.fontSize.base,
  },
  value: {
    flexShrink: 1,
    color: theme.colors.foreground,
    fontFamily: theme.fontFamily.mono,
    fontSize: theme.fontSize.code,
  },
  label: { color: theme.colors.foregroundMuted },
  node: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[1],
    paddingVertical: theme.spacing[2],
    paddingRight: theme.spacing[3],
  },
  pressed: { backgroundColor: theme.colors.interactionHighlight },
}));
