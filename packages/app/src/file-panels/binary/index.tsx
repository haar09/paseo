import { useCallback, useEffect, useMemo, useState } from "react";
import { Text, View } from "react-native";
import { PreviewText } from "@/components/ui/text-input/preview-text";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { FlatList, ScrollView } from "@/components/ui/scroll-view";
import { isNative } from "@/constants/platform";
import { usePaneContext } from "@/panels/pane-context";
import { useWorkspaceDirectory } from "@/stores/session-store-hooks";
import { formatFileSize } from "@/utils/format-file-size";
import { useWorkspaceFileActions } from "@/workspace/file-actions";
import type { BuiltinFilePanelProps } from "../panels";
import { previewBinary, type ArchiveEntry, type BinaryPreview } from "./preview";

type PreviewState =
  | BinaryPreview
  | { kind: "loading" }
  | { kind: "deleted" }
  | { kind: "error"; message: string };

export function BinaryPanel({
  file,
  zip = false,
}: Pick<BuiltinFilePanelProps, "file"> & { zip?: boolean }) {
  const [preview, setPreview] = useState<PreviewState>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let generation = 0;
    async function refresh() {
      const current = ++generation;
      try {
        const next = await previewBinary({ file, zip });
        if (current === generation) setPreview(next);
      } catch (error) {
        if (current === generation)
          setPreview({
            kind: "error",
            message: error instanceof Error ? error.message : String(error),
          });
      }
    }
    void refresh();
    const unsubscribe = file.watch((event) => {
      if (event.type === "changed") {
        void refresh();
      } else {
        generation++;
        setPreview({ kind: "deleted" });
      }
    });
    return () => {
      generation++;
      unsubscribe();
    };
  }, [file, zip, attempt]);

  const retry = useCallback(() => {
    setPreview({ kind: "loading" });
    setAttempt((value) => value + 1);
  }, []);
  const header = useMemo(
    () => <BinaryHeader file={file} preview={preview} retry={retry} />,
    [file, preview, retry],
  );
  return (
    <FlatList
      testID="binary-file-preview"
      data={preview.kind === "zip" ? preview.entries : null}
      contentContainerStyle={styles.container}
      ListHeaderComponent={header}
      keyExtractor={entryKey}
      renderItem={renderEntry}
    />
  );
}

function entryKey(_: ArchiveEntry, index: number) {
  return String(index);
}

function renderEntry({ item }: { item: ArchiveEntry }) {
  return (
    <View style={styles.entry}>
      <PreviewText style={styles.path}>{item.path}</PreviewText>
      {!item.path.endsWith("/") && <Text style={styles.detail}>{formatFileSize(item.size)}</Text>}
    </View>
  );
}

function BinaryHeader({
  file,
  preview,
  retry,
}: Pick<BuiltinFilePanelProps, "file"> & { preview: PreviewState; retry: () => void }) {
  const { t } = useTranslation();
  const { workspace } = usePaneContext();
  const workspaceRoot = useWorkspaceDirectory(workspace.serverId, workspace.workspaceId) ?? "";
  const actions = useWorkspaceFileActions({ workspace, workspaceRoot });
  const open = actions
    .actionsFor(file.path, "file")
    .find((action) => action.id === "open-in-default-app");
  const download = useCallback(() => actions.download(file.path), [actions, file]);
  const copy = useCallback(() => void actions.copyPath(file.path), [actions, file]);
  return (
    <View style={styles.header}>
      <PreviewText style={styles.title}>{file.name}</PreviewText>
      <PreviewText style={styles.detail}>
        {file.mimeType} · {formatFileSize(file.size)}
      </PreviewText>
      <Text style={styles.detail}>
        {t("panels.file.binary.modified", { date: new Date(file.modifiedAt).toLocaleString() })}
      </Text>
      <View style={styles.actions}>
        <Button
          size="sm"
          variant="outline"
          disabled={preview.kind === "deleted"}
          onPress={download}
        >
          {isNative ? t("downloads.shareFile") : t("workspace.fileActions.download")}
        </Button>
        <Button size="sm" variant="outline" onPress={copy}>
          {t("workspace.fileActions.copyPath")}
        </Button>
        {open && (
          <Button
            size="sm"
            variant="outline"
            disabled={preview.kind === "deleted"}
            onPress={open.run}
          >
            {t("workspace.fileActions.openInDefaultApp")}
          </Button>
        )}
      </View>
      {preview.kind === "loading" && <Text style={styles.detail}>{t("panels.file.loading")}</Text>}
      {preview.kind === "deleted" && <Text style={styles.detail}>{t("panels.file.notFound")}</Text>}
      {preview.kind === "limit" && (
        <Text style={styles.detail}>
          {t("panels.file.binary.limit", { size: formatFileSize(preview.limit) })}
        </Text>
      )}
      {preview.kind === "error" && (
        <>
          <PreviewText style={styles.error}>
            {preview.message || t("panels.file.failedToLoadPreview")}
          </PreviewText>
          <Button size="sm" variant="outline" onPress={retry}>
            {t("common.actions.retry")}
          </Button>
        </>
      )}
      {preview.kind === "invalidZip" && (
        <Text style={styles.error}>{t("panels.file.binary.invalidZip")}</Text>
      )}
      {preview.kind === "zip" && (
        <Text style={styles.title}>
          {t("panels.file.binary.entries", { shown: preview.entries.length, total: preview.total })}
        </Text>
      )}
      {preview.kind === "hex" && (
        <>
          <Text style={styles.title}>
            {t("panels.file.binary.hex", { size: formatFileSize(preview.size) })}
          </Text>
          <ScrollView horizontal>
            <PreviewText style={styles.hex}>{preview.text}</PreviewText>
          </ScrollView>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  container: { padding: theme.spacing[4] },
  header: { gap: theme.spacing[2], marginBottom: theme.spacing[2] },
  title: {
    color: theme.colors.foreground,
    fontWeight: theme.fontWeight.medium,
    fontSize: theme.fontSize.base,
  },
  detail: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  error: { color: theme.colors.destructive, fontSize: theme.fontSize.base },
  actions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: theme.spacing[2],
    marginVertical: theme.spacing[2],
  },
  hex: {
    fontFamily: theme.fontFamily.mono,
    fontSize: theme.fontSize.code,
    color: theme.colors.foreground,
    writingDirection: "ltr",
  },
  entry: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[3],
    paddingVertical: theme.spacing[2],
  },
  path: { flex: 1, color: theme.colors.foreground, fontSize: theme.fontSize.base },
}));
