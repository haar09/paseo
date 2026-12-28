import { BinaryPanel } from "./binary";
import type { BuiltinFilePanelProps } from "./panels";

export function MediaPanel({ file }: Pick<BuiltinFilePanelProps, "file">) {
  return <BinaryPanel file={file} />;
}
