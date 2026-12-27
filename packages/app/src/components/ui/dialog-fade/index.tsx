import { useEffect } from "react";
import { StyleSheet, View } from "react-native";
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { isIOS } from "@/constants/platform";
import { DIALOG_FADE_MS } from "./presence";
import type { DialogFadeOverlayProps } from "./types";

export { DIALOG_FADE_MS, useDialogLifetime } from "./presence";
export type { DialogLifetime } from "./presence";
export type { DialogFadeOverlayProps } from "./types";

const FADE_TIMING = {
  duration: DIALOG_FADE_MS,
  // This transition contains only opacity. Keep it when iOS Reduce Motion is enabled.
  reduceMotion: isIOS ? ReduceMotion.Never : ReduceMotion.System,
  ...(isIOS ? { easing: Easing.bezier(0.23, 1, 0.32, 1) } : null),
};
const AT_ONCE = { duration: 0 };

const NO_INPUT = { pointerEvents: "none" } as const;
const NOT_RENDERED = { display: "none" } as const;

/**
 * A dialog that fades. The card layer fades in on its first frame and out when `closing`, and the
 * dim fades as its `dim` says.
 */
export function DialogFadeOverlay({
  closing,
  inert,
  dim,
  backdropColor,
  style,
  layerStyle,
  testID,
  children,
}: DialogFadeOverlayProps) {
  const dimOpacity = useSharedValue(0);
  useEffect(() => {
    dimOpacity.set(withTiming(dim.shown ? 1 : 0, dim.animated ? FADE_TIMING : AT_ONCE));
  }, [dim, dimOpacity]);
  const dimStyle = useAnimatedStyle(() => ({ opacity: dimOpacity.get() }));

  const layerOpacity = useSharedValue(0);
  useEffect(() => {
    layerOpacity.set(withTiming(closing ? 0 : 1, FADE_TIMING));
  }, [closing, layerOpacity]);
  const layerFade = useAnimatedStyle(() => ({ opacity: layerOpacity.get() }));

  return (
    <View style={[style, inert && NO_INPUT]} testID={testID}>
      <Animated.View
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, { backgroundColor: backdropColor }, dimStyle]}
        testID={testID ? `${testID}-backdrop` : undefined}
      />
      <Animated.View
        pointerEvents={isIOS && closing ? "none" : undefined}
        accessibilityElementsHidden={(isIOS && closing) || undefined}
        style={[layerStyle, layerFade, inert && NOT_RENDERED]}
        testID={testID ? `${testID}-layer` : undefined}
      >
        {children}
      </Animated.View>
    </View>
  );
}
