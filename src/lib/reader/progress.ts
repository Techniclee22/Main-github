// Saved reading place. Only a fingerprint and playback settings are stored.
// File bytes and document text never go into localStorage.

const STORE_KEY = "rtm-progress-v1";
const SAMPLE_KEY_STORE = "rtm-sample-key";
const MAX_DOCS = 40;

export type SavedProgress = {
  sentenceId: number;
  page: number;
  voice: string;
  speed: number;
  updated: number;
};

type Store = Record<string, SavedProgress>;

export async function fingerprintBytes(bytes: ArrayBuffer, size: number, kind: string) {
  const head = bytes.byteLength > 65536 ? bytes.slice(0, 65536) : bytes;
  const digest = await crypto.subtle.digest("SHA-256", head);
  return `${kind}:${size}:${hex(digest)}`;
}

export async function fingerprintText(text: string, kind: string, name: string) {
  const encoded = new TextEncoder().encode(`${kind}\n${name}\n${text}`);
  const digest = await crypto.subtle.digest("SHA-256", encoded);
  return `${kind}:${encoded.byteLength}:${hex(digest)}`;
}

export function readCachedSampleKey() {
  try {
    return localStorage.getItem(SAMPLE_KEY_STORE) || "";
  } catch {
    return "";
  }
}

export function writeCachedSampleKey(key: string) {
  if (!key) return;
  try {
    localStorage.setItem(SAMPLE_KEY_STORE, key);
  } catch {
    // Private mode should not block reading.
  }
}

export function readProgress(id: string): SavedProgress | null {
  const saved = readStore()[id];
  if (!saved) return null;
  if (!Number.isInteger(saved.sentenceId) || saved.sentenceId < 0) return null;
  if (!Number.isFinite(saved.page) || saved.page < 1) return null;
  if (typeof saved.voice !== "string" || typeof saved.speed !== "number") return null;
  return saved;
}

export function writeProgress(id: string, progress: Omit<SavedProgress, "updated">) {
  if (!id) return;
  const store = readStore();
  store[id] = { ...progress, updated: Date.now() };
  const ids = Object.keys(store).sort((a, b) => store[b].updated - store[a].updated);
  for (const stale of ids.slice(MAX_DOCS)) delete store[stale];
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(store));
  } catch {
    // Private mode or a full store should not stop reading.
  }
}

function readStore(): Store {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Store;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function hex(buffer: ArrayBuffer) {
  return [...new Uint8Array(buffer)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
