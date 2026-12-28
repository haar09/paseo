import { getFileNameFromPath } from "./utils";

/** A Markdown label can include paths, URL parameters or text that looks like an extension. */
export function mediaFileName(fileName: string | null | undefined, extension: string): string {
  const name = getFileNameFromPath(fileName?.split(/[?#]/, 1)[0]) ?? "";
  const stem = name
    .replace(/\.[^.]*$/, "")
    .replace(/[^\p{L}\p{M}\p{N} _-]/gu, "_")
    .trim();
  return `${stem.slice(0, 60) || "Paseo"}.${extension}`;
}
