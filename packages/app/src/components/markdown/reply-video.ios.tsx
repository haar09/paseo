import { PressHighlight } from "@/components/ui/press-highlight";
import { useEvent } from "expo";
import { File, Paths } from "expo-file-system";
import { VideoView, useVideoPlayer } from "expo-video";
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Text, View } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import Play from "lucide-react-native/icons/play";
import { useRetainedPanelActive } from "@/components/retained-panel";
import { formatFileSize } from "@/utils/format-file-size";
import { readReplyVideo, REPLY_VIDEO_LIMIT } from "./reply-video-file";
import type { ReplyBodyProps } from "./reply-body";

const PlayIcon = withUnistyles(Play, (theme) => ({ color: theme.colors.foreground }));
let nextFile = 0;
const fullscreen = { enable: true };

type VideoState =
  | { kind: "idle" | "pending" | "failed" | "tooLarge" }
  | { kind: "ready"; uri: string };

type Props = Pick<ReplyBodyProps, "client" | "workspaceRoot"> & {
  source: string;
  label: string;
};

export function ReplyVideo(props: Props) {
  const active = useRetainedPanelActive();
  if (!active) return <View style={styles.frame} />;
  return <VideoPreview key={JSON.stringify([props.workspaceRoot, props.source])} {...props} />;
}

function VideoPreview({ source, label, client, workspaceRoot }: Props) {
  const { t } = useTranslation();
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<VideoState>({ kind: "idle" });
  const remote = /^https:\/\//i.test(source);
  const retry = useCallback(() => setAttempt((value) => value + 1), []);

  useEffect(() => {
    if (remote || attempt === 0) return;
    let cancelled = false;
    let file: File | undefined;
    function cleanup() {
      if (file?.exists) file.delete();
    }
    async function prepare() {
      if (!client) {
        setState({ kind: "failed" });
        return;
      }
      setState({ kind: "pending" });
      const result = await readReplyVideo(
        source,
        workspaceRoot,
        client.readFileConditional.bind(client),
      );
      if (cancelled) return;
      if (result.kind !== "loaded") {
        setState(result);
        return;
      }
      file = new File(Paths.cache, `paseo-reply-${Date.now()}-${nextFile++}.${result.extension}`);
      file.create();
      file.write(result.bytes);
      setState({ kind: "ready", uri: file.uri });
    }
    void prepare().catch(() => {
      if (cancelled) return;
      cleanup();
      setState({ kind: "failed" });
    });
    return () => {
      cancelled = true;
      cleanup();
    };
  }, [remote, source, client, workspaceRoot, attempt]);

  if (remote) {
    return (
      <InlinePlayer key={attempt} uri={source} label={label} start={attempt > 0} retry={retry} />
    );
  }
  if (state.kind === "ready") {
    return <InlinePlayer uri={state.uri} label={label} start retry={retry} />;
  }
  if (state.kind === "pending") {
    return (
      <View style={styles.frame}>
        <ActivityIndicator />
      </View>
    );
  }
  let action = t("message.attachments.loadVideo");
  if (state.kind === "failed") action = t("message.attachments.videoRetry");
  if (state.kind === "tooLarge")
    action = t("panels.file.binary.limit", { size: formatFileSize(REPLY_VIDEO_LIMIT) });
  return (
    <PressHighlight
      testID="reply-video-play"
      highlightStyle={styles.pressed}
      accessibilityRole="button"
      disabled={state.kind === "tooLarge"}
      style={styles.frame}
      onPress={retry}
    >
      <PlayIcon size={24} />
      <Text numberOfLines={1} style={styles.title}>
        {label}
      </Text>
      <Text style={styles.action}>{action}</Text>
    </PressHighlight>
  );
}

function InlinePlayer({
  uri,
  label,
  start,
  retry,
}: {
  uri: string;
  label: string;
  start: boolean;
  retry: () => void;
}) {
  const { t } = useTranslation();
  const player = useVideoPlayer(uri, (instance) => {
    if (start) instance.play();
  });
  const [started, setStarted] = useState(start);
  const play = useCallback(() => {
    setStarted(true);
    player.play();
  }, [player]);
  const { status } = useEvent(player, "statusChange", { status: player.status });
  const track = useEvent(player, "videoTrackChange")?.videoTrack ?? player.videoTrack;
  const size = track?.size;
  const aspectRatio = size?.width && size.height ? size.width / size.height : 16 / 9;
  return status === "error" ? (
    <PressHighlight
      highlightStyle={styles.pressed}
      accessibilityRole="button"
      onPress={retry}
      style={styles.frame}
    >
      <Text style={styles.title} numberOfLines={1}>
        {label}
      </Text>
      <Text style={styles.action}>{t("message.attachments.videoRetry")}</Text>
    </PressHighlight>
  ) : (
    <View testID="reply-video" style={[styles.frame, styles.player, { aspectRatio }]}>
      <VideoView
        style={styles.content}
        accessibilityLabel={label}
        player={player}
        nativeControls={started}
        contentFit="contain"
        fullscreenOptions={fullscreen}
      />
      {!started ? (
        <PressHighlight
          accessibilityLabel={label}
          accessibilityRole="button"
          testID="reply-video-play"
          style={styles.overlay}
          highlightStyle={styles.pressed}
          onPress={play}
        >
          <View style={styles.playButton}>
            <Play size={23} color="#fff" fill="#fff" />
          </View>
        </PressHighlight>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  overlay: { position: "absolute", inset: 0, justifyContent: "center", alignItems: "center" },
  playButton: {
    width: 58,
    height: 58,
    borderRadius: theme.borderRadius.full,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.5)",
    alignItems: "center",
    justifyContent: "center",
    paddingLeft: 3,
    backgroundColor: "rgba(20,20,20,0.62)",
  },
  pressed: { opacity: 0.72 },
  frame: {
    width: "100%",
    aspectRatio: 16 / 9,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: theme.borderRadius["2xl"],
    borderCurve: "continuous",
    overflow: "hidden",
    gap: theme.spacing[2],
    backgroundColor: theme.colors.surface2,
  },
  player: { backgroundColor: "#000000", maxHeight: 448 },
  content: { width: "100%", height: "100%" },
  title: { color: theme.colors.foreground, fontSize: theme.fontSize.base, maxWidth: "90%" },
  action: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm, textAlign: "center" },
}));
