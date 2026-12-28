import { resolveAssistantImageSource } from "@/utils/assistant-image-source";
import { resolveMarkdownPreviewImageSource } from "./image-source";

export const REPLY_VIDEO_LIMIT = 64 * 1024 * 1024;

type ReadVideoFile = (
  cwd: string,
  path: string,
  options: { maxBytes: number; timeout: number },
) => Promise<{ status: "modified"; bytes: Uint8Array } | { status: "not_modified" }>;

function hasVideoHeader(bytes: Uint8Array, extension: string) {
  if (extension === "webm") {
    return bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3;
  }
  if (bytes.length < 12) return false;
  const atom = String.fromCharCode(...bytes.subarray(4, 8));
  return atom === "ftyp" || (extension === "mov" && ["moov", "mdat", "wide"].includes(atom));
}

export async function readReplyVideo(
  source: string,
  workspaceRoot: string | undefined,
  read: ReadVideoFile,
) {
  const path = resolveMarkdownPreviewImageSource({ source, workspaceRoot, markdownPath: "" });
  const target = path && resolveAssistantImageSource({ source: path, workspaceRoot });
  if (!target || target.kind !== "file_rpc") return { kind: "failed" } as const;
  const extension = /\.(mp4|mov|m4v|webm)$/i.exec(target.path)?.[1]?.toLowerCase();
  if (!extension) return { kind: "failed" } as const;

  try {
    const result = await read(target.cwd, target.path, {
      maxBytes: REPLY_VIDEO_LIMIT,
      timeout: 120_000,
    });
    if (result.status !== "modified") return { kind: "failed" } as const;
    if (result.bytes.length > REPLY_VIDEO_LIMIT) return { kind: "tooLarge" } as const;
    if (!hasVideoHeader(result.bytes, extension)) return { kind: "failed" } as const;
    return { kind: "loaded", bytes: result.bytes, extension } as const;
  } catch (error) {
    if (error instanceof Error && error.message.includes("File is too large to display")) {
      return { kind: "tooLarge" } as const;
    }
    throw error;
  }
}
