export const DEFAULT_KOKORO_VOICE = "bm_george";

export const KOKORO_VOICES = [
  { id: "bm_george", label: "George (British male)" },
  { id: "bm_daniel", label: "Daniel (British male)" },
  { id: "bm_fable", label: "Fable (British male)" },
  { id: "bm_lewis", label: "Lewis (British male)" },
  { id: "bf_emma", label: "Emma (British female)" },
  { id: "bf_alice", label: "Alice (British female)" },
  { id: "bf_isabella", label: "Isabella (British female)" },
  { id: "bf_lily", label: "Lily (British female)" },
  { id: "af_heart", label: "Heart (US female)" },
  { id: "af_bella", label: "Bella (US female)" },
  { id: "af_nicole", label: "Nicole (US female)" },
  { id: "af_sarah", label: "Sarah (US female)" },
  { id: "af_sky", label: "Sky (US female)" },
  { id: "af_alloy", label: "Alloy (US female)" },
  { id: "af_aoede", label: "Aoede (US female)" },
  { id: "af_jessica", label: "Jessica (US female)" },
  { id: "af_kore", label: "Kore (US female)" },
  { id: "af_nova", label: "Nova (US female)" },
  { id: "af_river", label: "River (US female)" },
  { id: "am_michael", label: "Michael (US male)" },
  { id: "am_adam", label: "Adam (US male)" },
  { id: "am_echo", label: "Echo (US male)" },
  { id: "am_eric", label: "Eric (US male)" },
  { id: "am_fenrir", label: "Fenrir (US male)" },
  { id: "am_liam", label: "Liam (US male)" },
  { id: "am_onyx", label: "Onyx (US male)" },
  { id: "am_puck", label: "Puck (US male)" },
  { id: "am_santa", label: "Santa (US male)" },
] as const;

export type KokoroVoiceId = (typeof KOKORO_VOICES)[number]["id"];
export type VoiceEngine = "kokoro" | "piper" | "device";

export function isKokoroVoice(id: string): id is KokoroVoiceId {
  return KOKORO_VOICES.some((voice) => voice.id === id);
}
