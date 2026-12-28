import { describe, expect, it } from "vitest";
import { previewBinary } from "./preview";

// A deflated archive with a directory, a UTF-8 path and an archive comment.
const zip = Buffer.from(
  "UEsDBBQAAAAIAKuTnF0AAAAAAgAAAAAAAAAHAAAAZm9sZGVyLwMAUEsDBBQAAAgIAKuTnF0HJzoUIAAAAIgTAAAQAAAAZm9sZGVyL8Sww6dlLnR4dO3EoQ0AAAgDsPf2CG4J/zuuwLWimXYjSZIkSZIk6bMDUEsBAhQDFAAAAAgAq5OcXQAAAAACAAAAAAAAAAcAAAAAAAAAAAAQAP1BAAAAAGZvbGRlci9QSwECFAMUAAAICACrk5xdByc6FCAAAACIEwAAEAAAAAAAAAAAAAAAgAEnAAAAZm9sZGVyL8Sww6dlLnR4dFBLBQYAAAAAAgACAHMAAAB1AAAABwBjb21tZW50",
  "base64",
);

describe("ZIP preview", () => {
  it("lists directory paths and original sizes from the central directory", async () => {
    expect(
      await previewBinary({ file: { size: zip.length, readBytes: async () => zip }, zip: true }),
    ).toEqual({
      kind: "zip",
      total: 2,
      entries: [
        { path: "folder/", size: 0 },
        { path: "folder/İçe.txt", size: 5000 },
      ],
    });
  });

  it("handles an empty archive", async () => {
    const bytes = new Uint8Array(22);
    bytes.set([0x50, 0x4b, 5, 6]);
    expect(
      await previewBinary({
        file: { size: bytes.length, readBytes: async () => bytes },
        zip: true,
      }),
    ).toEqual({
      kind: "zip",
      total: 0,
      entries: [],
    });
  });

  it("rejects archives with truncated comments and out-of-range file names", async () => {
    const corrupt = Buffer.from(zip);
    const offset = corrupt.indexOf(Buffer.from([0x50, 0x4b, 1, 2]));
    corrupt.writeUInt16LE(0xffff, offset + 28);
    for (const bytes of [zip.subarray(0, -1), corrupt, new Uint8Array(0)]) {
      expect(
        await previewBinary({
          file: { size: bytes.length, readBytes: async () => bytes },
          zip: true,
        }),
      ).toEqual({
        kind: "invalidZip",
      });
    }
  });
});

it("skips the transfer for oversized binary files", async () => {
  for (const archive of [false, true]) {
    const file = {
      size: 32 * 1024 * 1024,
      async readBytes(): Promise<Uint8Array> {
        throw new Error("Unexpected read");
      },
    };
    expect((await previewBinary({ file, zip: archive })).kind).toBe("limit");
  }
});

it("shows only the first 512 bytes, with offsets and printable ASCII", async () => {
  const bytes = new Uint8Array(513);
  bytes.set([0, 0x41, 0x20, 0x7e, 0x7f, 0xff, 0x42, 0x43]);
  const preview = await previewBinary({
    file: { size: bytes.length, readBytes: async () => bytes },
    zip: false,
  });
  expect(preview.kind).toBe("hex");
  if (preview.kind !== "hex") throw new Error("Expected hex");
  expect(preview.size).toBe(512);
  const lines = preview.text.split("\n");
  expect(lines).toHaveLength(64);
  expect(lines[0]).toBe("0000  00 41 20 7e 7f ff 42 43  .A ~..BC");
  expect(lines.at(-1)).toBe("01f8  00 00 00 00 00 00 00 00  ........");
});
