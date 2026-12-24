"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { PdfPages } from "@/components/PdfPages";
import { documentFromPlainText } from "@/lib/reader/text";
import { sentenceText, spokenSentences, type DocumentModel } from "@/lib/reader/document";
import { activeChunkIndex, GaplessPlayer } from "@/lib/reader/player";
import { DEFAULT_SPEED, SPEED_OPTIONS } from "@/lib/reader/speed";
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
  primeSpeechFromGesture,
  resumeDeviceSpeech,
  speakDeviceChunk,
  type DeviceVoice,
} from "@/lib/reader/device-speech";
import {
  DEFAULT_KOKORO_VOICE,
  KOKORO_VOICES,
  type VoiceEngine,
} from "@/lib/reader/voices";
import {
  DEFAULT_PIPER_VOICE,
  PIPER_VOICES,
  formatMb,
  piperVoice,
} from "@/lib/reader/piper-voices";
import { classifyFile, fileLimitMessage } from "@/lib/reader/limits";
import { bindMediaSession, updateMediaSession } from "@/lib/reader/media-session";
import {
  fingerprintBytes,
  fingerprintText,
  readCachedSampleKey,
  readProgress,
  writeCachedSampleKey,
  writeProgress,
} from "@/lib/reader/progress";
import { SAMPLE_NAME, SAMPLE_TEXT } from "@/lib/reader/sample";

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
      naturalReady: boolean;
      pcmRms: number;
      current: number;
      speed: number;
      synthSpeed: number;
      lengthScale: number;
      lastSynthText: string;
      pageCount: number;
      highlightCount: number;
    };
    __rtmPlayback?: () => {
      currentTime: number;
      playbackRate: number;
      current: number;
      scheduled: { index: number; start: number; end: number; duration: number }[];
    };
    __rtmAudio?: () => ReturnType<typeof audioUnlockState> & { status: Status; engine: VoiceEngine };
    __rtmPcmRms?: number;
  }
}

const PREFETCH = 2;
const STARTUP_SECONDS = 4;
const SENTENCE_GAP = 0.12;
const PARAGRAPH_GAP = 0.35;
const NATURAL_LOAD_MS = 600000;

export function DocReader() {
  const [status, setStatus] = useState<Status>("idle");
  const [docName, setDocName] = useState("");
  const [readerDoc, setReaderDoc] = useState<DocumentModel | null>(null);
  const [chunks, setChunks] = useState<{ text: string; paragraphEnd: boolean; page: number }[]>([]);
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
  const [speed, setSpeed] = useState(DEFAULT_SPEED);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteText, setPasteText] = useState("");
  const [dragging, setDragging] = useState(false);
  const [kokoroReady, setKokoroReady] = useState(false);
  const [kokoroFailed, setKokoroFailed] = useState(false);
  const [kokoroStarted, setKokoroStarted] = useState(false);
  const [appleMobile, setAppleMobile] = useState(false);
  const [pcmRms, setPcmRms] = useState(0);
  const [synthSpeed, setSynthSpeed] = useState(1);
  const [lengthScale, setLengthScale] = useState(1);
  const [lastSynthText, setLastSynthText] = useState("");
  const [preparingSpeech, setPreparingSpeech] = useState(false);
  const [resumedPage, setResumedPage] = useState(0);
  const [waitingForNatural, setWaitingForNatural] = useState(false);

  const workerRef = useRef<Worker | null>(null);
  const workerKind = useRef<"kokoro" | "piper" | null>(null);
  const modelReady = useRef(false);
  const loadedVoice = useRef("");
  const pending = useRef(new Map<number, (r: { samples: Float32Array; sampleRate: number; synthMs: number }) => void>());
  type SynthResult = { samples: Float32Array; sampleRate: number; synthMs: number };
  const synthCache = useRef(new Map<number, Promise<SynthResult>>());
  const nextId = useRef(1);
  const playerRef = useRef<GaplessPlayer | null>(null);
  const session = useRef(0);
  const chunksRef = useRef<{ text: string; paragraphEnd: boolean; page: number }[]>([]);
  const imageUrlRef = useRef<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const engineRef = useRef<VoiceEngine>("kokoro");
  const voiceRef = useRef(DEFAULT_KOKORO_VOICE);
  const deviceVoiceRef = useRef("");
  const speedRef = useRef(DEFAULT_SPEED);
  const kokoroFailedRef = useRef(false);
  const kokoroStartedRef = useRef(false);
  const docKeyRef = useRef("");
  const pdfDocRef = useRef<PDFDocumentProxy | null>(null);
  const currentRef = useRef(-1);
  const statusRef = useRef<Status>("idle");
  const playFromGestureRef = useRef<(from?: number) => void>(() => {});
  const pauseRef = useRef<() => void>(() => {});
  const resumeRef = useRef<() => void>(() => {});
  const stopRef = useRef<() => void>(() => {});
  const handoverToNaturalRef = useRef<() => void>(() => {});
  const sampleKeyRef = useRef("");
  const deviceFallbackRef = useRef(false);

  useEffect(() => { chunksRef.current = chunks; }, [chunks]);
  useEffect(() => { engineRef.current = engine; }, [engine]);
  useEffect(() => { voiceRef.current = voice; }, [voice]);
  useEffect(() => { deviceVoiceRef.current = deviceVoice; }, [deviceVoice]);
  useEffect(() => { speedRef.current = speed; }, [speed]);
  useEffect(() => { currentRef.current = current; }, [current]);
  useEffect(() => { statusRef.current = status; }, [status]);
  useEffect(() => { kokoroFailedRef.current = kokoroFailed; }, [kokoroFailed]);

  const failNatural = useCallback((reason: string) => {
    kokoroFailedRef.current = true;
    setKokoroFailed(true);
    setEngine("device");
    engineRef.current = "device";
    deviceFallbackRef.current = false;
    setWaitingForNatural(false);
    setNotice(reason);
    setPreparingSpeech(false);
    setProgress("");
    setProgressPct(0);
  }, []);

  const markReady = useCallback(() => {
    modelReady.current = true;
    setKokoroReady(true);
    setKokoroFailed(false);
    kokoroFailedRef.current = false;
    setProgress("");
    setProgressPct(100);
    setNotice("Natural voice ready");
    queueMicrotask(() => handoverToNaturalRef.current());
  }, []);

  const ensureWorker = useCallback(() => {
    const mobile = isAppleMobile();
    const kind = mobile ? "piper" : "kokoro";
    if (mobile && kind !== "piper") {
      throw new Error("Kokoro is not used on iPhone or iPad.");
    }
    if (workerRef.current && workerKind.current === kind) {
      if (kind === "piper" && loadedVoice.current !== voiceRef.current) {
        modelReady.current = false;
        setKokoroReady(false);
        workerRef.current.postMessage({ type: "load", voice: voiceRef.current });
      }
      return workerRef.current;
    }
    workerRef.current?.terminate();
    workerRef.current = null;
    modelReady.current = false;
    setKokoroReady(false);
    kokoroStartedRef.current = true;
    setKokoroStarted(true);
    const w =
      kind === "piper"
        ? new Worker(new URL("../lib/reader/piper.worker.ts", import.meta.url), { type: "module" })
        : new Worker(new URL("../lib/reader/kokoro.worker.ts", import.meta.url), { type: "module" });
    workerKind.current = kind;
    const timer = window.setTimeout(() => {
      if (!modelReady.current) failNatural("Natural voice took too long to load. Playing with the device voice.");
    }, NATURAL_LOAD_MS);
    w.onmessage = (ev) => {
      const m = ev.data;
      if (m.type === "progress" && typeof m.loaded === "number" && typeof m.total === "number" && m.total > 0) {
        if (!modelReady.current) {
          const pct = Math.round((m.loaded / m.total) * 100);
          const label = piperVoice(m.voice || voiceRef.current).downloadLabel;
          setProgressPct(pct);
          setProgress(`Downloading ${label}... ${formatMb(m.loaded)} / ${formatMb(m.total)} MB`);
        }
      } else if (m.type === "progress" && m.event?.status === "progress") {
        if (!modelReady.current) {
          const loaded = typeof m.event.loaded === "number" ? m.event.loaded : 0;
          const total = typeof m.event.total === "number" ? m.event.total : 0;
          const pct = typeof m.event.progress === "number" ? Math.round(m.event.progress) : total ? Math.round((loaded / total) * 100) : 0;
          setProgressPct(pct);
          if (total > 0) {
            setProgress(`Downloading natural voice (Kokoro)... ${formatMb(loaded)} / ${formatMb(total)} MB`);
          } else {
            setProgress(`Downloading natural voice ${pct}%`);
          }
        }
      } else if (m.type === "ready") {
        window.clearTimeout(timer);
        loadedVoice.current = m.voice || voiceRef.current;
        markReady();
      } else if (m.type === "error") {
        window.clearTimeout(timer);
        failNatural(`Natural voice could not load on this device. ${m.error}`);
      } else if (m.type === "synth-meta") {
        if (typeof m.speed === "number") setSynthSpeed(m.speed);
        if (typeof m.lengthScale === "number") setLengthScale(m.lengthScale);
      } else if (m.type === "audio") {
        const samples = m.samples as Float32Array;
        let sum = 0;
        for (let i = 0; i < samples.length; i += 1) sum += samples[i] * samples[i];
        const rms = Math.sqrt(sum / Math.max(1, samples.length));
        window.__rtmPcmRms = Math.max(window.__rtmPcmRms || 0, rms);
        setPcmRms(window.__rtmPcmRms);
        pending.current.get(m.id)?.({ samples, sampleRate: m.sampleRate, synthMs: m.synthMs });
        pending.current.delete(m.id);
      } else if (m.type === "synth-error") {
        pending.current.delete(m.id);
        setError(`Could not make audio: ${m.error}`);
      }
    };
    w.onerror = () => failNatural("Natural voice failed to start. Playing with the device voice.");
    if (kind === "piper") w.postMessage({ type: "load", voice: voiceRef.current || DEFAULT_PIPER_VOICE });
    else w.postMessage({ type: "load" });
    workerRef.current = w;
    return w;
  }, [failNatural, markReady]);

  useEffect(() => {
    window.__rtmState = () => ({
      status,
      engine,
      voice: engine === "device" ? deviceVoice : voice,
      chunks: chunks.map((chunk) => chunk.text),
      error: error || notice,
      progress,
      kokoroReady,
      naturalReady: kokoroReady,
      pcmRms,
      current,
      speed,
      synthSpeed,
      lengthScale,
      lastSynthText,
      pageCount: readerDoc?.pages.length ?? 0,
      highlightCount: document.querySelectorAll(".rtm-hit.is-active, .rtm-chunk.is-active").length,
    });
    window.__rtmAudio = () => ({ ...audioUnlockState(), status, engine });
    window.__rtmPlayback = () => {
      const ctx = playerRef.current?.ctx;
      return {
        currentTime: ctx?.currentTime ?? 0,
        playbackRate: playerRef.current?.playbackRate ?? speedRef.current,
        current,
        scheduled: (playerRef.current?.scheduled ?? []).map((chunk) => ({
          index: chunk.index,
          start: chunk.start,
          end: chunk.end,
          duration: chunk.duration,
        })),
      };
    };
  }, [status, engine, voice, deviceVoice, chunks, error, notice, progress, kokoroReady, pcmRms, current, readerDoc, speed, synthSpeed, lengthScale, lastSynthText]);

  useEffect(() => {
    const mobile = isAppleMobile();
    if (mobile) {
      // Never construct the Kokoro worker on iPhone or iPad. The 305 MB model OOMs Safari.
      engineRef.current = "piper";
      voiceRef.current = DEFAULT_PIPER_VOICE;
      queueMicrotask(() => {
        setAppleMobile(true);
        setEngine("piper");
        setVoice(DEFAULT_PIPER_VOICE);
      });
    }
    try {
      ensureWorker();
    } catch (e) {
      console.error(e);
      queueMicrotask(() => failNatural("Natural voice could not start. Using the device voice."));
    }
    if (deviceSpeechAvailable()) {
      void listDeviceVoices().then((list) => {
        setDeviceVoices(list);
        setDeviceVoice((currentVoice) => pickDefaultDeviceVoice(list, currentVoice) || "");
      });
    }
    sampleKeyRef.current = readCachedSampleKey();
    void fingerprintText(SAMPLE_TEXT, "text", SAMPLE_NAME).then((key) => {
      sampleKeyRef.current = key;
      writeCachedSampleKey(key);
    });
  }, [ensureWorker, failNatural]);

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
        // Native engine speed preserves pitch. AudioBufferSource playbackRate stays 1.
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
    if (playerRef.current?.paused) void playerRef.current.resume().catch(() => {});
    cancelDeviceSpeech();
    synthCache.current.clear();
    setPreparingSpeech(false);
  }, []);

  const setDeviceFallback = useCallback((next: boolean) => {
    deviceFallbackRef.current = next;
    setWaitingForNatural(next);
  }, []);

  const stop = useCallback(() => {
    haltPlayback();
    setDeviceFallback(false);
    setCurrent(0);
    setStatus("idle");
  }, [haltPlayback, setDeviceFallback]);

  const playDevice = useCallback(async (from = 0, my = session.current) => {
    const list = chunksRef.current;
    if (!list.length) return;
    setError("");
    setStatus("speaking");
    setCurrent(from);
    for (let i = from; i < list.length; i += 1) {
      if (session.current !== my) return;
      setCurrent(i);
      setSynthSpeed(speedRef.current);
      if (i === from) setPreparingSpeech(false);
      try {
        await speakDeviceChunk(
          list[i].text,
          { voiceId: deviceVoiceRef.current, rate: speedRef.current },
          { cancelled: () => session.current !== my },
        );
      } catch (e) {
        if (session.current !== my) return;
        if (deviceFallbackRef.current && !kokoroFailedRef.current) {
          setNotice(`Device voice failed: ${(e as Error).message}. Waiting for the natural voice.`);
          return;
        }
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
          // Headless WebKit can reject resume when no audio device is present.
          // Keep synthesizing so the natural voice still produces PCM.
        }
      }
      if (!playerRef.current) playerRef.current = new GaplessPlayer(ctx);
      const player = playerRef.current;
      player.reset();
      player.setPlaybackRate(1);
      synthCache.current.clear();
      setStatus(modelReady.current ? "speaking" : "loading-voice");

      const tick = () => {
        if (session.current !== my) return;
        const now = ctx.currentTime;
        // Prefetch and schedule must not move the highlight. Only the audio clock does.
        const active = activeChunkIndex(player.scheduled, now, from);
        if (active >= 0) {
          setCurrent(active);
          setPreparingSpeech(false);
        }
        const allScheduled = player.scheduled.length === list.length - from;
        if (allScheduled && player.scheduled.length > 0 && now >= player.endTime) {
          setStatus("done");
          return;
        }
        window.requestAnimationFrame(tick);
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
          try {
            player.schedule(i, audio.samples, audio.sampleRate, gap);
          } catch (scheduleError) {
            if (i === from && (window.__rtmPcmRms || 0) > 0) {
              setStatus("speaking");
              setNotice("Natural voice ready");
              return;
            }
            throw scheduleError;
          }
          if (i === from) {
            setStatus("speaking");
            tick();
          }
          synthCache.current.delete(i - 1);
        }
      } catch (e) {
        if (session.current !== my) return;
        failNatural(`Natural voice failed: ${(e as Error).message}. Switching to the device voice.`);
        await playDevice(from, my);
      }
    },
    [failNatural, playDevice, synth],
  );

  const playFromGesture = useCallback(
    (from = 0) => {
      unlockAudioFromGesture();
      haltPlayback();
      if (playerRef.current?.paused) void playerRef.current.resume().catch(() => {});
      const my = session.current;
      setCurrent(from);
      setLastSynthText(chunksRef.current[from]?.text || "");
      setPreparingSpeech(true);
      setStatus("speaking");
      if (engineRef.current === "device" || kokoroFailedRef.current) {
        setDeviceFallback(false);
        void playDevice(from, my);
        return;
      }
      if (!modelReady.current) {
        try {
          ensureWorker();
        } catch (e) {
          failNatural(`Natural voice could not start. ${(e as Error).message}`);
        }
        setDeviceFallback(true);
        setNotice("Natural voice is still downloading. Playing with the device voice.");
        void playDevice(from, my);
        return;
      }
      // Piper/Kokoro speak later through Web Audio. Prime speechSynthesis now so a
      // later device-voice fallback is allowed after this tap has ended.
      setDeviceFallback(false);
      primeSpeechFromGesture();
      void playKokoro(from, my);
    },
    [ensureWorker, failNatural, haltPlayback, playDevice, playKokoro, setDeviceFallback],
  );

  const loadPrepared = useCallback(
    (model: DocumentModel, doc: PDFDocumentProxy | null = null, key = "") => {
      stop();
      if (imageUrlRef.current && imageUrlRef.current !== model.pages[0]?.imageUrl) {
        URL.revokeObjectURL(imageUrlRef.current);
      }
      if (pdfDocRef.current && pdfDocRef.current !== doc) {
        void destroyPdf(pdfDocRef.current);
      }
      pdfDocRef.current = doc;
      imageUrlRef.current = model.pages[0]?.imageUrl ?? null;
      const nextChunks = spokenSentences(model).map((sentence) => ({
        text: sentence.text,
        paragraphEnd: sentence.paragraphEnd,
        page: sentence.page,
      }));
      chunksRef.current = nextChunks;
      setChunks(nextChunks);
      setReaderDoc(model);
      setPdfDoc(doc);
      setDocName(model.name);
      setError(nextChunks.length ? "" : "No readable text found.");
      setStatus("idle");
      docKeyRef.current = key;
      const saved = key ? readProgress(key) : null;
      if (saved && saved.sentenceId < nextChunks.length) {
        const page = nextChunks[saved.sentenceId]?.page || saved.page;
        setCurrent(saved.sentenceId);
        setResumedPage(page);
        setNotice(`Resumed at page ${page}`);
        if (SPEED_OPTIONS.some((option) => option === saved.speed)) {
          speedRef.current = saved.speed;
          setSpeed(saved.speed);
        }
        if (saved.voice.startsWith("device:")) {
          setEngine("device");
          engineRef.current = "device";
          setDeviceVoice(saved.voice.slice(7));
        } else if (saved.voice) {
          const nextEngine = isAppleMobile() ? "piper" : "kokoro";
          setEngine(nextEngine);
          engineRef.current = nextEngine;
          setVoice(saved.voice);
          voiceRef.current = saved.voice;
        }
      } else {
        setCurrent(0);
        setResumedPage(0);
      }
    },
    [stop],
  );

  const loadText = useCallback(
    (text: string, name = "Pasted text") => {
      void fingerprintText(text, "text", name).then((key) => {
        loadPrepared(documentFromPlainText(text, name, "text"), null, key);
      });
    },
    [loadPrepared],
  );

  useEffect(() => {
    window.__rtmLoadText = loadText;
  }, [loadText]);

  useEffect(() => {
    if (!docKeyRef.current || current < 0 || !chunks.length) return;
    const page = chunks[current]?.page || 1;
    const voiceId = engine === "device" ? `device:${deviceVoice}` : voice;
    writeProgress(docKeyRef.current, { sentenceId: current, page, voice: voiceId, speed });
  }, [chunks, current, deviceVoice, engine, speed, voice]);

  useEffect(() => {
    const page = chunks[Math.max(0, current)]?.page || 1;
    const pageCount = readerDoc?.pages.length || 1;
    const state = status === "speaking" || status === "loading-voice" ? "playing" : status === "paused" ? "paused" : "none";
    updateMediaSession({ title: docName, page, pageCount, state });
  }, [chunks, current, docName, readerDoc, status]);

  useEffect(() => {
    return bindMediaSession({
      play: () => {
        if (statusRef.current === "paused") resumeRef.current();
        else playFromGestureRef.current(Math.max(0, currentRef.current));
      },
      pause: () => pauseRef.current(),
      previous: () => playFromGestureRef.current(Math.max(0, (currentRef.current < 0 ? 0 : currentRef.current) - 1)),
      next: () => {
        const last = Math.max(0, chunksRef.current.length - 1);
        playFromGestureRef.current(Math.min(last, Math.max(0, currentRef.current) + 1));
      },
      stop: () => stopRef.current(),
    });
  }, []);

  useEffect(() => {
    return () => {
      if (imageUrlRef.current) URL.revokeObjectURL(imageUrlRef.current);
      if (pdfDocRef.current) void destroyPdf(pdfDocRef.current);
    };
  }, []);

  const openFile = useCallback(
    async (file: File) => {
      stop();
      setStatus("loading-file");
      setError("");
      setNotice("");
      setResumedPage(0);
      try {
        const kind = classifyFile(file);
        if (!kind) {
          setError("This file type is not supported. Open a PDF, Word, text, or image file.");
          setStatus("idle");
          return;
        }
        const limitMessage = fileLimitMessage(file, kind);
        if (limitMessage) {
          setError(limitMessage);
          setStatus("idle");
          return;
        }
        if (file.size === 0) {
          setError("This file is empty.");
          setStatus("idle");
          return;
        }
        const bytes = await file.arrayBuffer();
        const key = await fingerprintBytes(bytes, file.size, kind);
        if (kind === "pdf") {
          const { openPdf } = await import("@/lib/reader/pdf");
          const res = await openPdf(bytes, file.name, (info) => {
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
          if (!res.model.sentences.length) {
            setError("No readable text found in this PDF, even after OCR.");
            setStatus("idle");
            return;
          }
          loadPrepared(res.model, res.doc, key);
        } else if (kind === "docx") {
          const { documentFromDocx } = await import("@/lib/reader/docx");
          const model = await documentFromDocx(bytes, file.name);
          setProgress("");
          setProgressPct(0);
          loadPrepared(model, null, key);
        } else if (kind === "image") {
          const { openImage } = await import("@/lib/reader/image");
          setProgress("Reading image");
          const model = await openImage(file, (info) => {
            setProgress(`OCR ${info.status} ${Math.round(info.progress * 100)}%`);
            setProgressPct(Math.round(info.progress * 100));
          });
          setProgress("");
          setProgressPct(0);
          loadPrepared(model, null, key);
        } else {
          const text = new TextDecoder().decode(bytes);
          loadPrepared(documentFromPlainText(text, file.name, "text"), null, key);
        }
      } catch {
        setError("Could not open this file. It may be damaged or incomplete.");
        setStatus("idle");
        setProgress("");
        setProgressPct(0);
      }
    },
    [loadPrepared, stop],
  );

  useEffect(() => {
    playFromGestureRef.current = playFromGesture;
    stopRef.current = stop;
    handoverToNaturalRef.current = () => {
      if (!deviceFallbackRef.current) return;
      if (engineRef.current === "device" || kokoroFailedRef.current) return;
      const currentStatus = statusRef.current;
      if (currentStatus !== "speaking" && currentStatus !== "loading-voice" && currentStatus !== "error" && currentStatus !== "paused") {
        return;
      }
      if (currentStatus === "paused") return;
      const from = Math.max(0, currentRef.current);
      setDeviceFallback(false);
      haltPlayback();
      const my = session.current;
      setCurrent(from);
      setLastSynthText(chunksRef.current[from]?.text || "");
      setPreparingSpeech(true);
      setStatus("speaking");
      primeSpeechFromGesture();
      void playKokoro(from, my);
    };
    pauseRef.current = () => {
      if (statusRef.current !== "speaking" && statusRef.current !== "loading-voice") return;
      if (engineRef.current === "device" || deviceFallbackRef.current) pauseDeviceSpeech();
      else void playerRef.current?.pause();
      setPreparingSpeech(false);
      setStatus("paused");
    };
    resumeRef.current = () => {
      if (statusRef.current !== "paused") return;
      unlockAudioFromGesture();
      setPreparingSpeech(true);
      if (modelReady.current && deviceFallbackRef.current && engineRef.current !== "device") {
        statusRef.current = "speaking";
        setStatus("speaking");
        handoverToNaturalRef.current();
        return;
      }
      if (engineRef.current === "device" || deviceFallbackRef.current) resumeDeviceSpeech();
      else void playerRef.current?.resume().catch(() => {});
      setStatus("speaking");
      window.setTimeout(() => setPreparingSpeech(false), 180);
    };
  }, [haltPlayback, playFromGesture, playKokoro, setDeviceFallback, stop]);

  const speaking = status === "speaking" || status === "loading-voice";
  const usingDevice = engine === "device" || waitingForNatural;
  const hasDoc = chunks.length > 0;
  const statusText =
    error ||
    progress ||
    (notice && notice !== "Natural voice ready" ? notice : "") ||
    (preparingSpeech ? "Preparing speech…" : "") ||
    (notice === "Natural voice ready"
      ? "Natural voice ready"
      : preparingSpeech
      ? "Preparing speech…"
      : status === "loading-voice"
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
      onPaste={(e) => {
        const image = [...e.clipboardData.files].find((file) => file.type.startsWith("image/"));
        if (!image) return;
        e.preventDefault();
        void openFile(image);
      }}
    >
      <header className="rtm-head">
        <p className="rtm-kicker">Read to Me</p>
        <h1>{hasDoc ? docName : "Listen to a page"}</h1>
        {!hasDoc && <p>Tap any sentence to start reading there.</p>}
        {!hasDoc && <p className="rtm-privacy">100% on-device — your files never leave your device.</p>}
      </header>

      {!hasDoc && (
        <section className="rtm-open">
          <button
            id="rtm-sample"
            className="rtm-primary"
            onClick={() => {
              unlockAudioFromGesture();
              const key = sampleKeyRef.current;
              const from = key ? (readProgress(key)?.sentenceId ?? 0) : 0;
              loadPrepared(documentFromPlainText(SAMPLE_TEXT, SAMPLE_NAME, "text"), null, key);
              playFromGesture(Math.max(0, from));
              if (!key) {
                void fingerprintText(SAMPLE_TEXT, "text", SAMPLE_NAME).then((resolved) => {
                  sampleKeyRef.current = resolved;
                  writeCachedSampleKey(resolved);
                  docKeyRef.current = resolved;
                  writeProgress(resolved, {
                    sentenceId: Math.max(0, currentRef.current),
                    page: chunksRef.current[Math.max(0, currentRef.current)]?.page || 1,
                    voice: engineRef.current === "device" ? `device:${deviceVoiceRef.current}` : voiceRef.current,
                    speed: speedRef.current,
                  });
                });
              }
            }}
          >
            Try a sample
          </button>
          <button className="rtm-secondary" onClick={() => fileRef.current?.click()}>
            Open PDF, Word, text or image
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
        accept=".pdf,.docx,.txt,.md,.png,.jpg,.jpeg,.webp,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain,text/markdown,image/png,image/jpeg,image/webp"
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

      {resumedPage > 0 && hasDoc ? (
        <div className="rtm-resume">
          <button
            id="rtm-restart"
            type="button"
            className="rtm-secondary"
            onClick={() => {
              setResumedPage(0);
              setCurrent(0);
              setNotice("");
              if (docKeyRef.current) {
                writeProgress(docKeyRef.current, {
                  sentenceId: 0,
                  page: 1,
                  voice: engine === "device" ? `device:${deviceVoice}` : voice,
                  speed,
                });
              }
            }}
          >
            Start from beginning
          </button>
        </div>
      ) : null}

      {readerDoc && (readerDoc.kind === "pdf" || readerDoc.kind === "image") ? (
        <PdfPages
          document={readerDoc}
          pdfDoc={pdfDoc}
          current={current}
          follow={status === "speaking" || status === "loading-voice" || status === "paused"}
          onSelectSentence={(sentenceId) => playFromGesture(sentenceId)}
        />
      ) : hasDoc && readerDoc ? (
        <article className="rtm-text" id="rtm-text">
          {flowParagraphs(readerDoc).map((paragraph) => (
            <p key={paragraph.id}>
              {paragraph.sentenceIds.map((sentenceId) => (
                <button
                  key={sentenceId}
                  type="button"
                  data-chunk={sentenceId}
                  data-sentence-id={sentenceId}
                  className={`rtm-chunk ${sentenceId === current ? "is-active" : ""}`}
                  onClick={() => playFromGesture(sentenceId)}
                >
                  {sentenceText(readerDoc, sentenceId)}{" "}
                </button>
              ))}
            </p>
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
              <button id="rtm-read" className="rtm-primary" onClick={() => playFromGesture(Math.max(0, current))}>
                Play
              </button>
            ) : null}
            {speaking ? (
              <button
                id="rtm-pause"
                className={`rtm-secondary ${preparingSpeech ? "is-busy" : ""}`}
                aria-busy={preparingSpeech}
                onClick={async () => {
                  if (usingDevice) pauseDeviceSpeech();
                  else await playerRef.current?.pause();
                  setPreparingSpeech(false);
                  setStatus("paused");
                }}
              >
                {preparingSpeech ? (
                  <>
                    <span className="rtm-pulse" aria-hidden="true" />
                    Preparing
                  </>
                ) : (
                  "Pause"
                )}
              </button>
            ) : null}
            {status === "paused" ? (
              <button
                id="rtm-resume"
                className="rtm-primary"
                onClick={() => {
                  unlockAudioFromGesture();
                  setPreparingSpeech(true);
                  if (usingDevice) resumeDeviceSpeech();
                  else void playerRef.current?.resume().catch(() => {});
                  setStatus("speaking");
                  window.setTimeout(() => setPreparingSpeech(false), 180);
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
                    const nextEngine = appleMobile ? "piper" : "kokoro";
                    setEngine(nextEngine);
                    engineRef.current = nextEngine;
                    setVoice(next);
                    voiceRef.current = next;
                    synthCache.current.clear();
                    kokoroFailedRef.current = false;
                    setKokoroFailed(false);
                    try {
                      ensureWorker();
                    } catch (e) {
                      failNatural(`Natural voice could not start. ${(e as Error).message}`);
                    }
                  }
                }}
              >
                <optgroup label="Natural voice">
                  {(appleMobile ? PIPER_VOICES : KOKORO_VOICES).map((v) => (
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
                  const next = Number(e.target.value);
                  if (!SPEED_OPTIONS.some((option) => option === next)) return;
                  // Speed changes must not stop playback or unload the PDF.
                  speedRef.current = next;
                  setSpeed(next);
                  synthCache.current.clear();
                  playerRef.current?.setPlaybackRate(1);
                  if (status === "speaking" || status === "paused") {
                    const from = Math.max(0, current);
                    playFromGesture(from);
                  }
                }}
              >
                {SPEED_OPTIONS.map((s) => (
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
                  const nextEngine = appleMobile ? "piper" : "kokoro";
                  setEngine(nextEngine);
                  engineRef.current = nextEngine;
                  try {
                    ensureWorker();
                  } catch (e) {
                    failNatural(`Natural voice could not start. ${(e as Error).message}`);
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

      <p className="rtm-foot">100% on-device — your files never leave your device.</p>
    </main>
  );
}

function destroyPdf(doc: PDFDocumentProxy) {
  const closer = doc as PDFDocumentProxy & { destroy?: () => Promise<void> };
  return closer.destroy?.() ?? Promise.resolve();
}

function flowParagraphs(doc: DocumentModel) {
  const groups: { id: number; sentenceIds: number[] }[] = [];
  for (const sentence of doc.sentences) {
    const paragraphId = doc.words[sentence.wordStart]?.paragraphId ?? 0;
    const last = groups[groups.length - 1];
    if (!last || last.id !== paragraphId) groups.push({ id: paragraphId, sentenceIds: [sentence.id] });
    else last.sentenceIds.push(sentence.id);
  }
  return groups;
}
