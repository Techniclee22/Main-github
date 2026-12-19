// Client-side PDF text extraction with pdf.js. Pages with no usable text layer
// are rendered to canvas and read with tesseract.js. Nothing is uploaded.

import type { PDFPageProxy } from "pdfjs-dist";
import { recognizeImageText, terminateOcrWorker } from "@/lib/reader/ocr";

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

export async function extractPdfText(
  data: ArrayBuffer,
  onProgress?: (progress: PdfProgress) => void,
): Promise<{ text: string; pages: number; emptyPages: number; ocrPages: number }> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdfjs/pdf.worker.min.mjs";
  const doc = await pdfjs.getDocument({ data: new Uint8Array(data) }).promise;
  const pageTexts: string[] = [];
  const needsOcr: number[] = [];

  for (let p = 1; p <= doc.numPages; p += 1) {
    const page = await doc.getPage(p);
    const content = await page.getTextContent();
    const items = (content.items as Item[]).filter((it) => typeof it.str === "string");
    const pageText = layoutPage(items);
    pageTexts.push(pageText);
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
      const canvas = await renderPage(page);
      const ocrText = await recognizeImageText(canvas, (progress) => {
        onProgress?.({
          page: pageNumber,
          total: doc.numPages,
          stage: "ocr",
          ocrPage: i + 1,
          ocrTotal: needsOcr.length,
          detail: `${progress.status} ${Math.round(progress.progress * 100)}%`,
        });
      });
      if (ocrText.trim()) {
        pageTexts[pageNumber - 1] = ocrText;
        ocrPages += 1;
      }
    }
  } finally {
    if (needsOcr.length) await terminateOcrWorker();
    await doc.loadingTask.destroy();
  }

  const emptyPages = pageTexts.filter((text) => usableCharCount(text) < MIN_TEXT_CHARS).length;
  return { text: joinPages(pageTexts), pages: doc.numPages, emptyPages, ocrPages };
}

function usableCharCount(text: string) {
  return (text.match(/[\p{L}\p{N}]/gu) || []).length;
}

async function renderPage(page: PDFPageProxy) {
  const viewport = page.getViewport({ scale: 2.4 });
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

/** Group items into lines by baseline y, order lines top-to-bottom, split columns when a page has two. */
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

/** Join pages; carry a sentence across a page break when the page does not end a sentence. */
function joinPages(pages: string[]): string {
  let out = "";
  for (const page of pages) {
    const t = page.trim();
    if (!t) continue;
    if (!out) out = t;
    else if (/[.!?:"”’)]$/.test(out)) out += "\n\n" + t;
    else if (/[\p{L}]-$/u.test(out)) out = out.slice(0, -1) + t;
    else out += " " + t.replace(/^/, "");
  }
  return out;
}
