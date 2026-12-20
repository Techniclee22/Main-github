import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import JSZip from "jszip";
import { writeMultiPagePdf } from "./fixtures/write-multipage-pdf.mjs";
import {
  documentFromPdfPages,
  documentFromOcrWords,
  wordsFromPdfPage,
} from "../src/lib/reader/pdf-model.ts";
import { documentFromWords, sentenceBoxes, sentenceText } from "../src/lib/reader/document.ts";
import { documentFromDocx } from "../src/lib/reader/docx.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

test("multi-sentence pdf.js items keep word boxes aligned across a 5-page booklet", async () => {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const fixtureDir = join(root, "scripts/fixtures");
  mkdirSync(fixtureDir, { recursive: true });
  const fixture = join(fixtureDir, "multi-page-columns.pdf");
  writeMultiPagePdf(fixture, 5);
  const data = new Uint8Array(readFileSync(fixture));
  const pdf = await pdfjs.getDocument({ data, disableWorker: true }).promise;
  assert.equal(pdf.numPages, 5);

  const pages = [];
  let wordId = 0;
  let paragraphId = 0;
  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
    const page = await pdf.getPage(pageNumber);
    const viewport = page.getViewport({ scale: 1 });
    const content = await page.getTextContent();
    const items = content.items.filter((entry) => typeof entry.str === "string");
    const extracted = wordsFromPdfPage(items, viewport, pageNumber, wordId, paragraphId);
    pages.push({
      pageNumber,
      width: viewport.width,
      height: viewport.height,
      words: extracted.words,
      selectableChars: extracted.selectableChars,
    });
    wordId += extracted.words.length;
    paragraphId = extracted.nextParagraphId;
    assert.equal(
      extracted.words.some((word, index, words) => {
        if (!/^\d{1,4}$/.test(word.text)) return false;
        const prev = words[index - 1];
        return !prev || prev.box?.y !== word.box?.y;
      }),
      false,
      `page ${pageNumber} kept a standalone page number`,
    );
  }

  const doc = documentFromPdfPages("multi-page-columns.pdf", pages);
  assert.ok(doc.sentences.length > 20);

  const closer = doc.sentences.find((sentence) => sentenceText(doc, sentence.id) === "Left closer.");
  const continues = doc.sentences.find((sentence) => sentenceText(doc, sentence.id) === "Left continues here.");
  assert.ok(closer && continues, "multi-sentence pdf.js item should split into two sentences");
  const closerBox = sentenceBoxes(doc, closer.id)[0];
  const continueBox = sentenceBoxes(doc, continues.id)[0];
  assert.ok(closerBox && continueBox);
  assert.ok(closerBox.x < continueBox.x, "first sentence should keep the left-half boxes");
  assert.ok(Math.abs(closerBox.y - continueBox.y) < 0.02);

  for (const sentence of doc.sentences) {
    const words = doc.words.slice(sentence.wordStart, sentence.wordEnd);
    const boxes = sentenceBoxes(doc, sentence.id);
    assert.equal(sentenceText(doc, sentence.id).length > 0, true);
    if (!words.some((word) => word.box)) continue;
    assert.ok(boxes.length > 0, `sentence ${sentence.id} lost its boxes`);
    for (const box of boxes) {
      const covered = words.some((word) => {
        if (!word.box) return false;
        const overlapX = box.x < word.box.x + word.box.w && word.box.x < box.x + box.w;
        const overlapY = box.y < word.box.y + word.box.h && word.box.y < box.y + box.h;
        return overlapX && overlapY;
      });
      assert.ok(covered, `sentence ${sentence.id} highlight drifted off its words`);
    }
    const wordTop = Math.min(...words.filter((word) => word.box).map((word) => word.box.y));
    const boxTop = Math.min(...boxes.map((box) => box.y));
    assert.ok(Math.abs(wordTop - boxTop) < 0.01, `sentence ${sentence.id} y drifted`);
  }

  const first = sentenceBoxes(doc, 0)[0];
  const last = sentenceBoxes(doc, doc.sentences.length - 1)[0];
  assert.ok(first && last);
  assert.notEqual(first.y.toFixed(3), last.y.toFixed(3));
});

test("docx adapter produces words and sentence spans", async () => {
  const fixture = join(root, "scripts/fixtures/sample.docx");
  await writeDocx(fixture, [
    "The harbour lights came on before the tide turned.",
    "A second paragraph keeps its own sentences.",
  ]);
  const bytes = readFileSync(fixture);
  const model = await documentFromDocx(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), "sample.docx");
  assert.equal(model.kind, "docx");
  assert.equal(model.pages[0].kind, "flow");
  assert.ok(model.words.length >= 8);
  assert.ok(model.sentences.length >= 2);
  assert.equal(sentenceText(model, 0), "The harbour lights came on before the tide turned.");
  assert.equal(model.words[model.sentences[0].wordStart].text, "The");
});

test("kerning-split PDF items and ligatures speak as one word", () => {
  const viewport = {
    width: 612,
    height: 792,
    convertToViewportPoint: (x, y) => [x, 792 - y],
  };
  const items = [
    { str: "f", transform: [1, 0, 0, 1, 72, 700], width: 4, height: 12 },
    { str: "i", transform: [1, 0, 0, 1, 76, 700], width: 3.2, height: 12 },
    { str: "gh", transform: [1, 0, 0, 1, 79.2, 700], width: 12, height: 12 },
    { str: "ter", transform: [1, 0, 0, 1, 91.2, 700], width: 16, height: 12 },
  ];
  const extracted = wordsFromPdfPage(items, viewport, 1, 0, 0);
  const splitDoc = documentFromPdfPages("kerning.pdf", [
    { pageNumber: 1, width: 612, height: 792, words: extracted.words, selectableChars: extracted.selectableChars },
  ]);
  assert.equal(splitDoc.words.length, 1);
  assert.equal(sentenceText(splitDoc, 0), "fighter");
  assert.equal(sentenceText(splitDoc, 0).includes(" "), false);

  const ligature = documentFromWords(
    "ligature.pdf",
    "pdf",
    [{ pageNumber: 1, kind: "pdf", width: 612, height: 792 }],
    [{ id: 0, text: "ﬁghter", page: 1, paragraphId: 0, box: { x: 0.1, y: 0.2, w: 0.2, h: 0.03 } }],
  );
  assert.equal(ligature.words[0].text, "fighter");
  assert.equal(sentenceText(ligature, 0), "fighter");
});

test("OCR wrapped lines stay left to right inside each column", () => {
  const words = [
    { text: "Alpha", box: { x: 0.08, y: 0.2, w: 0.12, h: 0.03 } },
    { text: "beta", box: { x: 0.22, y: 0.201, w: 0.1, h: 0.022 } },
    { text: "gamma", box: { x: 0.34, y: 0.199, w: 0.12, h: 0.028 } },
    { text: "continues", box: { x: 0.08, y: 0.26, w: 0.16, h: 0.024 } },
    { text: "here.", box: { x: 0.26, y: 0.261, w: 0.1, h: 0.03 } },
    { text: "Right", box: { x: 0.58, y: 0.2, w: 0.12, h: 0.03 } },
    { text: "column", box: { x: 0.72, y: 0.2, w: 0.14, h: 0.025 } },
    { text: "text.", box: { x: 0.58, y: 0.26, w: 0.1, h: 0.03 } },
  ];
  const model = documentFromOcrWords("columns.png", words, { pageNumber: 1, width: 800, height: 1000 });
  assert.deepEqual(
    model.words.map((word) => word.text),
    ["Alpha", "beta", "gamma", "continues", "here.", "Right", "column", "text."],
  );
  assert.equal(sentenceText(model, 0), "Alpha beta gamma continues here.");
});

test("a PDF sentence can wrap from column 1 into column 2", () => {
  const viewport = {
    width: 612,
    height: 792,
    convertToViewportPoint: (x, y) => [x, 792 - y],
  };
  const items = [
    { str: "Left column first sentence.", transform: [1, 0, 0, 1, 54, 640], width: 180, height: 12 },
    { str: "Left column second sentence.", transform: [1, 0, 0, 1, 54, 610], width: 190, height: 12 },
    { str: "The fighter moves", transform: [1, 0, 0, 1, 54, 120], width: 140, height: 12 },
    { str: "into cover.", transform: [1, 0, 0, 1, 330, 640], width: 90, height: 12 },
    { str: "Right column second sentence.", transform: [1, 0, 0, 1, 330, 610], width: 200, height: 12 },
    { str: "Right column third sentence.", transform: [1, 0, 0, 1, 330, 580], width: 190, height: 12 },
  ];
  const extracted = wordsFromPdfPage(items, viewport, 1, 0, 0);
  const doc = documentFromPdfPages("wrap.pdf", [
    { pageNumber: 1, width: 612, height: 792, words: extracted.words, selectableChars: extracted.selectableChars },
  ]);
  const spoken = doc.sentences.map((sentence) => sentenceText(doc, sentence.id));
  assert.ok(spoken.includes("The fighter moves into cover."), spoken.join(" | "));
});

test("body numbers stay in the sentence and margin page numbers drop", () => {
  const viewport = {
    width: 612,
    height: 792,
    convertToViewportPoint: (x, y) => [x, 792 - y],
  };
  const items = [
    { str: "add", transform: [1, 0, 0, 1, 72, 500], width: 24, height: 12 },
    { str: "1", transform: [1, 0, 0, 1, 102, 500], width: 8, height: 12 },
    { str: "to", transform: [1, 0, 0, 1, 116, 500], width: 14, height: 12 },
    { str: "Toughness.", transform: [1, 0, 0, 1, 136, 500], width: 70, height: 12 },
    { str: "17", transform: [1, 0, 0, 1, 300, 28], width: 14, height: 10 },
  ];
  const extracted = wordsFromPdfPage(items, viewport, 1, 0, 0);
  const doc = documentFromPdfPages("numbers.pdf", [
    { pageNumber: 1, width: 612, height: 792, words: extracted.words, selectableChars: extracted.selectableChars },
  ]);
  assert.equal(sentenceText(doc, 0), "add 1 to Toughness.");
  assert.equal(doc.words.some((word) => word.text === "17"), false);
});

test("image OCR words map into the document model", () => {
  const model = documentFromOcrWords(
    "scan.png",
    [
      { text: "Harbour", box: { x: 0.1, y: 0.2, w: 0.18, h: 0.04 } },
      { text: "lights.", box: { x: 0.3, y: 0.2, w: 0.16, h: 0.04 } },
      { text: "Second", box: { x: 0.1, y: 0.3, w: 0.16, h: 0.04 } },
      { text: "sentence.", box: { x: 0.28, y: 0.3, w: 0.2, h: 0.04 } },
    ],
    { pageNumber: 1, width: 800, height: 600 },
  );
  assert.equal(model.kind, "image");
  assert.equal(model.words.length, 4);
  assert.equal(model.sentences.length, 2);
  assert.equal(sentenceText(model, 0), "Harbour lights.");
  assert.equal(sentenceText(model, 1), "Second sentence.");
  const boxes = sentenceBoxes(model, 0);
  assert.equal(boxes.length, 1);
  assert.ok(boxes[0].w > 0.3);
  assert.ok(model.words.every((word) => word.box && word.box.x >= 0 && word.box.x <= 1));
});

async function writeDocx(path, paragraphs) {
  const zip = new JSZip();
  zip.file(
    "[Content_Types].xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`,
  );
  zip.file(
    "_rels/.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`,
  );
  const body = paragraphs.map((text) => `<w:p><w:r><w:t>${text}</w:t></w:r></w:p>`).join("");
  zip.file(
    "word/document.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}</w:body></w:document>`,
  );
  writeFileSync(path, await zip.generateAsync({ type: "nodebuffer" }));
}
