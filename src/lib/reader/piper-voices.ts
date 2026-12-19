export const DEFAULT_PIPER_VOICE = "en_GB-alan-medium";

export const PIPER_VOICES = [
  {
    id: "en_GB-alan-medium",
    label: "Alan (British male)",
    downloadLabel: "British Male (Piper)",
    bytes: 31951609,
  },
  {
    id: "en_GB-northern_english_male-medium",
    label: "Northern English male",
    downloadLabel: "Northern English Male (Piper)",
    bytes: 18681752,
  },
  {
    id: "en_GB-alan-low",
    label: "Alan low (British male)",
    downloadLabel: "British Male Low (Piper)",
    bytes: 18657565,
  },
] as const;

export type PiperVoiceId = (typeof PIPER_VOICES)[number]["id"];

export function isPiperVoice(id: string): id is PiperVoiceId {
  return PIPER_VOICES.some((voice) => voice.id === id);
}

export function piperVoice(id: string) {
  return PIPER_VOICES.find((voice) => voice.id === id) ?? PIPER_VOICES[0];
}

export function formatMb(bytes: number) {
  return (bytes / (1024 * 1024)).toFixed(1);
}
