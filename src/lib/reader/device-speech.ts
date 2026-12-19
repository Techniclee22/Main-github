// Device speechSynthesis playback, used while Kokoro downloads, when Kokoro
// cannot load, or when the user picks a device voice.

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

export function cancelDeviceSpeech() {
  if (deviceSpeechAvailable()) window.speechSynthesis.cancel();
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
  const voices = await waitForDeviceVoices();
  if (signal.cancelled()) return;

  await new Promise<void>((resolve, reject) => {
    const utterance = new SpeechSynthesisUtterance(text);
    const match = options.voiceId
      ? voices.find((voice) => voiceId(voice) === options.voiceId)
      : undefined;
    if (match) utterance.voice = match;
    utterance.rate = options.rate ?? 1;
    utterance.onend = () => resolve();
    utterance.onerror = (event) => {
      if (event.error === "canceled" || event.error === "interrupted") resolve();
      else reject(new Error(event.error || "Device speech failed."));
    };
    const start = () => {
      if (signal.cancelled()) {
        resolve();
        return;
      }
      window.speechSynthesis.speak(utterance);
    };
    // First utterance should start in the gesture turn when voices are already known.
    if (voices.length) start();
    else window.setTimeout(start, 40);
  });
}
