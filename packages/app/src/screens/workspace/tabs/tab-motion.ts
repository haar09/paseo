import { Easing, FadeIn, FadeOut, ReduceMotion } from "react-native-reanimated";

const easeOut = Easing.bezier(0.23, 1, 0.32, 1);

// Lifecycle feedback is opacity-only, including with Reduce Motion enabled.
export const workspaceTabEnter = FadeIn.duration(160)
  .easing(easeOut)
  .withInitialValues({ opacity: 0.45 })
  .reduceMotion(ReduceMotion.Never);
export const workspaceTabExit = FadeOut.duration(120)
  .easing(easeOut)
  .reduceMotion(ReduceMotion.Never);
