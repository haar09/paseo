import { View } from "react-native";
import type { PreviewLinesProps, PreviewLineProps } from "./preview-lines.types";

export function PreviewLines<T>({ children }: PreviewLinesProps<T>) {
  return children;
}

export function PreviewLine({ children, style }: PreviewLineProps) {
  return <View style={style}>{children}</View>;
}
