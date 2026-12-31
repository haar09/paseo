import { Text, TextInput, type TextProps } from "react-native";

// A selectable RN paragraph only offers Copy for the entire paragraph on iOS.
// A read-only multiline UITextView supplies selection handles and the system edit menu.
export function PreviewText({ children, style, testID, accessibilityLabel }: TextProps) {
  return (
    <TextInput
      multiline
      readOnly
      scrollEnabled={false}
      showSoftInputOnFocus={false}
      dataDetectorTypes="none"
      testID={testID}
      accessibilityLabel={accessibilityLabel}
      style={[{ padding: 0 }, style]}
    >
      <Text>{children}</Text>
    </TextInput>
  );
}
