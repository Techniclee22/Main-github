import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ts = require("typescript");
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const source = readFileSync(join(root, "src/lib/reader/columns.ts"), "utf8");
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;
const tmp = join(root, ".tmp-columns.mjs");
writeFileSync(tmp, compiled);
const { layoutPage, orderPageLines } = await import(tmp);
const { mergeLineBoxes } = await import("../src/lib/reader/document.ts");
const { writeMultiPagePdf } = await import("./fixtures/write-multipage-pdf.mjs");

function item(str, x, y, width = 80, height = 12) {
  return { str, transform: [1, 0, 0, 1, x, y], width, height };
}

test("two-column page reads the left column fully before the right column", () => {
  const items = [
    item("Handbook", 72, 740, 200),
    item("Left one.", 72, 680, 160),
    item("Left two.", 72, 650, 160),
    item("Right one.", 340, 680, 160),
    item("Right two.", 340, 650, 160),
  ];
  const text = layoutPage(items, 612);
  const leftOne = text.indexOf("Left one.");
  const leftTwo = text.indexOf("Left two.");
  const rightOne = text.indexOf("Right one.");
  const rightTwo = text.indexOf("Right two.");
  assert.ok(leftOne >= 0 && leftTwo > leftOne, text);
  assert.ok(rightOne > leftTwo, text);
  assert.ok(rightTwo > rightOne, text);
});

test("real two-column PDF fixture extracts column 1 before column 2", async () => {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const fixtureDir = join(root, "scripts/fixtures");
  mkdirSync(fixtureDir, { recursive: true });
  const fixture = join(fixtureDir, "two-column.pdf");
  writeTwoColumnPdf(fixture);
  const data = new Uint8Array(readFileSync(fixture));
  const doc = await pdfjs.getDocument({ data, disableWorker: true }).promise;
  const page = await doc.getPage(1);
  const content = await page.getTextContent();
  const items = content.items.filter((entry) => typeof entry.str === "string");
  const text = layoutPage(items, page.getViewport({ scale: 1 }).width);
  const leftA = text.indexOf("Left column first sentence.");
  const leftB = text.indexOf("Left column second sentence.");
  const rightA = text.indexOf("Right column first sentence.");
  const rightB = text.indexOf("Right column second sentence.");
  assert.ok(leftA >= 0 && leftB > leftA, text);
  assert.ok(rightA > leftB, `expected left column before right column, got:\n${text}`);
  assert.ok(rightB > rightA, text);
});

test("banner, footer, and two columns stay in reading order on every page", async () => {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const fixture = join(root, "scripts/fixtures/multi-page-columns.pdf");
  writeMultiPagePdf(fixture);
  const data = new Uint8Array(readFileSync(fixture));
  const doc = await pdfjs.getDocument({ data, disableWorker: true }).promise;
  assert.equal(doc.numPages, 5);
  for (let pageNumber = 1; pageNumber <= doc.numPages; pageNumber += 1) {
    const page = await doc.getPage(pageNumber);
    const viewport = page.getViewport({ scale: 1 });
    const content = await page.getTextContent();
    const items = content.items.filter((entry) => typeof entry.str === "string");
    const text = layoutPage(items, viewport.width, viewport.height);
    const leftLast = text.indexOf(`Page ${pageNumber} left column third sentence.`);
    const rightFirst = text.indexOf(`Page ${pageNumber} right column first sentence.`);
    assert.ok(leftLast >= 0 && rightFirst > leftLast, `page ${pageNumber} crossed the gutter:\n${text}`);
    const lines = orderPageLines(items, viewport.width, viewport.height);
    for (const line of lines) {
      const columns = new Set(line.items.map((item) => (item.x < 300 ? "left" : "right")));
      if (!line.fullWidth) assert.equal(columns.size, 1, `merged across gutter: ${line.text}`);
    }
  }
});

test("page 17 style heading and split subtitle do not collapse the column gutter", () => {
  const items = [
    item("III. THE DESECRATION", 168, 672, 276, 18),
    item("FIRE MOUNT VARIANT", 118, 648, 182, 11),
    item("by", 304, 648, 16, 11),
    item("JASON MORNINGSTAR", 324, 648, 168, 11),
    item("Left column first sentence.", 54, 600, 230),
    item("Left column second sentence.", 54, 582, 230),
    item("Left column third sentence.", 54, 564, 230),
    item("Left column fourth sentence.", 54, 546, 230),
    item("Right column first sentence.", 294, 600, 230),
    item("Right column second sentence.", 294, 582, 230),
    item("Right column third sentence.", 294, 564, 230),
    item("Right column fourth sentence.", 294, 546, 230),
    item("Running footer", 250, 36, 110, 10),
  ];
  const text = layoutPage(items, 612, 792);
  const leftLast = text.indexOf("Left column fourth sentence.");
  const rightFirst = text.indexOf("Right column first sentence.");
  assert.ok(leftLast >= 0 && rightFirst > leftLast, text);
  const lines = orderPageLines(items, 612, 792);
  for (const line of lines) {
    const sides = new Set(line.items.map((entry) => (entry.x < 280 ? "left" : "right")));
    if (!line.fullWidth) assert.equal(sides.size, 1, `merged across gutter: ${line.text}`);
  }
});

test("highlight boxes merge into full-line rects covering every word", () => {
  const merged = mergeLineBoxes([
    { text: "Left", x: 0.1, y: 0.2, w: 0.08, h: 0.02 },
    { text: "column", x: 0.19, y: 0.2, w: 0.1, h: 0.02 },
    { text: "sentence.", x: 0.3, y: 0.201, w: 0.12, h: 0.02 },
  ]);
  assert.equal(merged.length, 1);
  assert.ok(merged[0].w > 0.3);
});

function writeTwoColumnPdf(path) {
  const lines = [
    "BT /F1 12 Tf 72 700 Td (Left column first sentence.) Tj ET",
    "BT /F1 12 Tf 72 670 Td (Left column second sentence.) Tj ET",
    "BT /F1 12 Tf 330 700 Td (Right column first sentence.) Tj ET",
    "BT /F1 12 Tf 330 670 Td (Right column second sentence.) Tj ET",
  ];
  const content = lines.join("\n");
  const objects = [
    "1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n",
    "2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n",
    "3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj\n",
    `4 0 obj << /Length ${content.length} >> stream\n${content}\nendstream endobj\n`,
    "5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n",
  ];
  let buf = "%PDF-1.4\n";
  const offsets = [0];
  for (const obj of objects) {
    offsets.push(buf.length);
    buf += obj;
  }
  const xref = buf.length;
  buf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const off of offsets.slice(1)) buf += `${String(off).padStart(10, "0")} 00000 n \n`;
  buf += `trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  writeFileSync(path, buf);
}
