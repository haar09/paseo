export function previewRange(anchor: number, focus: number) {
  return { start: Math.min(anchor, focus), end: Math.max(anchor, focus) };
}

export function previewSelectionText<T>(
  rows: readonly T[],
  { start, end }: ReturnType<typeof previewRange>,
  text: (row: T) => string,
): string | null {
  if (start < 0 || end >= rows.length) return null;
  return rows
    .slice(start, end + 1)
    .map(text)
    .join("\n");
}
