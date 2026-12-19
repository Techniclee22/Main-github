// Client-side Word extraction. mammoth reads the .docx in the browser.

import { documentFromPlainText } from "./text";
import type { DocumentModel } from "./document";

export async function documentFromDocx(data: ArrayBuffer, name: string): Promise<DocumentModel> {
  const mammoth = await import("mammoth");
  const nodeBuffer = (globalThis as { Buffer?: { from(data: ArrayBuffer): Uint8Array } }).Buffer;
  const result = nodeBuffer
    ? await mammoth.extractRawText({ buffer: nodeBuffer.from(data) as never })
    : await mammoth.extractRawText({ arrayBuffer: data });
  return documentFromPlainText(result.value || "", name, "docx");
}
