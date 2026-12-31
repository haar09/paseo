import { hitTestDiffDocument, selectCellSource, selectedSourceText } from "./hit-testing";
import type { DiffDocumentModel, DiffFileSection, DiffHit } from "./types";

export function hitTestDiffBodyPoint(input: {
  model: DiffDocumentModel;
  file: DiffFileSection;
  locationX: number;
  locationY: number;
  horizontalOffset: number;
}): DiffHit | null {
  return hitTestDiffDocument({
    model: input.model,
    x: input.locationX,
    documentY: input.file.bodyTop + input.locationY,
    horizontalOffset: input.horizontalOffset,
  });
}

export function nativeDiffLineText(model: DiffDocumentModel, hit: DiffHit | null): string | null {
  if (hit?.kind !== "cell") return null;
  return selectedSourceText(model, selectCellSource(model, hit.position));
}
