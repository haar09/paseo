import { describe, expect, it } from "vitest";
import { previewRange, previewSelectionText } from "./preview-selection";

describe("preview line selection", () => {
  const rows = ["skip", "  const şehir = 'İzmir 🌿';  ", "", "\treturn şehir;", "skip"];

  it("copies only the touched line without trimming or appending a newline", () => {
    const range = previewRange(1, 1);
    expect(previewSelectionText(rows, range, String)).toBe("  const şehir = 'İzmir 🌿';  ");
  });

  it("keeps blank lines and indentation in either direction without copying the gutter", () => {
    const tokens = rows.map((text, i) => ({ number: i + 74, text }));
    for (const range of [previewRange(1, 3), previewRange(3, 1)]) {
      expect(previewSelectionText(tokens, range, (line) => line.text)).toBe(
        "  const şehir = 'İzmir 🌿';  \n\n\treturn şehir;",
      );
    }
  });

  it("skips a range removed by a refreshed preview", () => {
    expect(previewSelectionText(rows, previewRange(3, 5), String)).toBeNull();
  });
});
