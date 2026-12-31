import type { ReactNode } from "react";
import type { ViewProps } from "react-native";

export interface PreviewLinesProps<T> {
  rows: readonly T[];
  text: (row: T) => string;
  firstNumber?: number;
  children: ReactNode;
}

export interface PreviewLineProps extends Pick<ViewProps, "style" | "children"> {
  index: number;
}
