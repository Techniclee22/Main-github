/// <reference lib="webworker" />
// Lightweight Piper VITS for iPhone and iPad. Single-threaded WASM only.
// Models and phonemizer assets are same-origin so COEP require-corp can load them.

import * as ort from "onnxruntime-web/wasm";

type PiperConfig = {
  audio: { sample_rate: number };
  espeak: { voice: string };
  inference: { noise_scale: number; length_scale?: number; noise_w: number };
  speaker_id_map: Record<string, number>;
};

type PhonemizeModule = {
  callMain: (args: string[]) => void;
};

type PhonemizeFactory = (options: {
  print: (line: string) => void;
  printErr: (line: string) => void;
  locateFile: (url: string) => string;
}) => Promise<PhonemizeModule>;

const CACHE = "rtm-piper-v1";

let ortReady = false;
let session: ort.InferenceSession | null = null;
let config: PiperConfig | null = null;
let loadedVoice = "";
let phonemizeFactory: PhonemizeFactory | null = null;

function modelUrl(voice: string) {
  return `/piper/${voice}.onnx`;
}

function configUrl(voice: string) {
  return `/piper/${voice}.onnx.json`;
}

async function cachedFetch(url: string, onProgress?: (loaded: number, total: number) => void) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(url);
  if (hit) {
    const buffer = await hit.arrayBuffer();
    onProgress?.(buffer.byteLength, buffer.byteLength);
    return buffer;
  }

  const response = await fetch(url);
  if (!response.ok) throw new Error(`Could not download ${url} (${response.status}).`);
  const total = Number(response.headers.get("content-length") || 0);
  if (!response.body) {
    const buffer = await response.arrayBuffer();
    await cache.put(url, new Response(buffer.slice(0), { headers: { "Content-Type": "application/octet-stream" } }));
    onProgress?.(buffer.byteLength, buffer.byteLength || total);
    return buffer;
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let loaded = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    loaded += value.byteLength;
    onProgress?.(loaded, total || loaded);
  }
  const bytes = new Uint8Array(loaded);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  await cache.put(
    url,
    new Response(bytes, {
      headers: {
        "Content-Type": "application/octet-stream",
        "Content-Length": String(bytes.byteLength),
      },
    }),
  );
  return bytes.buffer;
}

async function loadPhonemizeFactory() {
  if (phonemizeFactory) return phonemizeFactory;
  const source = await (await fetch("/phonemize/piper_phonemize.js")).text();
  // Load the phonemizer as a module so the page CSP does not need unsafe-eval.
  const wrapped = `${source}\nexport default createPiperPhonemize;\n`;
  const moduleUrl = URL.createObjectURL(new Blob([wrapped], { type: "text/javascript" }));
  let factory: PhonemizeFactory;
  try {
    const loaded = (await import(/* webpackIgnore: true */ moduleUrl)) as { default?: PhonemizeFactory };
    factory = loaded.default as PhonemizeFactory;
  } finally {
    URL.revokeObjectURL(moduleUrl);
  }
  if (typeof factory !== "function") throw new Error("Piper phonemizer failed to load.");
  phonemizeFactory = factory;
  return factory;
}

async function phonemize(text: string, voice: string) {
  const factory = await loadPhonemizeFactory();
  const ids = await new Promise<number[]>((resolve, reject) => {
    let settled = false;
    factory({
      print: (line) => {
        if (settled) return;
        try {
          const parsed = JSON.parse(line) as { phoneme_ids?: number[] };
          if (!parsed.phoneme_ids?.length) return;
          settled = true;
          resolve(parsed.phoneme_ids);
        } catch {
          // Phonemizer also prints non-JSON diagnostics.
        }
      },
      printErr: (line) => {
        if (!settled) {
          settled = true;
          reject(new Error(line || "Phonemizer failed."));
        }
      },
      locateFile: (url) => {
        if (url.endsWith(".wasm")) return "/phonemize/piper_phonemize.wasm";
        if (url.endsWith(".data")) return "/phonemize/piper_phonemize.data";
        return url;
      },
    })
      .then((mod) => {
        mod.callMain(["-l", voice, "--input", JSON.stringify([{ text: text.trim() }]), "--espeak_data", "/espeak-ng-data"]);
        if (!settled) {
          settled = true;
          reject(new Error("Phonemizer produced no speech sounds."));
        }
      })
      .catch((err) => {
        if (!settled) {
          settled = true;
          reject(err);
        }
      });
  });
  return ids;
}

async function ensureOrt() {
  if (ortReady) return;
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.wasmPaths = "/ort/";
  ortReady = true;
}

async function loadVoice(voice: string) {
  if (session && config && loadedVoice === voice) return;
  await ensureOrt();
  session = null;
  config = null;
  loadedVoice = "";

  const configBuffer = await cachedFetch(configUrl(voice));
  const nextConfig = JSON.parse(new TextDecoder().decode(configBuffer)) as PiperConfig;
  const modelBuffer = await cachedFetch(modelUrl(voice), (loaded, total) => {
    postMessage({ type: "progress", voice, loaded, total });
  });
  const nextSession = await ort.InferenceSession.create(modelBuffer, {
    executionProviders: ["wasm"],
  });
  config = nextConfig;
  session = nextSession;
  loadedVoice = voice;
  postMessage({ type: "ready", voice, bytes: modelBuffer.byteLength });
}

let queue: Promise<void> = Promise.resolve();

onmessage = (event: MessageEvent) => {
  const msg = event.data as { type: string; id?: number; text?: string; voice?: string; speed?: number };
  if (msg.type === "load") {
    queue = queue.then(async () => {
      try {
        await loadVoice(msg.voice || "en_GB-alan-medium");
      } catch (err) {
        postMessage({ type: "error", error: String((err as Error)?.message || err) });
      }
    });
    return;
  }
  if (msg.type === "synth") {
    queue = queue.then(async () => {
      try {
        const voice = msg.voice || loadedVoice || "en_GB-alan-medium";
        await loadVoice(voice);
        if (!session || !config) throw new Error("Piper voice is not ready.");
        const t0 = performance.now();
        const phonemeIds = await phonemize(msg.text || "", config.espeak.voice);
        const speed = msg.speed && msg.speed > 0 ? msg.speed : 1;
        const baseLengthScale = config.inference.length_scale ?? 1;
        const feeds: Record<string, ort.Tensor> = {
          input: new ort.Tensor("int64", BigInt64Array.from(phonemeIds, (id) => BigInt(id)), [1, phonemeIds.length]),
          input_lengths: new ort.Tensor("int64", BigInt64Array.from([BigInt(phonemeIds.length)]), [1]),
          scales: new ort.Tensor(
            "float32",
            Float32Array.from([
              config.inference.noise_scale,
              baseLengthScale / speed,
              config.inference.noise_w,
            ]),
          ),
        };
        postMessage({ type: "synth-meta", id: msg.id, speed, lengthScale: baseLengthScale / speed, playbackRate: 1 });
        if (Object.keys(config.speaker_id_map || {}).length) {
          feeds.sid = new ort.Tensor("int64", BigInt64Array.from([BigInt(0)]), [1]);
        }
        const output = await session.run(feeds);
        const pcm = output.output.data as Float32Array;
        const copy = new Float32Array(pcm.length);
        copy.set(pcm);
        postMessage(
          {
            type: "audio",
            id: msg.id,
            samples: copy,
            sampleRate: config.audio.sample_rate,
            synthMs: performance.now() - t0,
          },
          [copy.buffer],
        );
      } catch (err) {
        postMessage({ type: "synth-error", id: msg.id, error: String((err as Error)?.message || err) });
      }
    });
  }
};
