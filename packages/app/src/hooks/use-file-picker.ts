import type { ExpoImagePickerAssetLike } from "./picked-image-normalizer";
import { useCallback, useRef } from "react";
import * as DocumentPicker from "expo-document-picker";
import { File } from "expo-file-system";
import { getDesktopHost, isElectronRuntime } from "@/desktop/host";
import { isWeb } from "@/constants/platform";
import { getMimeTypeFromPath } from "@/attachments/file-types";
import { assertUploadSize } from "@/attachments/upload-limit";
import {
  selectedFileFromDesktopPath,
  selectedFileFromWebFile,
  type SelectedFile,
} from "@/attachments/selected-file";

async function pickFilesWithDesktopDialog(): Promise<SelectedFile[] | null> {
  const dialog = getDesktopHost()?.dialog;
  const dialogOpen = dialog?.open;
  if (typeof dialogOpen !== "function") {
    throw new Error("Desktop dialog API is not available.");
  }

  const selection = await dialogOpen({
    directory: false,
    multiple: true,
  });

  if (!selection) {
    return null;
  }

  const paths = Array.isArray(selection) ? selection : [selection];
  if (paths.length === 0) {
    return null;
  }

  return paths.map((path) => selectedFileFromDesktopPath(path));
}

function pickFilesWithWebInput(): Promise<SelectedFile[] | null> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.multiple = true;
    input.style.display = "none";

    input.addEventListener("change", async () => {
      const files = Array.from(input.files ?? []);
      if (files.length === 0) {
        resolve(null);
        return;
      }

      resolve(files.map(selectedFileFromWebFile));
    });

    input.addEventListener("cancel", () => {
      resolve(null);
    });

    document.body.appendChild(input);
    input.click();

    // Clean up after a short delay to allow the change event to fire
    setTimeout(() => {
      input.remove();
    }, 60_000);
  });
}

async function pickFilesWithDocumentPicker(): Promise<SelectedFile[] | null> {
  const result = await DocumentPicker.getDocumentAsync({
    multiple: true,
    copyToCacheDirectory: true,
  });

  if (result.canceled || result.assets.length === 0) {
    return null;
  }

  return result.assets.map((asset) => selectedFileFromPickerAsset({ asset, files: nativeFiles }));
}

export interface PickedFileAccess {
  size(uri: string): number;
  bytes(uri: string): Promise<Uint8Array>;
}

const nativeFiles: PickedFileAccess = {
  size: (uri) => new File(uri).size,
  bytes: (uri) => new File(uri).bytes(),
};

export function selectedFileFromPickerAsset(input: {
  asset: Pick<DocumentPicker.DocumentPickerAsset, "name" | "mimeType" | "size" | "uri">;
  files: PickedFileAccess;
}): SelectedFile {
  const { asset, files } = input;
  return {
    fileName: asset.name,
    mimeType: asset.mimeType ?? getMimeTypeFromPath(asset.name),
    readBytes: async (maxBytes) => {
      // Android File.bytes() holds the whole file in the Java heap, so an oversized file must be
      // rejected before it is read. The picker reports no size on Android when the provider has
      // none, and 0 on iOS when it cannot stat the file, so fall back to the cached copy.
      const size = asset.size || files.size(asset.uri);
      assertUploadSize({ fileName: asset.name, size, maxBytes });
      return files.bytes(asset.uri);
    },
  };
}

type LibraryAsset = ExpoImagePickerAssetLike & { type?: string | null; fileSize?: number };

const videoTypes: Record<string, string> = {
  mov: "video/quicktime",
  mp4: "video/mp4",
  m4v: "video/x-m4v",
  webm: "video/webm",
};

export function splitLibraryAssets(
  assets: readonly LibraryAsset[],
  files: PickedFileAccess = nativeFiles,
) {
  const images: LibraryAsset[] = [];
  const videos: SelectedFile[] = [];
  for (const asset of assets) {
    const cachedName = asset.uri.split("/").pop()?.split(/[?#]/)[0];
    const name = asset.fileName?.trim() || cachedName || "video";
    const extension = /\.(mov|mp4|m4v|webm)$/i.exec(name)?.[1]?.toLowerCase();
    const isVideo =
      asset.type === "video" || asset.mimeType?.startsWith("video/") || (!asset.type && extension);
    if (!isVideo) {
      images.push(asset);
      continue;
    }

    const mimeType = asset.mimeType?.startsWith("video/")
      ? asset.mimeType
      : (videoTypes[extension ?? ""] ?? "video/mp4");
    videos.push(
      selectedFileFromPickerAsset({
        asset: { uri: asset.uri, name, mimeType, size: asset.fileSize },
        files,
      }),
    );
  }
  return { images, videos };
}

export function useFilePicker() {
  const isPickingRef = useRef(false);

  const pickFiles = useCallback(async (): Promise<SelectedFile[] | null> => {
    if (isPickingRef.current) {
      return null;
    }
    isPickingRef.current = true;

    try {
      if (isWeb && isElectronRuntime()) {
        return await pickFilesWithDesktopDialog();
      }

      if (isWeb) {
        return await pickFilesWithWebInput();
      }

      return await pickFilesWithDocumentPicker();
    } catch (error) {
      console.error("[FilePicker] Failed to pick files:", error);
      throw error;
    } finally {
      isPickingRef.current = false;
    }
  }, []);

  return { pickFiles };
}
