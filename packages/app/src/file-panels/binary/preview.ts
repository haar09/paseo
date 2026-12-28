import type { PluginFile } from "@getpaseo/plugin/client";
import { decodeUtf8 } from "@/utils/decode-utf8";

export interface ArchiveEntry {
  path: string;
  size: number;
}

export type BinaryPreview =
  | { kind: "zip"; total: number; entries: ArchiveEntry[] }
  | { kind: "invalidZip" }
  | { kind: "hex"; size: number; text: string }
  | { kind: "limit"; limit: number };

// PluginFile reads the entire file. Check size on every refresh and retain only display data.
export async function previewBinary({
  file,
  zip,
}: {
  file: Pick<PluginFile, "size" | "readBytes">;
  zip: boolean;
}): Promise<BinaryPreview> {
  const limit = (zip ? 16 : 1) * 1024 * 1024;
  if (file.size > limit) return { kind: "limit", limit };
  const bytes = await file.readBytes();
  if (bytes.length > limit) return { kind: "limit", limit };
  if (zip) return readZipDirectory(bytes) ?? { kind: "invalidZip" };
  const prefix = bytes.subarray(0, 512);
  const lines: string[] = [];
  for (let offset = 0; offset < prefix.length; offset += 8) {
    const row = Array.from(prefix.subarray(offset, offset + 8));
    const hex = row.map((byte) => byte.toString(16).padStart(2, "0")).join(" ");
    const ascii = row
      .map((byte) => (byte >= 32 && byte < 127 ? String.fromCharCode(byte) : "."))
      .join("");
    lines.push(`${offset.toString(16).padStart(4, "0")}  ${hex.padEnd(23)}  ${ascii}`);
  }
  return { kind: "hex", size: prefix.length, text: lines.join("\n") };
}

// Read the single-volume ZIP directory only. Never inflate payloads or open paths from the archive.
function readZipDirectory(bytes: Uint8Array): BinaryPreview | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const u16 = (offset: number) => view.getUint16(offset, true);
  const u32 = (offset: number) => view.getUint32(offset, true);
  // End of central directory has a fixed 22-byte header and a variable-length comment.
  const earliest = Math.max(0, bytes.length - 22 - 0xffff);
  for (let end = bytes.length - 22; end >= earliest; end--) {
    if (u32(end) !== 0x06054b50 || end + 22 + u16(end + 20) !== bytes.length) continue;
    const total = u16(end + 10);
    if (u32(end + 4) !== 0 || total === 0xffff || u16(end + 8) !== total) return null;
    let offset = u32(end + 16);
    if (offset + u32(end + 12) !== end) return null;

    const entries: ArchiveEntry[] = [];
    while (entries.length < Math.min(total, 1000)) {
      if (offset + 46 > end || u32(offset) !== 0x02014b50) return null;
      const size = u32(offset + 24);
      const nameLength = u16(offset + 28);
      const nameStart = offset + 46;
      const nameEnd = nameStart + nameLength;
      offset = nameEnd + u16(offset + 30) + u16(offset + 32);
      if (offset > end || nameLength === 0 || size === 0xffffffff) return null;
      const path = decodeUtf8(bytes.subarray(nameStart, Math.min(nameStart + 1024, nameEnd)));
      entries.push({ path: nameLength > 1024 ? `${path}…` : path, size });
    }
    if (entries.length === total && offset !== end) return null;
    return { kind: "zip", entries, total };
  }
  return null;
}
