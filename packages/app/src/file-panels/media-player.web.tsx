import type { MediaPlayerProps } from "./media-player";

const videoStyle = { width: "100%", height: "100%", objectFit: "contain" } as const;
const audioStyle = { width: "100%", maxWidth: 480, margin: "auto" };

// A detached audio element can keep playing after the tab disappears.
function pauseOnDetach(element: HTMLMediaElement | null) {
  if (!element) return;
  return () => {
    if (!element.paused) element.pause();
  };
}

export function MediaPlayer({ url, name, video, onError }: MediaPlayerProps) {
  const shared = { ref: pauseOnDetach, controls: true, src: url, "aria-label": name, onError };
  return video ? (
    <video {...shared} playsInline style={videoStyle} />
  ) : (
    <audio {...shared} style={audioStyle} />
  );
}
