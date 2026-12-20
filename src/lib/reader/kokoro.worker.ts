/// <reference lib="webworker" />
// Kokoro-82M in a worker so synthesis never blocks the UI.
import { KokoroTTS, env } from "kokoro-js";
import { env as hubEnv } from "@huggingface/transformers";

const MODEL_ID = "onnx-community/Kokoro-82M-v1.0-ONNX";
let tts: KokoroTTS | null = null;
let loading: Promise<void> | null = null;

// kokoro-js fetches voice embeddings from huggingface.co directly. Send those
// through the same-origin proxy so a browser challenge cannot break playback.
const nativeFetch = self.fetch.bind(self);
self.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  if (url.startsWith("https://huggingface.co/")) {
    const proxied = url.replace("https://huggingface.co/", `${self.location.origin}/api/hf/`);
    return nativeFetch(proxied, init);
  }
  return nativeFetch(input, init);
}) as typeof fetch;
async function load() {
  if (tts) return;
  if (!loading) {
    // Load through the app origin. Direct Hugging Face fetches can fail CORS
    // or a browser challenge, and iPhone never starts this worker.
    hubEnv.remoteHost = `${self.location.origin}/api/hf/`;
    hubEnv.allowLocalModels = false;
    // Transformers otherwise fetches the ONNX runtime from jsDelivr.
    const hubWasm = (hubEnv as unknown as { backends?: { onnx?: { wasm?: { wasmPaths?: string; numThreads?: number } } } }).backends?.onnx?.wasm;
    if (hubWasm) {
      hubWasm.wasmPaths = "/ort/";
      hubWasm.numThreads = 1;
    }
    // q4 WASM. q4f16 previously produced NaN silence, so it stays unused.
    // Single-thread WASM keeps iOS Safari under its memory and SharedArrayBuffer limits.
    try {
      const wasm = (env as unknown as { backends?: { onnx?: { wasm?: { numThreads: number; wasmPaths?: string } } } }).backends?.onnx?.wasm;
      if (wasm) {
        wasm.numThreads = 1;
        // Same-origin runtime files. The worker cannot rely on a hashed bundler URL.
        wasm.wasmPaths = "/ort/";
      }
    } catch {
      // Older kokoro-js builds ignore thread caps.
    }
    const gpu = false;
    const opts = gpu ? { dtype: "fp32" as const, device: "webgpu" as const } : { dtype: "q4" as const, device: "wasm" as const };
    loading = KokoroTTS.from_pretrained(MODEL_ID, {
      ...opts,
      progress_callback: (e: unknown) => postMessage({ type: "progress", event: e }),
    })
      .catch(async (err) => {
        if (!gpu) throw err;
        // WebGPU failed: fall back to WASM.
        return KokoroTTS.from_pretrained(MODEL_ID, {
          dtype: "q4",
          device: "wasm",
          progress_callback: (e: unknown) => postMessage({ type: "progress", event: e }),
        });
      })
      .then((model) => {
        tts = model;
        postMessage({ type: "ready", device: gpu ? "webgpu-or-wasm" : "wasm" });
      });
  }
  await loading;
}

let queue: Promise<void> = Promise.resolve();

onmessage = (ev: MessageEvent) => {
  const msg = ev.data as { type: string; id?: number; text?: string; voice?: string; speed?: number };
  if (msg.type === "load") {
    load().catch((err) => postMessage({ type: "error", error: String(err?.message || err) }));
    return;
  }
  if (msg.type === "synth") {
    queue = queue.then(async () => {
      try {
        await load();
        const t0 = performance.now();
        const speed = msg.speed && msg.speed > 0 ? msg.speed : 1;
        postMessage({ type: "synth-meta", id: msg.id, speed, playbackRate: 1 });
        const audio = await tts!.generate(msg.text || "", {
          voice: (msg.voice || "bm_george") as never,
          speed,
        });
        const samples = audio.audio as Float32Array;
        const copy = new Float32Array(samples.length);
        copy.set(samples);
        postMessage(
          { type: "audio", id: msg.id, samples: copy, sampleRate: audio.sampling_rate, synthMs: performance.now() - t0 },
          [copy.buffer],
        );
      } catch (err) {
        postMessage({ type: "synth-error", id: msg.id, error: String((err as Error)?.message || err) });
      }
    });
  }
};
