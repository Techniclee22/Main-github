// Same-origin tesseract.js OCR for scanned PDF pages. Assets live under
// /tesseract so they load under Cross-Origin-Embedder-Policy: require-corp.

import { createWorker, type Worker } from "tesseract.js";
import type { PageBox } from "@/lib/reader/boxes";

export type OcrProgress = {
  status: string;
  progress: number;
};

export type OcrPageResult = {
  text: string;
  boxes: PageBox[];
  width: number;
  height: number;
};

let workerPromise: Promise<Worker> | null = null;
let progressHandler: ((progress: OcrProgress) => void) | null = null;

async function getWorker() {
  if (!workerPromise) {
    workerPromise = createWorker("eng", 1, {
      workerPath: "/tesseract/worker.min.js",
      corePath: "/tesseract/core",
      langPath: "/tesseract/lang",
      workerBlobURL: false,
      gzip: true,
      logger: (message) => {
        if (progressHandler && typeof message.progress === "number" && message.status) {
          progressHandler({ status: String(message.status), progress: message.progress });
        }
      },
    });
  }
  return workerPromise;
}

export async function recognizeImageText(
  source: HTMLCanvasElement | Blob | string,
  onProgress?: (progress: OcrProgress) => void,
): Promise<string> {
  const page = await recognizePage(source, onProgress);
  return page.text;
}

export async function recognizePage(
  source: HTMLCanvasElement | Blob | string,
  onProgress?: (progress: OcrProgress) => void,
): Promise<OcrPageResult> {
  progressHandler = onProgress ?? null;
  try {
    const worker = await getWorker();
    const result = await worker.recognize(source, {}, { text: true, blocks: true });
    const width = source instanceof HTMLCanvasElement ? source.width : 1;
    const height = source instanceof HTMLCanvasElement ? source.height : 1;
    const boxes: PageBox[] = [];
    const lines = result.data.blocks?.flatMap((block) => block.paragraphs.flatMap((paragraph) => paragraph.lines)) ?? [];
    for (const line of lines) {
      for (const word of line.words) {
        const text = word.text?.trim();
        if (!text) continue;
        boxes.push({
          text,
          x: word.bbox.x0 / width,
          y: word.bbox.y0 / height,
          w: Math.max(0.01, (word.bbox.x1 - word.bbox.x0) / width),
          h: Math.max(0.01, (word.bbox.y1 - word.bbox.y0) / height),
        });
      }
    }
    return { text: result.data.text?.trim() ?? "", boxes, width, height };
  } finally {
    progressHandler = null;
  }
}

export async function terminateOcrWorker() {
  if (!workerPromise) return;
  const worker = await workerPromise;
  await worker.terminate();
  workerPromise = null;
}
