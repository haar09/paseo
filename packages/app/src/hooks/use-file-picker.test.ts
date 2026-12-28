import { describe, expect, it } from "vitest";
import { FileUploadTooLargeError, RELAY_UPLOAD_MAX_BYTES } from "@/attachments/upload-limit";
import {
  type PickedFileAccess,
  selectedFileFromPickerAsset,
  splitLibraryAssets,
} from "./use-file-picker";

const LIMIT = RELAY_UPLOAD_MAX_BYTES;

function fakeFiles(cachedSize: number): PickedFileAccess & { reads: string[] } {
  const reads: string[] = [];
  return {
    reads,
    size: () => cachedSize,
    bytes: async (uri) => {
      reads.push(uri);
      return new Uint8Array([1, 2, 3]);
    },
  };
}

function pick(input: { size: number | undefined; files: PickedFileAccess }) {
  return selectedFileFromPickerAsset({
    asset: {
      name: "video.mp4",
      mimeType: "video/mp4",
      size: input.size,
      uri: "file:///cache/video.mp4",
    },
    files: input.files,
  });
}

describe("native document picker files", () => {
  it("rejects a pick over the upload limit without reading it", async () => {
    const files = fakeFiles(0);

    await expect(pick({ size: LIMIT + 1, files }).readBytes(LIMIT)).rejects.toThrow(
      FileUploadTooLargeError,
    );
    expect(files.reads).toEqual([]);
  });

  it.each([undefined, 0])(
    "rejects an oversized pick the picker reported as %s without reading it",
    async (size) => {
      const files = fakeFiles(LIMIT + 1);

      await expect(pick({ size, files }).readBytes(LIMIT)).rejects.toThrow(FileUploadTooLargeError);
      expect(files.reads).toEqual([]);
    },
  );

  it("reads a pick the picker did not size when its cached copy is within the limit", async () => {
    const files = fakeFiles(LIMIT);

    await expect(pick({ size: undefined, files }).readBytes(LIMIT)).resolves.toEqual(
      new Uint8Array([1, 2, 3]),
    );
    expect(files.reads).toEqual(["file:///cache/video.mp4"]);
  });

  it("reads a pick at the upload limit", async () => {
    const files = fakeFiles(0);

    await expect(pick({ size: LIMIT, files }).readBytes(LIMIT)).resolves.toEqual(
      new Uint8Array([1, 2, 3]),
    );
    expect(files.reads).toEqual(["file:///cache/video.mp4"]);
  });

  it("reads an oversized pick when the connection has no limit", async () => {
    const files = fakeFiles(0);

    await expect(pick({ size: LIMIT + 1, files }).readBytes(null)).resolves.toEqual(
      new Uint8Array([1, 2, 3]),
    );
  });
});

describe("iOS photo library attachments", () => {
  it("keeps stills on the image path and uploads the original movie as a file", async () => {
    const files = fakeFiles(3);
    const photo = { type: "image", uri: "file:///cache/a.heic", mimeType: "image/heic" };
    const movie = {
      type: "video",
      uri: "file:///cache/movie.mov",
      fileName: "IMG_0999.MOV",
      fileSize: 3,
    };
    const { images, videos } = splitLibraryAssets([photo, movie], files);
    expect(images).toEqual([photo]);
    expect(videos).toHaveLength(1);
    expect(videos[0]).toMatchObject({ fileName: "IMG_0999.MOV", mimeType: "video/quicktime" });
    expect(files.reads).toEqual([]);
    await expect(videos[0]!.readBytes(LIMIT)).resolves.toEqual(new Uint8Array([1, 2, 3]));
    expect(files.reads).toEqual([movie.uri]);
  });

  it("handles missing metadata and rejects oversize videos before reading", async () => {
    const files = fakeFiles(0);
    const { images, videos } = splitLibraryAssets(
      [
        { uri: "file:///cache/one.mp4", mimeType: "video/mp4", fileSize: LIMIT + 1 },
        {
          uri: "file:///cache/two.mov",
          type: "video",
          fileName: null,
          mimeType: "application/octet-stream",
        },
      ],
      files,
    );
    expect(images).toEqual([]);
    expect(videos[0]).toMatchObject({ fileName: "one.mp4", mimeType: "video/mp4" });
    expect(videos[1]).toMatchObject({ fileName: "two.mov", mimeType: "video/quicktime" });
    await expect(videos[0]!.readBytes(LIMIT)).rejects.toThrow(FileUploadTooLargeError);
    expect(files.reads).toEqual([]);
  });
});
