// Device speechSynthesis playback, used while Kokoro downloads, when Kokoro
// cannot load, or when the user picks a device voice.

import { isAppleMobile } from "./audio-unlock";

export type DeviceVoice = {
  id: string;
  name: string;
  lang: string;
};

function voiceId(voice: SpeechSynthesisVoice) {
  return `${voice.name}::${voice.lang}`;
}

export function deviceSpeechAvailable() {
  return typeof window !== "undefined" && "speechSynthesis" in window;
}

export function waitForDeviceVoices(): Promise<SpeechSynthesisVoice[]> {
  if (!deviceSpeechAvailable()) return Promise.resolve([]);
  const existing = window.speechSynthesis.getVoices();
  if (existing.length) return Promise.resolve(existing);
  return new Promise((resolve) => {
    const done = () => {
      window.speechSynthesis.removeEventListener("voiceschanged", done);
      resolve(window.speechSynthesis.getVoices());
    };
    window.speechSynthesis.addEventListener("voiceschanged", done);
    window.setTimeout(done, 800);
  });
}

export async function listDeviceVoices(): Promise<DeviceVoice[]> {
  const voices = await waitForDeviceVoices();
  return voices
    .map((voice) => ({ id: voiceId(voice), name: voice.name, lang: voice.lang }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function pickDefaultDeviceVoice(voices: DeviceVoice[], current?: string) {
  if (current && voices.some((voice) => voice.id === current)) return current;
  return (
    voices.find((voice) => /en-GB/i.test(voice.lang) && /male|daniel|george|arthur|ryan/i.test(voice.name))?.id ??
    voices.find((voice) => voice.lang.toLowerCase().startsWith("en-gb"))?.id ??
    voices.find((voice) => voice.lang.toLowerCase().startsWith("en"))?.id ??
    voices[0]?.id
  );
}

let liveUtterance: SpeechSynthesisUtterance | null = null;
let speechUnlocked = false;
let lastCancelAt = 0;

function speechBusy() {
  if (!deviceSpeechAvailable()) return false;
  return window.speechSynthesis.speaking || window.speechSynthesis.pending;
}

/** iOS drops speak() unless the first utterance starts inside the tap handler. */
export function primeSpeechFromGesture() {
  if (!deviceSpeechAvailable() || speechUnlocked) return;
  try {
    window.speechSynthesis.resume();
    const unlock = new SpeechSynthesisUtterance(" ");
    unlock.volume = 0;
    unlock.rate = 2;
    unlock.onend = () => {
      if (liveUtterance === unlock) liveUtterance = null;
    };
    liveUtterance = unlock;
    window.speechSynthesis.speak(unlock);
    speechUnlocked = true;
  } catch {
    // If the unlock utterance fails, the next real speak() still runs in-gesture when possible.
  }
}

export function cancelDeviceSpeech() {
  if (!deviceSpeechAvailable()) return;
  // Safari can drop the utterance queued immediately after cancel(). Skip idle cancels.
  if (speechBusy()) {
    window.speechSynthesis.cancel();
    lastCancelAt = Date.now();
  }
  liveUtterance = null;
}

export function pauseDeviceSpeech() {
  if (deviceSpeechAvailable() && window.speechSynthesis.speaking) window.speechSynthesis.pause();
}

export function resumeDeviceSpeech() {
  if (deviceSpeechAvailable() && window.speechSynthesis.paused) window.speechSynthesis.resume();
}

export async function speakDeviceChunk(
  text: string,
  options: { voiceId?: string; rate?: number },
  signal: { cancelled: () => boolean },
): Promise<void> {
  if (!deviceSpeechAvailable()) throw new Error("Device speech is not available in this browser.");
  const voices = window.speechSynthesis.getVoices();
  if (signal.cancelled()) return;

  await new Promise<void>((resolve, reject) => {
    const utterance = new SpeechSynthesisUtterance(text);
    const match = options.voiceId
      ? voices.find((voice) => voiceId(voice) === options.voiceId)
      : undefined;
    if (match) utterance.voice = match;
    utterance.rate = options.rate ?? 1;
    let settled = false;
    const finish = (error?: Error) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(watchdog);
      if (liveUtterance === utterance) liveUtterance = null;
      if (error) reject(error);
      else resolve();
    };
    // Some WebKit builds leave speaking=true and never fire end. Do not stall the queue.
    const watchdogMs = Math.max(5000, Math.round((text.length * 180) / Math.max(0.5, options.rate ?? 1)));
    const watchdog = window.setTimeout(() => finish(), watchdogMs);
    utterance.onend = () => {
      if (!signal.cancelled()) finish();
      else finish();
    };
    utterance.onerror = (event) => {
      if (signal.cancelled() || event.error === "canceled" || event.error === "interrupted") finish();
      else finish(new Error(event.error || "Device speech failed."));
    };
    if (signal.cancelled()) {
      finish();
      return;
    }

    const start = () => {
      if (signal.cancelled()) {
        finish();
        return;
      }
      try {
        window.speechSynthesis.resume();
      } catch {
        // Resume is best-effort; speak() still needs to run.
      }
      liveUtterance = utterance;
      window.speechSynthesis.speak(utterance);
      speechUnlocked = true;
    };

    // After cancel(), iOS Safari can ignore a speak() in the same turn.
    // The first utterance still starts inside the tap; later jumps can wait
    // because the gesture restriction is already lifted.
    if (isAppleMobile() && Date.now() - lastCancelAt < 250) {
      window.setTimeout(start, 60);
      return;
    }
    start();
  });
}
