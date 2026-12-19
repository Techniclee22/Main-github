// iOS Safari only allows audio after a user gesture. Unlock Web Audio and
// speechSynthesis synchronously inside the tap handler, before any await.

type WebkitWindow = Window & { webkitAudioContext?: typeof AudioContext };

let sharedCtx: AudioContext | null = null;
let unlocked = false;

export function isAppleMobile() {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent || "";
  const iOS = /iP(hone|ad|od)/.test(ua);
  const iPadOs = navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1;
  return iOS || iPadOs;
}

export function getAudioContext() {
  if (typeof window === "undefined") return null;
  if (!sharedCtx) {
    const Ctor = window.AudioContext || (window as WebkitWindow).webkitAudioContext;
    if (!Ctor) return null;
    sharedCtx = new Ctor();
  }
  return sharedCtx;
}

export function audioUnlockState() {
  const ctx = sharedCtx;
  return {
    unlocked,
    contextState: ctx?.state ?? "missing",
    currentTime: ctx?.currentTime ?? 0,
    sampleRate: ctx?.sampleRate ?? 0,
  };
}

/** Call synchronously from click/tap. Safe to call more than once. */
export function unlockAudioFromGesture() {
  const ctx = getAudioContext();
  if (ctx) {
    if (ctx.state === "suspended") {
      void ctx.resume().catch(() => {
        // Headless WebKit can reject resume when no audio device is present.
      });
    }
    try {
      const buffer = ctx.createBuffer(1, 1, ctx.sampleRate || 22050);
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(ctx.destination);
      source.start(0);
    } catch {
      // Some WebKit builds throw if the context is not yet running.
    }
  }
  if (typeof window !== "undefined" && window.speechSynthesis) {
    try {
      window.speechSynthesis.resume();
    } catch {
      // Ignore resume failures before any utterance exists.
    }
  }
  unlocked = true;
  return ctx;
}
