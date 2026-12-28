// @vitest-environment jsdom

import { act, fireEvent, render, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { RetainedPanelActivity } from "@/components/retained-panel";
import { FileHandle } from "./file/handle";
import { InMemoryFileSession } from "./file/testing";
import { MediaPanel } from "./media";

async function openMedia(path: string, bytes = new Uint8Array(4)) {
  const session = new InMemoryFileSession();
  session.put(path, bytes);
  const handle = new FileHandle(session, { cwd: "/repo", path }, `/repo/${path}`);
  handle.setObserving(true);
  await waitFor(() => expect(handle.getSnapshot().status).toBe("ready"));
  const view = render(
    <RetainedPanelActivity active>
      <MediaPanel file={handle.file} />
    </RetainedPanelActivity>,
  );
  return { view, session, file: handle.file };
}

describe("media preview", () => {
  it.each([
    ["clip.MP4", "video"],
    ["song.flac", "audio"],
  ])("opens %s with controls and follows changes on disk", async (path, tag) => {
    const { view, session } = await openMedia(path);
    const player = await view.findByLabelText(path);
    expect(player.localName).toBe(tag);
    expect(player.hasAttribute("controls")).toBe(true);
    expect(player.hasAttribute("autoplay")).toBe(false);
    expect(player.getAttribute("src")).toBe("blob:test/1");
    act(() => session.put(path, new Uint8Array(8)));
    await waitFor(() => expect(view.getByLabelText(path).getAttribute("src")).toBe("blob:test/2"));
  });

  it("releases the player when its tab becomes inactive", async () => {
    const path = "capture.mov";
    const { view, file } = await openMedia(path);
    await view.findByLabelText(path);
    view.rerender(
      <RetainedPanelActivity active={false}>
        <MediaPanel file={file} />
      </RetainedPanelActivity>,
    );
    expect(view.queryByLabelText(path)).toBeNull();
  });

  it("asks before downloading each large revision and rejects oversized transfers", async () => {
    const path = "movie.webm";
    const bytes = new Uint8Array(16 * 1024 * 1024 + 1);
    const { view, session } = await openMedia(path, bytes);
    const button = await view.findByText("panels.file.loadMedia");
    expect(session.createdUrls).toEqual([]);
    fireEvent.click(button);
    expect((await view.findByLabelText(path)).localName).toBe("video");
    act(() => session.put(path, bytes));
    await view.findByText("panels.file.loadMedia");
    act(() => session.put(path, new Uint8Array(64 * 1024 * 1024 + 1)));
    await view.findByText("panels.file.tooLargeToDisplay");
    expect(session.createdUrls).toEqual(["blob:test/1"]);
  });

  it("offers a retry on decoder failure and removes controls after deletion", async () => {
    const path = "song.ogg";
    const { view, session } = await openMedia(path);
    fireEvent.error(await view.findByLabelText(path));
    await view.findByText("panels.file.documentUnsupported");
    fireEvent.click(view.getByText("common.actions.retry"));
    expect((await view.findByLabelText(path)).localName).toBe("audio");
    act(() => session.remove(path));
    await view.findByText("panels.file.notFound");
    expect(view.queryByLabelText(path)).toBeNull();
  });
});
