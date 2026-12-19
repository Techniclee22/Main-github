"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { prepareDocument, type Chunk } from "@/lib/reader/text";
import { GaplessPlayer } from "@/lib/reader/player";
import {
  cancelDeviceSpeech,
  deviceSpeechAvailable,
  listDeviceVoices,
  pauseDeviceSpeech,
  pickDefaultDeviceVoice,
  resumeDeviceSpeech,
  speakDeviceChunk,
  type DeviceVoice,
} from "@/lib/reader/device-speech";
import {
  DEFAULT_KOKORO_VOICE,
  KOKORO_VOICES,
  type VoiceEngine,
} from "@/lib/reader/voices";

type Status = "idle" | "loading-file" | "loading-voice" | "speaking" | "paused" | "done" | "error";
type Metrics = {
  clickAt: number | null;
  firstAudioMs: number | null;
  modelReadyMs: number | null;
  chunks: { index: number; start: number; end: number; synthMs: number; chars: number }[];
  underruns: number;
  voice: string;
  engine: VoiceEngine;
};

declare global {
  interface Window {
    __rtmMetrics?: Metrics;
    __rtmLoadText?: (text: string, name?: string) => void;
    __rtmState?: () => {
      status: Status;
      engine: VoiceEngine;
      voice: string;
      chunks: string[];
      error: string;
      progress: string;
      kokoroReady: boolean;
    };
  }
}

const PREFETCH = 2;
const STARTUP_SECONDS = 10;
const SENTENCE_GAP = 0.12;
const PARAGRAPH_GAP = 0.35;
export function DocReader() {
  const [status, setStatus] = useState<Status>("idle");
  const [docName, setDocName] = useState("");
  const [chunks, setChunks] = useState<Chunk[]>([]);
  const [current, setCurrent] = useState(-1);
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");
  const [engine, setEngine] = useState<VoiceEngine>("kokoro");
  const [voice, setVoice] = useState(DEFAULT_KOKORO_VOICE);
  const [deviceVoices, setDeviceVoices] = useState<DeviceVoice[]>([]);
  const [deviceVoice, setDeviceVoice] = useState("");
  const [speed, setSpeed] = useState(1);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteText, setPasteText] = useState("");
  const [dragging, setDragging] = useState(false);
  const [kokoroReady, setKokoroReady] = useState(false);
  const [kokoroFailed, setKokoroFailed] = useState(false);

  const workerRef = useRef<Worker | null>(null);
  const modelReady = useRef(false);
  const pending = useRef(new Map<number, (r: { samples: Float32Array; sampleRate: number; synthMs: number }) => void>());
  type SynthResult = { samples: Float32Array; sampleRate: number; synthMs: number };
  const synthCache = useRef(new Map<number, Promise<SynthResult>>());
  const nextId = useRef(1);
  const playerRef = useRef<GaplessPlayer | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const session = useRef(0);
  const chunksRef = useRef<Chunk[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);
  const engineRef = useRef<VoiceEngine>("kokoro");
  const voiceRef = useRef(DEFAULT_KOKORO_VOICE);
  const deviceVoiceRef = useRef("");
  const speedRef = useRef(1);
  const metrics = useRef<Metrics>({
    clickAt: null,
    firstAudioMs: null,
    modelReadyMs: null,
    chunks: [],
    underruns: 0,
    voice: DEFAULT_KOKORO_VOICE,
    engine: "kokoro",
  });

  useEffect(() => {
    chunksRef.current = chunks;
  }, [chunks]);
  useEffect(() => {
    engineRef.current = engine;
  }, [engine]);
  useEffect(() => {
    voiceRef.current = voice;
  }, [voice]);
  useEffect(() => {
    deviceVoiceRef.current = deviceVoice;
  }, [deviceVoice]);
  useEffect(() => {
    speedRef.current = speed;
  }, [speed]);

  const ensureWorker = useCallback(() => {
    if (workerRef.current) return workerRef.current;
    const w = new Worker(new URL("../lib/reader/kokoro.worker.ts", import.meta.url), { type: "module" });
    const t0 = performance.now();
    w.onmessage = (ev) => {
      const m = ev.data;
      if (m.type === "progress" && m.event?.status === "progress" && typeof m.event.progress === "number") {
        if (!modelReady.current) setProgress(`Downloading natural voice… ${Math.round(m.event.progress)}%`);
      } else if (m.type === "ready") {
        modelReady.current = true;
        setKokoroReady(true);
        metrics.current.modelReadyMs = Math.round(performance.now() - t0);
        setProgress((currentProgress) => (currentProgress.startsWith("Downloading natural voice") ? "" : currentProgress));
      } else if (m.type === "error") {
        setKokoroFailed(true);
        setError(`Natural voice could not load: ${m.error}. Device voice is available.`);
        if (engineRef.current === "kokoro") {
          setEngine("device");
          engineRef.current = "device";
        }
      } else if (m.type === "audio") {
        pending.current.get(m.id)?.({ samples: m.samples, sampleRate: m.sampleRate, synthMs: m.synthMs });
        pending.current.delete(m.id);
      } else if (m.type === "synth-error") {
        pending.current.delete(m.id);
        setError(`Could not make audio: ${m.error}`);
      }
    };
    w.postMessage({ type: "load" });
    workerRef.current = w;
    return w;
  }, []);

  useEffect(() => {
    window.__rtmMetrics = metrics.current;
    window.__rtmState = () => ({
      status,
      engine,
      voice: engine === "device" ? deviceVoice : voice,
      chunks: chunks.map((chunk) => chunk.text),
      error,
      progress,
      kokoroReady,
    });
  }, [status, engine, voice, deviceVoice, chunks, error, progress, kokoroReady]);

  useEffect(() => {
    try {
      ensureWorker();
    } catch (e) {
      console.error(e);
      queueMicrotask(() => setKokoroFailed(true));
    }
    if (deviceSpeechAvailable()) {
      void listDeviceVoices().then((list) => {
        setDeviceVoices(list);
        setDeviceVoice((current) => pickDefaultDeviceVoice(list, current) || "");
      });
    }
  }, [ensureWorker]);

  const persistEngine = (next: VoiceEngine) => {
    setEngine(next);
    engineRef.current = next;
  };

  const persistVoice = (next: string) => {
    setVoice(next);
    voiceRef.current = next;
    synthCache.current.clear();
  };

  const synth = useCallback(
    (index: number) => {
      const cached = synthCache.current.get(index);
      if (cached) return cached;
      const chunk = chunksRef.current[index];
      const w = ensureWorker();
      const id = nextId.current++;
      const p = new Promise<SynthResult>((resolve, reject) => {
        pending.current.set(id, resolve);
        const timer = window.setTimeout(() => {
          if (pending.current.has(id)) {
            pending.current.delete(id);
            reject(new Error("Natural voice timed out."));
          }
        }, 120000);
        pending.current.set(id, (result) => {
          window.clearTimeout(timer);
          resolve(result);
        });
        w.postMessage({ type: "synth", id, text: chunk.text, voice: voiceRef.current, speed: speedRef.current });
      });
      synthCache.current.set(index, p);
      return p;
    },
    [ensureWorker],
  );

  const stop = useCallback(() => {
    session.current += 1;
    playerRef.current?.reset();
    if (playerRef.current?.paused) void playerRef.current.resume();
    cancelDeviceSpeech();
    setCurrent(-1);
    setStatus((s) => (s === "idle" ? s : "idle"));
  }, []);

  const playDevice = useCallback(async (from = 0) => {
    const list = chunksRef.current;
    if (!list.length) return;
    const my = ++session.current;
    metrics.current.clickAt = performance.now();
    metrics.current.firstAudioMs = 0;
    metrics.current.chunks = [];
    metrics.current.underruns = 0;
    metrics.current.engine = "device";
    metrics.current.voice = deviceVoiceRef.current || "device";
    setError("");
    setStatus("speaking");
    for (let i = from; i < list.length; i += 1) {
      if (session.current !== my) return;
      setCurrent(i);
      try {
        await speakDeviceChunk(
          list[i].text,
          { voiceId: deviceVoiceRef.current, rate: speedRef.current },
          { cancelled: () => session.current !== my },
        );
      } catch (e) {
        if (session.current !== my) return;
        setError(`Device voice failed: ${(e as Error).message}`);
        setStatus("error");
        return;
      }
    }
    if (session.current === my) {
      setStatus("done");
      setCurrent(-1);
    }
  }, []);

  const playKokoro = useCallback(
    async (from = 0) => {
      const list = chunksRef.current;
      if (!list.length) return;
      const my = ++session.current;
      metrics.current.clickAt = performance.now();
      metrics.current.firstAudioMs = null;
      metrics.current.chunks = [];
      metrics.current.underruns = 0;
      metrics.current.engine = "kokoro";
      metrics.current.voice = voiceRef.current;
      if (!ctxRef.current) ctxRef.current = new AudioContext();
      const ctx = ctxRef.current;
      await ctx.resume();
      if (!playerRef.current) playerRef.current = new GaplessPlayer(ctx);
      const player = playerRef.current;
      player.reset();
      synthCache.current.clear();
      setStatus(modelReady.current ? "speaking" : "loading-voice");

      let highlightTimer: number | undefined;
      const tick = () => {
        if (session.current !== my) return;
        const now = ctx.currentTime;
        const active = player.scheduled.find((s) => now >= s.start && now < s.end) ||
          [...player.scheduled].reverse().find((s) => now >= s.start);
        if (active) setCurrent(active.index);
        if (player.scheduled.length === list.length - from && now >= player.endTime) {
          setStatus("done");
          return;
        }
        highlightTimer = window.setTimeout(tick, 120);
      };

      try {
        const ready: SynthResult[] = [];
        let readySeconds = 0;
        let fetched = from;
        while (fetched < list.length && readySeconds < STARTUP_SECONDS && fetched - from < 4) {
          for (let k = fetched; k <= Math.min(list.length - 1, fetched + PREFETCH); k += 1) void synth(k);
          const a = await synth(fetched);
          if (session.current !== my) return;
          ready.push(a);
          readySeconds += a.samples.length / a.sampleRate;
          fetched += 1;
        }

        for (let i = from; i < list.length; i += 1) {
          if (session.current !== my) return;
          for (let k = i; k <= Math.min(list.length - 1, i + PREFETCH); k += 1) void synth(k);
          const audio = i - from < ready.length ? ready[i - from] : await synth(i);
          if (session.current !== my) return;
          if (player.wouldUnderrun()) metrics.current.underruns += 1;
          const prev = list[i - 1];
          const gap = i === from ? 0 : prev?.paragraphEnd ? PARAGRAPH_GAP : SENTENCE_GAP;
          const entry = player.schedule(i, audio.samples, audio.sampleRate, gap);
          if (metrics.current.firstAudioMs === null && metrics.current.clickAt !== null) {
            metrics.current.firstAudioMs = Math.round((entry.start - ctx.currentTime) * 1000 + (performance.now() - metrics.current.clickAt));
            setStatus("speaking");
            tick();
          }
          metrics.current.chunks.push({ index: i, start: entry.start, end: entry.end, synthMs: Math.round(audio.synthMs), chars: list[i].text.length });
          synthCache.current.delete(i - 1);
        }
      } catch (e) {
        if (session.current !== my) return;
        setError(`Natural voice failed: ${(e as Error).message}. Switching to device voice.`);
        persistEngine("device");
        await playDevice(from);
      }
      void highlightTimer;
    },
    [playDevice, synth],
  );

  const play = useCallback(
    async (from = 0) => {
      if (engineRef.current === "device" || kokoroFailed) {
        await playDevice(from);
        return;
      }
      await playKokoro(from);
    },
    [kokoroFailed, playDevice, playKokoro],
  );

  const loadText = useCallback(
    (text: string, name = "Pasted text") => {
      stop();
      const built = prepareDocument(text);
      chunksRef.current = built;
      setChunks(built);
      setDocName(name);
      setError(built.length ? "" : "No readable text found.");
      setStatus("idle");
    },
    [stop],
  );

  useEffect(() => {
    window.__rtmLoadText = loadText;
  }, [loadText]);

  const openFile = useCallback(
    async (file: File) => {
      stop();
      setStatus("loading-file");
      setError("");
      try {
        if (/\.pdf$/i.test(file.name) || file.type === "application/pdf") {
          const { extractPdfText } = await import("@/lib/reader/pdf");
          const res = await extractPdfText(await file.arrayBuffer(), (info) => {
            if (info.stage === "ocr") {
              const extra = info.detail ? ` (${info.detail})` : "";
              setProgress(`OCR page ${info.ocrPage} of ${info.ocrTotal}…${extra}`);
            } else {
              setProgress(`Reading PDF… page ${info.page}/${info.total}`);
            }
          });
          setProgress("");
          if (!res.text.trim()) {
            setError("No readable text found in this PDF, even after OCR.");
            setStatus("idle");
            return;
          }
          loadText(res.text, file.name);
        } else {
          loadText(await file.text(), file.name);
        }
      } catch (e) {
        setError(`Could not open file: ${(e as Error).message}`);
        setStatus("idle");
      }
    },
    [loadText, stop],
  );

  const speaking = status === "speaking" || status === "loading-voice";
  const usingDevice = engine === "device";

  return (
    <main
      className={`rtm ${dragging ? "rtm-drag" : ""}`}
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        const f = e.dataTransfer.files?.[0];
        if (f) void openFile(f);
      }}
    >
      <header className="rtm-head">
        <h1>Read to Me</h1>
        <p>Open a PDF or text file and hear it read aloud.</p>
      </header>

      <section className="rtm-open">
        <button className="rtm-primary" onClick={() => fileRef.current?.click()}>
          Open PDF or text file
        </button>
        <button className="rtm-secondary" onClick={() => setPasteOpen((v) => !v)}>
          Paste text
        </button>
        <input
          ref={fileRef}
          id="rtm-file"
          type="file"
          accept=".pdf,.txt,.md,application/pdf,text/plain,text/markdown"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void openFile(f);
            e.target.value = "";
          }}
        />
      </section>

      {pasteOpen && (
        <section className="rtm-paste">
          <textarea
            id="rtm-paste"
            value={pasteText}
            onChange={(e) => setPasteText(e.target.value)}
            placeholder="Paste text here"
            rows={6}
          />
          <button
            className="rtm-secondary"
            onClick={() => {
              loadText(pasteText);
              setPasteOpen(false);
            }}
          >
            Use this text
          </button>
        </section>
      )}

      <section className="rtm-voicebar" aria-label="Voice">
        <label>
          Engine{" "}
          <select
            id="rtm-engine"
            value={engine}
            onChange={(e) => {
              const next = e.target.value as VoiceEngine;
              stop();
              persistEngine(next);
            }}
          >
            <option value="kokoro">Natural voice (Kokoro)</option>
            <option value="device">Device voice</option>
          </select>
        </label>
        {usingDevice ? (
          <label>
            Voice{" "}
            <select
              id="rtm-device-voice"
              value={deviceVoice}
              onChange={(e) => setDeviceVoice(e.target.value)}
            >
              {deviceVoices.length === 0 && <option value="">Default device voice</option>}
              {deviceVoices.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name} ({v.lang})
                </option>
              ))}
            </select>
          </label>
        ) : (
          <label>
            Voice{" "}
            <select id="rtm-voice" value={voice} onChange={(e) => persistVoice(e.target.value)}>
              {KOKORO_VOICES.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.label}
                </option>
              ))}
            </select>
          </label>
        )}
        <label>
          Speed{" "}
          <select
            id="rtm-speed"
            value={speed}
            onChange={(e) => {
              setSpeed(Number(e.target.value));
              synthCache.current.clear();
            }}
          >
            {[0.8, 0.9, 1, 1.1, 1.25, 1.5].map((s) => (
              <option key={s} value={s}>
                {s}×
              </option>
            ))}
          </select>
        </label>
        {!usingDevice && !kokoroReady && !kokoroFailed && (
          <button
            id="rtm-use-device"
            className="rtm-secondary"
            onClick={() => {
              persistEngine("device");
            }}
          >
            Use device voice now
          </button>
        )}
      </section>

      {chunks.length > 0 && (
        <section className="rtm-controls" aria-label="Playback">
          <span className="rtm-doc" title={docName}>{docName}</span>
          {!speaking && status !== "paused" && (
            <button id="rtm-read" className="rtm-primary" onClick={() => void play(status === "done" ? 0 : Math.max(0, current))}>
              {status === "done" ? "Read again" : "Read"}
            </button>
          )}
          {speaking && (
            <button
              id="rtm-pause"
              className="rtm-secondary"
              onClick={async () => {
                if (usingDevice) pauseDeviceSpeech();
                else await playerRef.current?.pause();
                setStatus("paused");
              }}
            >
              Pause
            </button>
          )}
          {status === "paused" && (
            <button
              id="rtm-resume"
              className="rtm-primary"
              onClick={async () => {
                if (usingDevice) resumeDeviceSpeech();
                else await playerRef.current?.resume();
                setStatus("speaking");
              }}
            >
              Resume
            </button>
          )}
          {(speaking || status === "paused") && (
            <button id="rtm-stop" className="rtm-secondary" onClick={stop}>
              Stop
            </button>
          )}
        </section>
      )}

      <p className="rtm-status" role="status">
        {error ||
          progress ||
          (status === "loading-voice"
            ? "Preparing natural voice… you can switch to device voice now."
            : status === "loading-file"
              ? "Opening file…"
              : status === "done"
                ? "Finished."
                : usingDevice
                  ? "Using device voice."
                  : kokoroReady
                    ? "Natural voice ready."
                    : "Downloading natural voice in the background…")}
      </p>

      {chunks.length > 0 && (
        <article className="rtm-text" id="rtm-text">
          {chunks.map((c, i) => (
            <span
              key={i}
              data-chunk={i}
              className={`rtm-chunk ${i === current ? "rtm-current" : ""}`}
              onClick={() => void play(i)}
            >
              {c.text}{" "}
              {c.paragraphEnd && (
                <>
                  <br />
                  <br />
                </>
              )}
            </span>
          ))}
        </article>
      )}
    </main>
  );
}
