// Client-side PDF open, visual page data, and OCR fallback. Nothing is uploaded.

import type { PDFDocumentProxy, PDFPageProxy } from "pdfjs-dist";
import { documentFromWords, type DocumentModel, type WordToken } from "./document";
import { recognizePage, terminateOcrWorker } from "./ocr";
import {
  usableCharCount,
  wordsFromOcrBoxes,
  wordsFromPdfPage,
  type PdfPageWords,
} from "./pdf-model";

type Item = { str: string; transform: number[]; width: number; height: number; hasEOL?: boolean };

const MIN_TEXT_CHARS = 24;

export type PdfProgress = {
  page: number;
  total: number;
  stage: "text" | "ocr";
  ocrPage?: number;
  ocrTotal?: number;
  detail?: string;
};

export type OpenedPdf = {
  doc: PDFDocumentProxy;
  model: DocumentModel;
  ocrPages: number;
};

declare global {
  interface Window {
    __rtmPdfRenders?: number;
  }
}

export async function openPdf(
  data: ArrayBuffer,
  name: string,
  onProgress?: (progress: PdfProgress) => void,
): Promise<OpenedPdf> {
  installPdfPolyfills();
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdfjs/pdf.worker.min.mjs";
  const doc = await pdfjs.getDocument({ data: new Uint8Array(data) }).promise;
  const pages: PdfPageWords[] = [];
  let paragraphId = 0;
  let wordId = 0;
  let selectableChars = 0;

  for (let p = 1; p <= doc.numPages; p += 1) {
    const page = await doc.getPage(p);
    const viewport = page.getViewport({ scale: 1 });
    const content = await page.getTextContent();
    const items = (content.items as Item[]).filter((it) => typeof it.str === "string");
    const extracted = wordsFromPdfPage(items, viewport, p, wordId, paragraphId);
    pages.push({
      pageNumber: p,
      width: viewport.width,
      height: viewport.height,
      words: extracted.words,
      selectableChars: extracted.selectableChars,
    });
    wordId += extracted.words.length;
    paragraphId = extracted.nextParagraphId;
    selectableChars += extracted.selectableChars;
    onProgress?.({ page: p, total: doc.numPages, stage: "text" });
  }

  // Illustrated booklets already have selectable text. OCR only a true scan.
  const scanned = selectableChars < MIN_TEXT_CHARS;
  let ocrPages = 0;
  if (scanned) {
    try {
      for (let i = 0; i < pages.length; i += 1) {
        const pageNumber = pages[i].pageNumber;
        onProgress?.({
          page: pageNumber,
          total: doc.numPages,
          stage: "ocr",
          ocrPage: i + 1,
          ocrTotal: pages.length,
        });
        const page = await doc.getPage(pageNumber);
        const canvas = await renderPage(page, 2.4);
        const ocr = await recognizePage(canvas, (progress) => {
          onProgress?.({
            page: pageNumber,
            total: doc.numPages,
            stage: "ocr",
            ocrPage: i + 1,
            ocrTotal: pages.length,
            detail: `${progress.status} ${Math.round(progress.progress * 100)}%`,
          });
        });
        if (ocr.words.length) {
          const words = wordsFromOcrBoxes(
            ocr.words.map((word) => ({ text: word.text, ...word.box })),
            pageNumber,
            0,
            pageNumber * 1000,
          );
          pages[i] = { ...pages[i], words, selectableChars: usableCharCount(ocr.text) };
          ocrPages += 1;
        }
      }
    } finally {
      await terminateOcrWorker();
    }
  }

  const words: WordToken[] = pages.flatMap((page) => page.words);
  const model = documentFromWords(
    name,
    "pdf",
    pages.map((page) => ({
      pageNumber: page.pageNumber,
      kind: "pdf" as const,
      width: page.width,
      height: page.height,
    })),
    words,
  );

  return { doc, model, ocrPages };
}

export async function renderPdfPage(
  page: PDFPageProxy,
  canvas: HTMLCanvasElement,
  cssWidth: number,
  signal?: AbortSignal,
) {
  if (signal?.aborted) return null;
  if (typeof window !== "undefined") {
    window.__rtmPdfRenders = (window.__rtmPdfRenders || 0) + 1;
  }
  const base = page.getViewport({ scale: 1 });
  const scale = cssWidth / base.width;
  const mobile = window.innerWidth < 800;
  const dpr = Math.min(window.devicePixelRatio || 1, mobile ? 1.5 : 2);
  const viewport = page.getViewport({ scale: scale * dpr });
  canvas.width = Math.max(1, Math.floor(viewport.width));
  canvas.height = Math.max(1, Math.floor(viewport.height));
  canvas.style.width = `${cssWidth}px`;
  canvas.style.height = `${(cssWidth * base.height) / base.width}px`;
  const canvasContext = canvas.getContext("2d");
  if (!canvasContext) throw new Error("Could not create a canvas for the PDF page.");
  canvasContext.fillStyle = "#ffffff";
  canvasContext.fillRect(0, 0, canvas.width, canvas.height);
  const task = page.render({ canvas, canvasContext, viewport });
  const cancel = () => task.cancel();
  signal?.addEventListener("abort", cancel, { once: true });
  try {
    await task.promise;
    return task;
  } catch (error) {
    const name = error && typeof error === "object" && "name" in error ? String(error.name) : "";
    if (signal?.aborted || name === "RenderingCancelledException") return null;
    throw error;
  } finally {
    signal?.removeEventListener("abort", cancel);
  }
}

function installPdfPolyfills() {
  const mapProto = Map.prototype as Map<unknown, unknown> & {
    getOrInsertComputed?: (key: unknown, callback: (key: unknown) => unknown) => unknown;
  };
  if (typeof mapProto.getOrInsertComputed !== "function") {
    mapProto.getOrInsertComputed = function (key, callback) {
      if (this.has(key)) return this.get(key);
      const value = callback(key);
      this.set(key, value);
      return value;
    };
  }
}

async function renderPage(page: PDFPageProxy, scale: number) {
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.floor(viewport.width));
  canvas.height = Math.max(1, Math.floor(viewport.height));
  const canvasContext = canvas.getContext("2d", { willReadFrequently: true });
  if (!canvasContext) throw new Error("Could not create a canvas for OCR.");
  canvasContext.fillStyle = "#ffffff";
  canvasContext.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvas, canvasContext, viewport }).promise;
  return canvas;
}
