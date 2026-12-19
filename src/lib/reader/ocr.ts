// Same-origin tesseract.js OCR for scanned PDF pages. Assets live under
// /tesseract so they load under Cross-Origin-Embedder-Policy: require-corp.

import { createWorker, type Worker } from "tesseract.js";

export type OcrProgress = {
  status: string;
  progress: number;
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
  progressHandler = onProgress ?? null;
  try {
    const worker = await getWorker();
    const result = await worker.recognize(source);
    return result.data.text?.trim() ?? "";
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
