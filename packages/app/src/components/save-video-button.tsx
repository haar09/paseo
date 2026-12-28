import { Directory, File, FileMode, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import Download from "lucide-react-native/icons/download";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Alert } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { hasVideoHeader, VIDEO_LIMIT, videoExportName } from "@/attachments/video-format";
import { formatFileSize } from "@/utils/format-file-size";
import { Button } from "./ui/button";

type VideoSource =
  | string
  | (() => Promise<{ kind: "loaded"; bytes: Uint8Array } | { kind: "tooLarge" | "failed" }>);

async function stageVideo(source: VideoSource, destination: File, controller: AbortController) {
  if (typeof source !== "string") {
    const result = await source();
    if (result.kind !== "loaded") return result.kind;
    if (controller.signal.aborted) return "failed";
    destination.create();
    destination.write(result.bytes);
  } else if (source.startsWith("file://")) {
    const file = new File(source);
    if (file.size > VIDEO_LIMIT) return "tooLarge";
    await file.copy(destination);
  } else if (/^https:\/\//i.test(source)) {
    let tooLarge = false;
    const timeout = setTimeout(() => controller.abort(), 120_000);
    try {
      await File.downloadFileAsync(source, destination, {
        signal: controller.signal,
        onProgress: ({ totalBytes, bytesWritten }) => {
          if (totalBytes > VIDEO_LIMIT || bytesWritten > VIDEO_LIMIT) {
            tooLarge = true;
            controller.abort();
          }
        },
      });
    } catch (error) {
      if (tooLarge) return "tooLarge";
      throw error;
    } finally {
      clearTimeout(timeout);
    }
  } else return "failed";
  if (destination.size > VIDEO_LIMIT) return "tooLarge";
  const handle = destination.open(FileMode.ReadOnly);
  try {
    return hasVideoHeader(handle.readBytes(12), destination.extension.slice(1))
      ? "ready"
      : "failed";
  } finally {
    handle.close();
  }
}

let sharing = false;

export function SaveVideoButton({ name, source }: { name: string; source: VideoSource }) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const pending = useRef<AbortController | null>(null);
  useEffect(
    () => () => {
      pending.current?.abort();
      pending.current = null;
    },
    [],
  );

  const save = useCallback(async () => {
    if (sharing) return;
    sharing = true;
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    let directory: Directory | undefined;
    try {
      const fileName = videoExportName(name);
      if (!fileName || !(await Sharing.isAvailableAsync())) throw new Error("Cannot export video");
      if (pending.current !== controller) return;
      directory = new Directory(Paths.cache, `paseo-save-video-${Date.now()}`);
      directory.create();
      const destination = new File(directory, fileName);
      const result = await stageVideo(source, destination, controller);
      if (pending.current !== controller) return;
      if (result === "tooLarge") {
        Alert.alert(t("panels.file.binary.limit", { size: formatFileSize(VIDEO_LIMIT) }));
        return;
      }
      if (result !== "ready") throw new Error("Invalid video");
      await Sharing.shareAsync(destination.uri, {
        dialogTitle: t("message.attachments.saveVideo"),
      });
    } catch {
      if (pending.current === controller) Alert.alert(t("message.attachments.saveVideoFailed"));
    } finally {
      sharing = false;
      if (pending.current === controller) {
        pending.current = null;
        setBusy(false);
      }
      if (directory?.exists) directory.delete();
    }
  }, [name, source, t]);

  return (
    <Button
      testID="save-video"
      leftIcon={Download}
      variant="ghost"
      size="sm"
      loading={busy}
      onPress={save}
      style={styles.button}
    >
      {t("message.attachments.saveVideo")}
    </Button>
  );
}

const styles = StyleSheet.create((theme) => ({
  button: { alignSelf: "center", marginVertical: theme.spacing[1] },
}));
