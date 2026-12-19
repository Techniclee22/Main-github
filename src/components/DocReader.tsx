"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { PdfPages } from "@/components/PdfPages";
import { chunksFromPlainText } from "@/lib/reader/text";
import type { ReaderChunk } from "@/lib/reader/boxes";
import type { PdfPageModel } from "@/lib/reader/pdf";
import { GaplessPlayer } from "@/lib/reader/player";
import {
  audioUnlockState,
  getAudioContext,
  isAppleMobile,
  unlockAudioFromGesture,
} from "@/lib/reader/audio-unlock";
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

declare global {
  interface Window {
    __rtmLoadText?: (text: string, name?: string) => void;
    __rtmState?: () => {
      status: Status;
      engine: VoiceEngine;
      voice: string;
      chunks: string[];
      error: string;
      progress: string;
      kokoroReady: boolean;
      current: number;
      pageCount: number;
      highlightCount: number;
    };
    __rtmAudio?: () => ReturnType<typeof audioUnlockState> & { status: Status; engine: VoiceEngine };
  }
}

const PREFETCH = 2;
const STARTUP_SECONDS = 4;
const SENTENCE_GAP = 0.12;
const PARAGRAPH_GAP = 0.35;
const KOKORO_LOAD_MS = 45000;

export function DocReader() {
  const [status, setStatus] = useState<Status>("idle");
  const [docName, setDocName] = useState("");
  const [chunks, setChunks] = useState<ReaderChunk[]>([]);
  const [pages, setPages] = useState<PdfPageModel[]>([]);
  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
  const [current, setCurrent] = useState(-1);
  const [progress, setProgress] = useState("");
  const [progressPct, setProgressPct] = useState(0);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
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
  const [kokoroStarted, setKokoroStarted] = useState(false);

  const workerRef = useRef<Worker | null>(null);
  const modelReady = useRef(false);
  const pending = useRef(new Map<number, (r: { samples: Float32Array; sampleRate: number; synthMs: number }) => void>());
  type SynthResult = { samples: Float32Array; sampleRate: number; synthMs: number };
  const synthCache = useRef(new Map<number, Promise<SynthResult>>());
  const nextId = useRef(1);
  const playerRef = useRef<GaplessPlayer | null>(null);
  const session = useRef(0);
  const chunksRef = useRef<ReaderChunk[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);
  const engineRef = useRef<VoiceEngine>("kokoro");
  const voiceRef = useRef(DEFAULT_KOKORO_VOICE);
  const deviceVoiceRef = useRef("");
  const speedRef = useRef(1);
  const kokoroFailedRef = useRef(false);
  const kokoroStartedRef = useRef(false);

  useEffect(() => { chunksRef.current = chunks; }, [chunks]);
  useEffect(() => { engineRef.current = engine; }, [engine]);
  useEffect(() => { voiceRef.current = voice; }, [voice]);
  useEffect(() => { deviceVoiceRef.current = deviceVoice; }, [deviceVoice]);
  useEffect(() => { speedRef.current = speed; }, [speed]);
  useEffect(() => { kokoroFailedRef.current = kokoroFailed; }, [kokoroFailed]);

  const failKokoro = useCallback((reason: string) => {
    kokoroFailedRef.current = true;
    setKokoroFailed(true);
    setEngine("device");
    engineRef.current = "device";
    setNotice(reason);
    setProgress("");
    setProgressPct(0);
  }, []);

  const ensureWorker = useCallback(() => {
    if (workerRef.current) return workerRef.current;
    kokoroStartedRef.current = true;
    setKokoroStarted(true);
    const w = new Worker(new URL("../lib/reader/kokoro.worker.ts", import.meta.url), { type: "module" });
    const timer = window.setTimeout(() => {
      if (!modelReady.current) failKokoro("Natural voice took too long to load. Playing with the device voice.");
    }, KOKORO_LOAD_MS);
    w.onmessage = (ev) => {
      const m = ev.data;
      if (m.type === "progress" && m.event?.status === "progress" && typeof m.event.progress === "number") {
        if (!modelReady.current) {
          const pct = Math.round(m.event.progress);
          setProgressPct(pct);
          setProgress(`Downloading natural voice ${pct}%`);
        }
      } else if (m.type === "ready") {
        window.clearTimeout(timer);
        modelReady.current = true;
        setKokoroReady(true);
        setProgress("");
        setProgressPct(100);
      } else if (m.type === "error") {
        window.clearTimeout(timer);
        failKokoro(`Natural voice could not load on this device. ${m.error}`);
      } else if (m.type === "audio") {
        pending.current.get(m.id)?.({ samples: m.samples, sampleRate: m.sampleRate, synthMs: m.synthMs });
        pending.current.delete(m.id);
      } else if (m.type === "synth-error") {
        pending.current.delete(m.id);
        setError(`Could not make audio: ${m.error}`);
      }
    };
    w.onerror = () => failKokoro("Natural voice failed to start. Playing with the device voice.");
    w.postMessage({ type: "load" });
    workerRef.current = w;
    return w;
  }, [failKokoro]);

  useEffect(() => {
    window.__rtmState = () => ({
      status,
      engine,
      voice: engine === "device" ? deviceVoice : voice,
      chunks: chunks.map((chunk) => chunk.text),
      error: error || notice,
      progress,
      kokoroReady,
      current,
      pageCount: pages.length,
      highlightCount: document.querySelectorAll(".rtm-hit.is-active, .rtm-chunk.is-active").length,
    });
    window.__rtmAudio = () => ({ ...audioUnlockState(), status, engine });
  }, [status, engine, voice, deviceVoice, chunks, error, notice, progress, kokoroReady, current, pages.length]);

  useEffect(() => {
    // iPhone can still choose Kokoro. Do not start the 305 MB download until
    // the user picks a natural voice or taps Download, so the page stays usable.
    if (!isAppleMobile()) {
      try {
        ensureWorker();
      } catch (e) {
        console.error(e);
        queueMicrotask(() => failKokoro("Natural voice could not start. Using the device voice."));
      }
    }
    if (deviceSpeechAvailable()) {
      void listDeviceVoices().then((list) => {
        setDeviceVoices(list);
        setDeviceVoice((currentVoice) => pickDefaultDeviceVoice(list, currentVoice) || "");
      });
    }
  }, [ensureWorker, failKokoro]);

  const synth = useCallback(
    (index: number) => {
      const cached = synthCache.current.get(index);
      if (cached) return cached;
      const chunk = chunksRef.current[index];
      const w = ensureWorker();
      const id = nextId.current++;
      const p = new Promise<SynthResult>((resolve, reject) => {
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

  const haltPlayback = useCallback(() => {
    session.current += 1;
    playerRef.current?.reset();
    if (playerRef.current?.paused) void playerRef.current.resume();
    cancelDeviceSpeech();
    synthCache.current.clear();
  }, []);

  const stop = useCallback(() => {
    haltPlayback();
    setCurrent(0);
    setStatus("idle");
  }, [haltPlayback]);

  const playDevice = useCallback(async (from = 0, my = session.current) => {
    const list = chunksRef.current;
    if (!list.length) return;
    setError("");
    setStatus("speaking");
    setCurrent(from);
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
    }
  }, []);

  const playKokoro = useCallback(
    async (from = 0, my = session.current) => {
      const list = chunksRef.current;
      if (!list.length) return;
      const ctx = getAudioContext();
      if (!ctx) {
        await playDevice(from, my);
        return;
      }
      if (ctx.state === "suspended") {
        try {
          await ctx.resume();
        } catch {
          failKokoro("This browser could not start Web Audio. Switching to the device voice.");
          await playDevice(from, my);
          return;
        }
      }
      if (!playerRef.current) playerRef.current = new GaplessPlayer(ctx);
      const player = playerRef.current;
      player.reset();
      synthCache.current.clear();
      setStatus(modelReady.current ? "speaking" : "loading-voice");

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
        window.setTimeout(tick, 120);
      };

      try {
        const ready: SynthResult[] = [];
        let readySeconds = 0;
        let fetched = from;
        while (fetched < list.length && readySeconds < STARTUP_SECONDS && fetched - from < 3) {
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
          const prev = list[i - 1];
          const gap = i === from ? 0 : prev?.paragraphEnd ? PARAGRAPH_GAP : SENTENCE_GAP;
          player.schedule(i, audio.samples, audio.sampleRate, gap);
          if (i === from) {
            setStatus("speaking");
            tick();
          }
          synthCache.current.delete(i - 1);
        }
      } catch (e) {
        if (session.current !== my) return;
        failKokoro(`Natural voice failed: ${(e as Error).message}. Switching to the device voice.`);
        await playDevice(from, my);
      }
    },
    [failKokoro, playDevice, synth],
  );

  const playFromGesture = useCallback(
    (from = 0) => {
      unlockAudioFromGesture();
      haltPlayback();
      const my = session.current;
      setCurrent(from);
      setStatus("speaking");
      if (engineRef.current === "device" || kokoroFailedRef.current) {
        void playDevice(from, my);
        return;
      }
      if (!modelReady.current) {
        try {
          ensureWorker();
        } catch (e) {
          failKokoro(`Natural voice could not start. ${(e as Error).message}`);
          void playDevice(from, my);
          return;
        }
        setStatus("loading-voice");
        setNotice("Downloading natural voice. Play will start when it is ready.");
        const started = Date.now();
        const wait = () => {
          if (session.current !== my) return;
          if (modelReady.current) {
            setNotice("");
            void playKokoro(from, my);
            return;
          }
          if (kokoroFailedRef.current || Date.now() - started > KOKORO_LOAD_MS) {
            if (!kokoroFailedRef.current) failKokoro("Natural voice took too long to load.");
            void playDevice(from, my);
            return;
          }
          window.setTimeout(wait, 200);
        };
        wait();
        return;
      }
      void playKokoro(from, my);
    },
    [ensureWorker, failKokoro, haltPlayback, playDevice, playKokoro],
  );

  const loadPrepared = useCallback(
    (nextChunks: ReaderChunk[], name: string, nextPages: PdfPageModel[] = [], doc: PDFDocumentProxy | null = null) => {
      stop();
      chunksRef.current = nextChunks;
      setChunks(nextChunks);
      setPages(nextPages);
      setPdfDoc(doc);
      setDocName(name);
      setError(nextChunks.length ? "" : "No readable text found.");
      setStatus("idle");
      setCurrent(0);
    },
    [stop],
  );

  const loadText = useCallback(
    (text: string, name = "Pasted text") => {
      loadPrepared(chunksFromPlainText(text), name);
    },
    [loadPrepared],
  );

  useEffect(() => {
    window.__rtmLoadText = loadText;
  }, [loadText]);

  const openFile = useCallback(
    async (file: File) => {
      stop();
      setStatus("loading-file");
      setError("");
      setNotice("");
      try {
        if (/\.pdf$/i.test(file.name) || file.type === "application/pdf") {
          const { openPdf } = await import("@/lib/reader/pdf");
          const res = await openPdf(await file.arrayBuffer(), (info) => {
            if (info.stage === "ocr") {
              const extra = info.detail ? ` ${info.detail}` : "";
              setProgress(`OCR page ${info.ocrPage} of ${info.ocrTotal}${extra}`);
              setProgressPct(Math.round(((info.ocrPage || 1) / (info.ocrTotal || 1)) * 100));
            } else {
              setProgress(`Reading PDF page ${info.page} of ${info.total}`);
              setProgressPct(Math.round((info.page / info.total) * 100));
            }
          });
          setProgress("");
          setProgressPct(0);
          if (!res.chunks.length) {
            setError("No readable text found in this PDF, even after OCR.");
            setStatus("idle");
            return;
          }
          loadPrepared(res.chunks, file.name, res.pages, res.doc);
        } else {
          loadText(await file.text(), file.name);
        }
      } catch (e) {
        setError(`Could not open file: ${(e as Error).message}`);
        setStatus("idle");
      }
    },
    [loadPrepared, loadText, stop],
  );

  const speaking = status === "speaking" || status === "loading-voice";
  const usingDevice = engine === "device";
  const hasDoc = chunks.length > 0;
  const statusText =
    error ||
    notice ||
    progress ||
    (status === "loading-voice"
      ? "Preparing natural voice. Device voice can play now."
      : status === "loading-file"
        ? "Opening file"
        : status === "done"
          ? "Finished"
          : status === "paused"
            ? "Paused"
            : status === "speaking"
              ? usingDevice
                ? "Playing with the device voice"
                : "Playing"
              : hasDoc
                ? "Tap a sentence to start, or press Play"
                : "Choose a file or paste text");

  return (
    <main
      className={`rtm ${dragging ? "rtm-drag" : ""} ${hasDoc ? "has-doc" : ""}`}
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
        <p className="rtm-kicker">Read to Me</p>
        <h1>{hasDoc ? docName : "Listen to a page"}</h1>
        {!hasDoc && <p>Tap any sentence to start reading there.</p>}
      </header>

      {!hasDoc && (
        <section className="rtm-open">
          <button className="rtm-primary" onClick={() => fileRef.current?.click()}>
            Open PDF or text
          </button>
          <button className="rtm-secondary" onClick={() => setPasteOpen((v) => !v)}>
            Paste text
          </button>
        </section>
      )}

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

      {pasteOpen && !hasDoc && (
        <section className="rtm-paste">
          <textarea
            id="rtm-paste"
            value={pasteText}
            onChange={(e) => setPasteText(e.target.value)}
            placeholder="Paste text here"
            rows={7}
          />
          <button
            className="rtm-primary"
            onClick={() => {
              loadText(pasteText);
              setPasteOpen(false);
            }}
          >
            Use this text
          </button>
        </section>
      )}

      <div className="rtm-status-row" role="status">
        <p className="rtm-status">{statusText}</p>
        {(progressPct > 0 && progressPct < 100) || status === "loading-file" || status === "loading-voice" ? (
          <div className="rtm-meter" aria-hidden="true">
            <span style={{ width: `${Math.max(8, progressPct)}%` }} />
          </div>
        ) : null}
      </div>

      {pdfDoc && pages.length > 0 ? (
        <PdfPages
          doc={pdfDoc}
          pages={pages}
          chunks={chunks}
          current={current}
          pageCount={pages.length}
          onSelectChunk={(index) => playFromGesture(index)}
        />
      ) : hasDoc ? (
        <article className="rtm-text" id="rtm-text">
          {chunks.map((c, i) => (
            <button
              key={i}
              type="button"
              data-chunk={i}
              className={`rtm-chunk ${i === current ? "is-active" : ""}`}
              onClick={() => playFromGesture(i)}
            >
              {c.text}
            </button>
          ))}
        </article>
      ) : null}

      {hasDoc && (
        <nav className="rtm-dock" aria-label="Player">
          <div className="rtm-transport">
            <button
              type="button"
              className="rtm-icon"
              aria-label="Previous sentence"
              onClick={() => playFromGesture(Math.max(0, (current < 0 ? 0 : current) - 1))}
            >
              Prev
            </button>
            {!speaking && status !== "paused" ? (
              <button id="rtm-read" className="rtm-primary" onClick={() => playFromGesture(0)}>
                Play
              </button>
            ) : null}
            {speaking ? (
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
            ) : null}
            {status === "paused" ? (
              <button
                id="rtm-resume"
                className="rtm-primary"
                onClick={() => {
                  unlockAudioFromGesture();
                  if (usingDevice) resumeDeviceSpeech();
                  else void playerRef.current?.resume();
                  setStatus("speaking");
                }}
              >
                Resume
              </button>
            ) : null}
            <button
              type="button"
              className="rtm-icon"
              aria-label="Next sentence"
              onClick={() => playFromGesture(Math.min(chunks.length - 1, Math.max(0, current) + 1))}
            >
              Next
            </button>
            <button id="rtm-stop" className="rtm-secondary" onClick={stop}>
              Stop
            </button>
          </div>
          <div className="rtm-picks">
            <label>
              Voice
              <select
                id={usingDevice ? "rtm-device-voice" : "rtm-voice"}
                value={usingDevice ? `device:${deviceVoice}` : voice}
                onChange={(e) => {
                  const next = e.target.value;
                  stop();
                  if (next.startsWith("device:")) {
                    setEngine("device");
                    engineRef.current = "device";
                    setDeviceVoice(next.slice(7));
                  } else {
                    setEngine("kokoro");
                    engineRef.current = "kokoro";
                    setVoice(next);
                    voiceRef.current = next;
                    synthCache.current.clear();
                    kokoroFailedRef.current = false;
                    setKokoroFailed(false);
                    try {
                      ensureWorker();
                    } catch (e) {
                      failKokoro(`Natural voice could not start. ${(e as Error).message}`);
                    }
                  }
                }}
              >
                <optgroup label="Natural voice">
                  {KOKORO_VOICES.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.label}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Device voice">
                  <option value="device:">Default device voice</option>
                  {deviceVoices.map((v) => (
                    <option key={v.id} value={`device:${v.id}`}>
                      {v.name}
                    </option>
                  ))}
                </optgroup>
              </select>
            </label>
            <label>
              Speed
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
                    {s}x
                  </option>
                ))}
              </select>
            </label>
            {!kokoroReady && !kokoroFailed && (
              <button
                id="rtm-download-voice"
                type="button"
                className="rtm-secondary"
                onClick={() => {
                  setEngine("kokoro");
                  engineRef.current = "kokoro";
                  try {
                    ensureWorker();
                  } catch (e) {
                    failKokoro(`Natural voice could not start. ${(e as Error).message}`);
                  }
                }}
              >
                {kokoroStarted ? "Downloading natural voice" : "Download natural voice"}
              </button>
            )}
            <button type="button" className="rtm-secondary" onClick={() => fileRef.current?.click()}>
              Open
            </button>
          </div>
        </nav>
      )}
    </main>
  );
}
