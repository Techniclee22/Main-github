// Client-side PDF open, visual page data, and OCR fallback. Nothing is uploaded.

import type { PDFDocumentProxy, PDFPageProxy } from "pdfjs-dist";
import { attachBoxes, type PageBox, type ReaderChunk } from "@/lib/reader/boxes";
import { recognizePage, terminateOcrWorker } from "@/lib/reader/ocr";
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
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdfjs/pdf.worker.min.mjs";
  const doc = await pdfjs.getDocument({ data: new Uint8Array(data) }).promise;
  const pages: PdfPageModel[] = [];
  const needsOcr: number[] = [];

  for (let p = 1; p <= doc.numPages; p += 1) {
    const page = await doc.getPage(p);
    const viewport = page.getViewport({ scale: 1 });
    const content = await page.getTextContent();
    const items = (content.items as Item[]).filter((it) => typeof it.str === "string");
    const boxes = textItemBoxes(items, viewport);
    const pageText = layoutPage(items);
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
          boxes: ocr.boxes,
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
  const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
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
  viewport: { width: number; height: number; convertToViewportPoint: (x: number, y: number) => number[] },
): PageBox[] {
  const boxes: PageBox[] = [];
  for (const item of items) {
    const text = item.str.trim();
    if (!text) continue;
    const x = item.transform[4];
    const y = item.transform[5];
    const [vx, vy] = viewport.convertToViewportPoint(x, y);
    const w = Math.abs(item.width) || 8;
    const h = Math.abs(item.height) || 10;
    boxes.push({
      text,
      x: vx / viewport.width,
      y: (vy - h) / viewport.height,
      w: w / viewport.width,
      h: h / viewport.height,
    });
  }
  return boxes;
}

function layoutPage(items: Item[]): string {
  type Line = { y: number; x: number; parts: { x: number; end: number; str: string }[] };
  const lines: Line[] = [];
  for (const it of items) {
    if (!it.str.trim() && !it.hasEOL) continue;
    const x = it.transform[4];
    const y = it.transform[5];
    const h = Math.abs(it.height) || 10;
    let line = lines.find((l) => Math.abs(l.y - y) < h * 0.5);
    if (!line) {
      line = { y, x, parts: [] };
      lines.push(line);
    }
    line.parts.push({ x, end: x + (it.width || 0), str: it.str });
    line.x = Math.min(line.x, x);
  }
  lines.sort((a, b) => b.y - a.y);
  const rendered = lines.map((l) => {
    l.parts.sort((a, b) => a.x - b.x);
    let s = "";
    let prevEnd: number | null = null;
    for (const part of l.parts) {
      if (prevEnd !== null && part.x - prevEnd > 1.5 && !s.endsWith(" ") && !part.str.startsWith(" ")) s += " ";
      s += part.str;
      prevEnd = part.end;
    }
    return { y: l.y, x: l.x, text: s.replace(/\s+/g, " ").trim() };
  }).filter((l) => l.text);

  const gaps: number[] = [];
  for (let i = 1; i < rendered.length; i += 1) gaps.push(rendered[i - 1].y - rendered[i].y);
  const sorted = [...gaps].filter((g) => g > 0).sort((a, b) => a - b);
  const pitch = sorted[Math.floor(sorted.length / 2)] || 12;
  const out: string[] = [];
  rendered.forEach((l, i) => {
    if (i > 0 && rendered[i - 1].y - l.y > pitch * 1.6) out.push("");
    out.push(l.text);
  });
  return out.join("\n");
}
