import test from "node:test";
import assert from "node:assert/strict";
import { fingerprintBytes, fingerprintText } from "../src/lib/reader/progress.ts";
import { classifyFile, fileLimitMessage, PDF_LIMIT_BYTES } from "../src/lib/reader/limits.ts";
import { SAMPLE_TEXT } from "../src/lib/reader/sample.ts";

test("document fingerprints use size and a hash, not file contents", async () => {
  const bytes = new TextEncoder().encode("harbour lights").buffer;
  const first = await fingerprintBytes(bytes, bytes.byteLength, "text");
  const second = await fingerprintBytes(bytes, bytes.byteLength, "text");
  assert.equal(first, second);
  assert.match(first, /^text:\d+:[0-9a-f]{64}$/);
  assert.equal(first.includes("harbour"), false);
  const sample = await fingerprintText(SAMPLE_TEXT, "text", "Sample page");
  assert.match(sample, /^text:\d+:[0-9a-f]{64}$/);
  assert.equal(sample.includes("harbour"), false);
});

test("file limits and unsupported types stay explicit", () => {
  const pdf = { name: "book.pdf", type: "application/pdf", size: PDF_LIMIT_BYTES + 1 };
  assert.equal(classifyFile(pdf), "pdf");
  assert.match(fileLimitMessage(pdf, "pdf"), /100 MB/);
  assert.equal(classifyFile({ name: "notes.exe", type: "application/octet-stream", size: 12 }), null);
});
