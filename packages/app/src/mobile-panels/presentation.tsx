import {
  useCallback,
  useId,
  useMemo,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  Animated as NativeAnimated,
  Easing,
  Pressable,
  StyleSheet,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { GestureDetector, type GestureType } from "react-native-gesture-handler";
import Animated, { useAnimatedStyle } from "react-native-reanimated";
import { useSystemReducedMotion } from "@/hooks/use-system-reduced-motion";
import { useViewportSnapshot } from "@/shell-layout/viewport-context";
import { isIPad, isWeb } from "@/constants/platform";
import { useLeadingRegionLayout, useTrailingRegionLayout } from "@/shell-layout";
import { useWindowChromeCorners, WindowChromeRootRegion } from "@/utils/desktop-window";
import { usePanelStore, type MobilePanelView } from "@/stores/panel-store";
import { isMobilePanelOverlayInteractive } from "./model";
import { PanelMotionView, usePanelMotionStyles } from "./position-driver";
import { useIsMobilePanelActive, useMobilePanelsRuntime } from "./provider";

type OverlayPanel = Exclude<MobilePanelView, "agent">;

interface MobilePanelOverlayProps {
  children: ReactNode;
  closeGesture: GestureType;
  panel: OverlayPanel;
  presentation?: "overlay" | "dock";
  dockVisible?: boolean;
  panelStyle?: StyleProp<ViewStyle>;
}

// Keep the panel's native transform independent of Fabric commits that reflow
// the chat. The gesture driver on the inner view still owns the swipe offset.
function TabletDock({
  children,
  isLeft,
  docked,
  open,
  width,
  onClosed,
}: {
  children: ReactNode;
  isLeft: boolean;
  docked: boolean;
  open: boolean;
  width: number;
  onClosed: () => void;
}) {
  const { width: windowWidth, height: windowHeight } = useViewportSnapshot();
  const reduced = useSystemReducedMotion();
  const enabled = !reduced && (isLeft || docked);
  const target = open || (!isLeft && !docked) ? 1 : 0;
  const [progress] = useState(() => new NativeAnimated.Value(target, { useNativeDriver: true }));
  const previous = useRef({ windowWidth, windowHeight, enabled, target });
  useLayoutEffect(() => {
    const before = previous.current;
    previous.current = { windowWidth, windowHeight, enabled, target };
    if (
      !enabled ||
      !before.enabled ||
      before.windowWidth !== windowWidth ||
      before.windowHeight !== windowHeight
    ) {
      progress.setValue(target);
      if (!open) onClosed();
      return;
    }
    if (before.target === target) return;
    const slide = NativeAnimated.timing(progress, {
      toValue: target,
      duration: 280,
      easing: Easing.bezier(0.32, 0.72, 0, 1),
      useNativeDriver: true,
      isInteraction: false,
    });
    let current = true;
    slide.start(({ finished }) => {
      if (current && finished && !target) onClosed();
    });
    return () => {
      current = false;
      slide.stop();
    };
  }, [enabled, onClosed, open, progress, target, windowWidth, windowHeight]);

  const transform = useMemo(
    () => ({
      transform: [
        {
          translateX: progress.interpolate({
            inputRange: [0, 1],
            outputRange: [isLeft ? -width : width, 0],
          }),
        },
      ],
    }),
    [progress, isLeft, width],
  );
  // The left overlay moves back across this wrapper during a swipe. Extend
  // its touch bounds by the same amount, including in compact Split View.
  const overlay = isLeft ? [StyleSheet.absoluteFill, { right: -width }] : StyleSheet.absoluteFill;
  return (
    <NativeAnimated.View
      pointerEvents="box-none"
      style={[docked ? styles.dockedPanel : overlay, transform]}
    >
      {children}
    </NativeAnimated.View>
  );
}

// Explorer's allocation falls to zero at close. Retain the last painted width
// outside the row until dismissal, without reserving space or capturing taps.
function useDockFrame(isLeft: boolean, docked: boolean, visible: boolean, width: number) {
  const [lastWidth, setLastWidth] = useState(0);
  const onClosed = useCallback(() => setLastWidth(0), []);
  const explorer = isIPad && !isLeft;
  if (explorer && visible && width !== lastWidth) setLastWidth(width);
  const exiting = explorer && docked && !visible && lastWidth > 0;
  const frame = exiting ? [styles.exit, { width: lastWidth }] : docked && !visible && styles.hidden;
  return {
    frame,
    onClosed,
    width: exiting ? lastWidth : width,
    pointerEvents: exiting ? ("none" as const) : ("box-none" as const),
    overlayOffset: isIPad && isLeft ? 0 : -width,
  };
}

export function MobilePanelOverlay({
  children,
  closeGesture,
  panel,
  panelStyle,
  presentation = "overlay",
  dockVisible = false,
}: MobilePanelOverlayProps) {
  const { motionState, positionDriver } = useMobilePanelsRuntime();
  const { width: leftPanelWidth } = useLeadingRegionLayout();
  const { width: rightPanelWidth } = useTrailingRegionLayout();
  const showMobileAgent = usePanelStore((state) => state.showMobileAgent);
  const overlayOpen = useIsMobilePanelActive(panel);
  const inheritedCorners = useWindowChromeCorners();
  const docked = presentation === "dock";
  const isOpen = docked ? dockVisible : overlayOpen;
  const hostId = useId();
  const isLeft = panel === "agent-list";
  const width = isLeft ? leftPanelWidth : rightPanelWidth;

  const dock = useDockFrame(isLeft, docked, dockVisible, width);
  const motionStyles = usePanelMotionStyles(positionDriver, { isLeft, width, docked });
  const { dockedShared } = motionStyles;

  // Pointer ownership follows the UI-thread motionTarget, so a close swipe or tap lands as soon as
  // a panel starts opening and passes through as soon as it starts closing, without waiting for
  // React settle. It lives on nodes apart from the motion views, which belong to the driver.
  // Web gates the gesture host's CSS pointer-events; native gates the overlay inside it.
  const webHostAnimatedStyle = useAnimatedStyle(() => {
    if (!isWeb) return {};
    const isInteractive =
      dockedShared.value || isMobilePanelOverlayInteractive(motionState.value, panel);
    return { pointerEvents: isInteractive ? ("auto" as const) : ("none" as const) };
  }, [dockedShared, motionState, panel]);

  const overlayAnimatedStyle = useAnimatedStyle(() => {
    if (isWeb) return {};
    const isInteractive =
      dockedShared.value || isMobilePanelOverlayInteractive(motionState.value, panel);
    return { pointerEvents: isInteractive ? ("box-none" as const) : ("none" as const) };
  }, [dockedShared, motionState, panel]);

  const fillStyle = docked ? styles.dockedPanel : styles.overlay;
  const backdropStyle = useMemo(
    () => [styles.backdrop, motionStyles.backdrop],
    [motionStyles.backdrop],
  );
  const combinedPanelStyle = useMemo(
    () => [
      docked ? styles.dockedPanel : styles.panel,
      !docked && (isLeft ? { width, left: dock.overlayOffset } : { width, right: -width }),
      panelStyle,
      motionStyles.panel,
    ],
    [docked, isLeft, motionStyles.panel, panelStyle, dock.overlayOffset, width],
  );

  const content = (
    <PanelMotionView testID={`${panel}-panel`} style={combinedPanelStyle}>
      <WindowChromeRootRegion corners={docked ? inheritedCorners : "both"}>
        {children}
      </WindowChromeRootRegion>
    </PanelMotionView>
  );

  return (
    <GestureDetector gesture={closeGesture} touchAction="pan-y">
      {/* Fabric needs an always-mounted native host to attach the close handler while the
          retained panel content is hidden. nativeID keeps that host registered. */}
      <Animated.View
        accessibilityElementsHidden={!isOpen}
        collapsable={false}
        importantForAccessibility={isOpen ? "auto" : "no-hide-descendants"}
        nativeID={`${panel}-gesture-host-${hostId}`}
        pointerEvents={isWeb ? undefined : dock.pointerEvents}
        style={[docked ? styles.dock : styles.overlay, dock.frame, isWeb && webHostAnimatedStyle]}
      >
        {/* Native gates pointer interactivity here from UI-thread motionTarget while offscreen
            layout (`left: -width` / `right: -width` clipped by `overflow: "hidden"`) hides closed
            overlays without NativeAnimated opacity. Web hides closed overlays via `display: none`
            so offscreen DOM controls cannot take focus or pointer events. */}
        <Animated.View style={[fillStyle, isWeb ? motionStyles.overlay : overlayAnimatedStyle]}>
          <Pressable
            accessible={false}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            onPress={showMobileAgent}
            style={[StyleSheet.absoluteFill, docked && { display: "none" }]}
            testID={!docked && overlayOpen ? `${panel}-backdrop` : undefined}
          >
            <PanelMotionView pointerEvents="none" style={backdropStyle} />
          </Pressable>

          {isIPad ? (
            <TabletDock
              isLeft={isLeft}
              docked={docked}
              open={dockVisible}
              width={dock.width}
              onClosed={dock.onClosed}
            >
              {content}
            </TabletDock>
          ) : (
            content
          )}
        </Animated.View>
      </Animated.View>
    </GestureDetector>
  );
}

// Animated nodes take only these static native styles beside their animated ones.
// Theme values stay inline at call sites, avoiding Unistyles patching the same
// native node after Fabric commits.
const styles = StyleSheet.create({
  hidden: { display: "none" },
  exit: { position: "absolute", right: 0, top: 0, bottom: 0, overflow: "hidden" },
  dock: { flexShrink: 0, minHeight: 0 },
  dockedPanel: { flex: 1, minHeight: 0, overflow: "hidden" },
  overlay: {
    ...StyleSheet.absoluteFill,
    overflow: "hidden",
    zIndex: 1,
  },
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: "rgba(0, 0, 0, 0.5)",
  },
  panel: {
    position: "absolute",
    top: 0,
    bottom: 0,
    overflow: "hidden",
  },
});
