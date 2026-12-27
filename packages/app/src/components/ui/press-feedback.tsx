import { useState, type ReactNode } from "react";
import type { ViewStyle } from "react-native";
import Animated, { cubicBezier, type CSSStyle } from "react-native-reanimated";
import { isIOS } from "@/constants/platform";
import { useSystemReducedMotion } from "@/hooks/use-system-reduced-motion";

const pressTransition = {
  transitionDuration: 120,
  transitionTimingFunction: cubicBezier(0.23, 1, 0.32, 1),
};

const scaleStyles: Record<"resting" | "pressed", CSSStyle<ViewStyle>> = {
  resting: { ...pressTransition, transitionProperty: "transform", transform: [{ scale: 1 }] },
  pressed: { ...pressTransition, transitionProperty: "transform", transform: [{ scale: 0.97 }] },
};

const opacityStyles: typeof scaleStyles = {
  resting: { ...pressTransition, transitionProperty: "opacity", opacity: 1 },
  pressed: { ...pressTransition, transitionProperty: "opacity", opacity: 0.85 },
};

function IOSPressFeedback({ pressed, children }: { pressed: boolean; children: ReactNode }) {
  const styles = useSystemReducedMotion() ? opacityStyles : scaleStyles;
  return <Animated.View style={styles[pressed ? "pressed" : "resting"]}>{children}</Animated.View>;
}

export function PressFeedback({ pressed, children }: { pressed: boolean; children: ReactNode }) {
  return isIOS ? <IOSPressFeedback pressed={pressed}>{children}</IOSPressFeedback> : children;
}

// ToolbarButton and the launcher row own their press handling and hit targets.
export function usePressFeedback() {
  const [pressed, setPressed] = useState(false);
  return {
    pressed,
    onPressIn: isIOS ? () => setPressed(true) : undefined,
    onPressOut: isIOS ? () => setPressed(false) : undefined,
  };
}
