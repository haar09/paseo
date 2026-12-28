import { hasVideoHeader, VIDEO_LIMIT, videoExtension } from "@/attachments/video-format";
import { resolveAssistantImageSource } from "@/utils/assistant-image-source";
import { resolveMarkdownPreviewImageSource } from "./image-source";

type ReadVideoFile = (
  cwd: string,
  path: string,
  options: { maxBytes: number; timeout: number },
) => Promise<{ status: "modified"; bytes: Uint8Array } | { status: "not_modified" }>;

export async function readReplyVideo(
  source: string,
  workspaceRoot: string | undefined,
  read: ReadVideoFile,
) {
  const path = resolveMarkdownPreviewImageSource({ source, workspaceRoot, markdownPath: "" });
  const target = path && resolveAssistantImageSource({ source: path, workspaceRoot });
  if (!target || target.kind !== "file_rpc") return { kind: "failed" } as const;
  const extension = videoExtension(target.path);
  if (!extension) return { kind: "failed" } as const;

  try {
    const result = await read(target.cwd, target.path, {
      maxBytes: VIDEO_LIMIT,
      timeout: 120_000,
    });
    if (result.status !== "modified") return { kind: "failed" } as const;
    if (result.bytes.length > VIDEO_LIMIT) return { kind: "tooLarge" } as const;
    if (!hasVideoHeader(result.bytes, extension)) return { kind: "failed" } as const;
    return { kind: "loaded", bytes: result.bytes, extension } as const;
  } catch (error) {
    if (error instanceof Error && error.message.includes("File is too large to display")) {
      return { kind: "tooLarge" } as const;
    }
    throw error;
  }
}
