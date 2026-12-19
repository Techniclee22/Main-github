// Client-side PDF open, visual page data, and OCR fallback. Nothing is uploaded.

import type { PDFDocumentProxy, PDFPageProxy } from "pdfjs-dist";
import { attachBoxes, type PageBox, type ReaderChunk } from "@/lib/reader/boxes";
import { recognizePage, terminateOcrWorker } from "@/lib/reader/ocr";
import { layoutPage, readingOrderIndexes } from "@/lib/reader/columns";
import { prepareDocument } from "@/lib/reader/text";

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

export type PdfPageModel = {
  pageNumber: number;
  width: number;
  height: number;
  text: string;
  boxes: PageBox[];
  ocr: boolean;
};

export type OpenedPdf = {
  doc: PDFDocumentProxy;
  pages: PdfPageModel[];
  chunks: ReaderChunk[];
  text: string;
  ocrPages: number;
};

export async function openPdf(
  data: ArrayBuffer,
  onProgress?: (progress: PdfProgress) => void,
): Promise<OpenedPdf> {
  installPdfPolyfills();
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdfjs/pdf.worker.min.mjs";
  const doc = await pdfjs.getDocument({ data: new Uint8Array(data) }).promise;
  const pages: PdfPageModel[] = [];
  const needsOcr: number[] = [];

  for (let p = 1; p <= doc.numPages; p += 1) {
    const page = await doc.getPage(p);
    const viewport = page.getViewport({ scale: 1 });
    const content = await page.getTextContent();
    const items = (content.items as Item[]).filter((it) => typeof it.str === "string");
    const order = readingOrderIndexes(items, viewport.width, viewport.height);
    const orderedItems = order.map((index) => items[index]);
    const boxes = textItemBoxes(orderedItems, viewport);
    const pageText = layoutPage(items, viewport.width, viewport.height);
    pages.push({
      pageNumber: p,
      width: viewport.width,
      height: viewport.height,
      text: pageText,
      boxes,
      ocr: false,
    });
    if (usableCharCount(pageText) < MIN_TEXT_CHARS) needsOcr.push(p);
    onProgress?.({ page: p, total: doc.numPages, stage: "text" });
  }

  let ocrPages = 0;
  try {
    for (let i = 0; i < needsOcr.length; i += 1) {
      const pageNumber = needsOcr[i];
      onProgress?.({
        page: pageNumber,
        total: doc.numPages,
        stage: "ocr",
        ocrPage: i + 1,
        ocrTotal: needsOcr.length,
      });
      const page = await doc.getPage(pageNumber);
      const canvas = await renderPage(page, 2.4);
      const ocr = await recognizePage(canvas, (progress) => {
        onProgress?.({
          page: pageNumber,
          total: doc.numPages,
          stage: "ocr",
          ocrPage: i + 1,
          ocrTotal: needsOcr.length,
          detail: `${progress.status} ${Math.round(progress.progress * 100)}%`,
        });
      });
      if (ocr.text.trim()) {
        pages[pageNumber - 1] = {
          ...pages[pageNumber - 1],
          text: ocr.text,
          boxes: orderOcrBoxes(ocr.boxes),
          ocr: true,
        };
        ocrPages += 1;
      }
    }
  } finally {
    if (needsOcr.length) await terminateOcrWorker();
  }

  const chunks: ReaderChunk[] = [];
  for (const page of pages) {
    const pageChunks = prepareDocument(page.text).map((chunk) => ({
      ...chunk,
      page: page.pageNumber,
      boxes: [] as PageBox[],
    }));
    chunks.push(...attachBoxes(pageChunks, page.boxes));
  }

  return {
    doc,
    pages,
    chunks,
    text: pages.map((page) => page.text).filter(Boolean).join("\n\n"),
    ocrPages,
  };
}

export async function renderPdfPage(
  page: PDFPageProxy,
  canvas: HTMLCanvasElement,
  cssWidth: number,
) {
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
  await task.promise;
  return task;
}

function orderOcrBoxes(boxes: PageBox[]) {
  if (boxes.length < 4) return boxes;
  const starts = boxes.map((box) => box.x).sort((a, b) => a - b);
  const clusters: number[][] = [];
  for (const start of starts) {
    const last = clusters[clusters.length - 1];
    if (!last || start - last[last.length - 1] > 0.08) clusters.push([start]);
    else last.push(start);
  }
  const columns = clusters.filter((cluster) => cluster.length >= 2).map((cluster) => Math.min(...cluster));
  if (columns.length < 2) return [...boxes].sort((a, b) => a.y - b.y || a.x - b.x);
  return [...boxes].sort((a, b) => {
    const col = (box: PageBox) => {
      let best = 0;
      let dist = Infinity;
      columns.forEach((start, index) => {
        const d = Math.abs(box.x - start);
        if (d < dist) {
          best = index;
          dist = d;
        }
      });
      return best;
    };
    const colA = col(a);
    const colB = col(b);
    if (colA !== colB) return colA - colB;
    return a.y - b.y || a.x - b.x;
  });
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

function usableCharCount(text: string) {
  return (text.match(/[\p{L}\p{N}]/gu) || []).length;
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

function textItemBoxes(
  items: Item[],
  viewport: {
    width: number;
    height: number;
    convertToViewportPoint: (x: number, y: number) => number[];
  },
): PageBox[] {
  const boxes: PageBox[] = [];
  for (const item of items) {
    const text = item.str.trim();
    if (!text) continue;
    const x = item.transform[4];
    const y = item.transform[5];
    const w = Math.abs(item.width) || 8;
    const h = Math.abs(item.height) || 10;
    // PDF user space is bottom-left. Convert both corners so the box matches the canvas.
    const [x1, y1] = viewport.convertToViewportPoint(x, y);
    const [x2, y2] = viewport.convertToViewportPoint(x + w, y + h);
    const left = Math.min(x1, x2);
    const top = Math.min(y1, y2);
    boxes.push({
      text,
      x: left / viewport.width,
      y: top / viewport.height,
      w: Math.abs(x2 - x1) / viewport.width,
      h: Math.abs(y2 - y1) / viewport.height,
    });
  }
  return boxes;
}

