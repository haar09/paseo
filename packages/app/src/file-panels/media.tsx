import { useCallback, useEffect, useState } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { useRetainedPanelActive } from "@/components/retained-panel";
import { Button } from "@/components/ui/button";
import { FilePanelLoading } from "./loading";
import { MediaPlayer } from "./media-player";
import type { BuiltinFilePanelProps } from "./panels";

const MIB = 1024 * 1024;
const AUTO_LOAD_BYTES = 16 * MIB;
// File URLs currently require the complete transfer to fit in the JS heap.
const MAX_MEDIA_BYTES = 64 * MIB;

type MediaState =
  | { status: "loading" | "confirm" | "tooLarge" | "failed" | "deleted" | "unsupported" }
  | { status: "ready"; url: string };

type MediaProps = Pick<BuiltinFilePanelProps, "file">;

export function MediaPanel({ file }: MediaProps) {
  const active = useRetainedPanelActive();
  return active ? <MediaPreview key={file.path} file={file} /> : null;
}

function MediaPreview({ file }: MediaProps) {
  const { t } = useTranslation();
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<MediaState>({ status: "loading" });
  const handleError = useCallback(() => setState({ status: "unsupported" }), []);
  const loadMedia = useCallback(() => setAttempt((value) => value + 1), []);

  useEffect(() => {
    let generation = 0;
    async function load(confirmed: boolean) {
      const current = ++generation;
      if (file.size > MAX_MEDIA_BYTES) {
        setState({ status: "tooLarge" });
        return;
      }
      if (!confirmed && file.size > AUTO_LOAD_BYTES) {
        setState({ status: "confirm" });
        return;
      }
      setState({ status: "loading" });
      try {
        const url = await file.url();
        if (generation === current) setState({ status: "ready", url });
      } catch {
        if (generation === current) setState({ status: "failed" });
      }
    }
    void load(attempt > 0);
    const unwatch = file.watch((event) => {
      if (event.type === "changed") {
        void load(false);
      } else {
        generation++;
        setState({ status: "deleted" });
      }
    });
    return () => {
      generation++;
      unwatch();
    };
  }, [file, attempt]);

  if (state.status === "loading") return <FilePanelLoading />;
  if (state.status === "ready") {
    return (
      <MediaPlayer
        key={state.url}
        url={state.url}
        name={file.name}
        video={["mp4", "m4v", "mov", "webm"].includes(file.extension)}
        onError={handleError}
      />
    );
  }
  const retry = state.status === "failed" || state.status === "unsupported";
  return (
    <View style={styles.center}>
      {state.status === "deleted" && (
        <Text style={styles.message}>{t("panels.file.notFound")}</Text>
      )}
      {state.status === "tooLarge" && (
        <Text style={styles.message}>{t("panels.file.tooLargeToDisplay")}</Text>
      )}
      {state.status === "failed" && (
        <Text style={styles.message}>{t("panels.file.failedToLoadPreview")}</Text>
      )}
      {state.status === "unsupported" && (
        <Text style={styles.message}>
          {t("panels.file.documentUnsupported", { type: file.extension.toUpperCase() })}
        </Text>
      )}
      {(retry || state.status === "confirm") && (
        <Button onPress={loadMedia}>
          {retry
            ? t("common.actions.retry")
            : t("panels.file.loadMedia", { size: Math.ceil(file.size / MIB) })}
        </Button>
      )}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: theme.spacing[3],
    padding: theme.spacing[4],
  },
  message: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.base,
    textAlign: "center",
  },
}));
