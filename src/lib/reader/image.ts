// Screenshot and photo adapter. OCR word boxes become DocumentModel tokens.

import { documentFromWords, type DocumentModel, type PageSurface, type WordToken } from "./document";
import { documentFromOcrWords, wordsFromOcrBoxes } from "./pdf-model";
import { recognizePage, terminateOcrWorker, type OcrProgress } from "./ocr";

export { documentFromOcrWords };

export async function openImage(
  file: File,
  onProgress?: (progress: OcrProgress) => void,
): Promise<DocumentModel> {
  const imageUrl = URL.createObjectURL(file);
  try {
    const canvas = await drawImageFile(file);
    const ocr = await recognizePage(canvas, onProgress);
    const page: PageSurface = {
      pageNumber: 1,
      kind: "image",
      width: canvas.width,
      height: canvas.height,
      imageUrl,
    };
    const words: WordToken[] = wordsFromOcrBoxes(
      ocr.words.map((word) => ({ text: word.text, ...word.box })),
      1,
      0,
      0,
    );
    return documentFromWords(file.name, "image", [page], words);
  } catch (error) {
    URL.revokeObjectURL(imageUrl);
    throw error;
  } finally {
    await terminateOcrWorker();
  }
}

async function drawImageFile(file: File) {
  const bitmap = await createImageBitmap(file);
  const scale = bitmap.width < 1800 ? 1800 / Math.max(1, bitmap.width) : 1;
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("Could not read this image.");
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas;
}
