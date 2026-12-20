type MediaHandlers = {
  play: () => void;
  pause: () => void;
  previous: () => void;
  next: () => void;
  stop: () => void;
};

export function mediaSessionAvailable() {
  return typeof navigator !== "undefined" && "mediaSession" in navigator;
}

export function updateMediaSession(input: {
  title: string;
  page: number;
  pageCount: number;
  state: "playing" | "paused" | "none";
}) {
  if (!mediaSessionAvailable()) return;
  const session = navigator.mediaSession;
  session.metadata = new MediaMetadata({
    title: input.title || "Read to Me",
    artist: "Read to Me",
    album: `Page ${Math.max(1, input.page)} of ${Math.max(1, input.pageCount)}`,
  });
  session.playbackState = input.state;
}

export function bindMediaSession(handlers: MediaHandlers) {
  if (!mediaSessionAvailable()) return () => {};
  const session = navigator.mediaSession;
  const actions: [MediaSessionAction, () => void][] = [
    ["play", handlers.play],
    ["pause", handlers.pause],
    ["previoustrack", handlers.previous],
    ["nexttrack", handlers.next],
    ["stop", handlers.stop],
  ];
  for (const [action, handler] of actions) {
    try {
      session.setActionHandler(action, handler);
    } catch {
      // Some browsers reject an action they do not support.
    }
  }
  return () => {
    for (const [action] of actions) {
      try {
        session.setActionHandler(action, null);
      } catch {
        // Ignore unsupported actions on teardown.
      }
    }
    session.playbackState = "none";
    session.metadata = null;
  };
}
