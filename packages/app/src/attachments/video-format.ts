import { mediaFileName } from "./media-file-name";

export const VIDEO_LIMIT = 64 * 1024 * 1024;

export function videoExtension(path: string) {
  return /\.(mp4|mov|m4v|webm)$/i.exec(path.split(/[?#]/, 1)[0] ?? "")?.[1]?.toLowerCase();
}

export function videoExportName(path: string) {
  const extension = videoExtension(path);
  return extension ? mediaFileName(path, extension) : null;
}

export function hasVideoHeader(bytes: Uint8Array, extension: string) {
  if (extension === "webm") {
    return bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3;
  }
  if (bytes.length < 12) return false;
  const atom = String.fromCharCode(...bytes.subarray(4, 8));
  return atom === "ftyp" || (extension === "mov" && ["moov", "mdat", "wide"].includes(atom));
}
