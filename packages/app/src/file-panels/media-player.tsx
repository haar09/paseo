import { SaveVideoButton } from "@/components/save-video-button";
import { isIOS } from "@/constants/platform";
import { useEvent } from "expo";
import { useVideoPlayer, VideoView } from "expo-video";
import { useEffect } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";

const fullscreenEnabled = { enable: true };
const fullscreenDisabled = { enable: false };

export interface MediaPlayerProps {
  url: string;
  name: string;
  video: boolean;
  onError: () => void;
}

export function MediaPlayer({ url, name, video, onError }: MediaPlayerProps) {
  const player = useVideoPlayer(url);
  const { status } = useEvent(player, "statusChange", { status: player.status });
  useEffect(() => {
    if (status === "error") onError();
  }, [status, onError]);

  const controls = (
    <VideoView
      accessibilityLabel={name}
      style={video ? styles.video : styles.audio}
      player={player}
      nativeControls
      contentFit="contain"
      fullscreenOptions={video ? fullscreenEnabled : fullscreenDisabled}
    />
  );
  if (video && isIOS) {
    return (
      <View style={styles.container}>
        {controls}
        <SaveVideoButton name={name} source={url} />
      </View>
    );
  }
  if (video) return controls;
  return (
    <View style={styles.center}>
      <Text style={styles.title} numberOfLines={1}>
        {name}
      </Text>
      {controls}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  container: { flex: 1, minHeight: 0 },
  video: { flex: 1, minHeight: 0 },
  audio: {
    width: "100%",
    maxWidth: 480,
    height: 164,
    borderRadius: theme.borderRadius.lg,
    overflow: "hidden",
  },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: theme.spacing[4],
    gap: theme.spacing[3],
  },
  title: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
}));
