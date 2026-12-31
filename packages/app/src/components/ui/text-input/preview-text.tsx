import { Text, type TextProps } from "react-native";

export function PreviewText(props: TextProps) {
  return <Text selectable {...props} />;
}
