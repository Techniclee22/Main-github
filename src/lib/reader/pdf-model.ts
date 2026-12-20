// Turn ordered pdf.js text items into word tokens with proportional sub-boxes.
// A sentence never receives a separately matched box list.

import { orderPageLines, type LayoutItem } from "./columns";
import {
  documentFromWords,
  isPageNumberText,
  type DocumentModel,
  type NormBox,
  type PageSurface,
  type WordToken,
} from "./document";

export type PdfViewport = {
  width: number;
  height: number;
  convertToViewportPoint: (x: number, y: number) => number[];
};

export type PdfPageWords = {
  pageNumber: number;
  width: number;
  height: number;
  words: WordToken[];
  selectableChars: number;
};

export function usableCharCount(text: string) {
  return (text.match(/[\p{L}\p{N}]/gu) || []).length;
}

export function wordsFromPdfPage(
  items: LayoutItem[],
  viewport: PdfViewport,
  pageNumber: number,
  startWordId: number,
  startParagraphId: number,
): { words: WordToken[]; nextParagraphId: number; selectableChars: number } {
  const lines = orderPageLines(items, viewport.width, viewport.height);
  const words: WordToken[] = [];
  let paragraphId = startParagraphId;
  let selectableChars = 0;
  let previous: { column: number; y: number } | null = null;
  const gaps: number[] = [];
  for (let i = 1; i < lines.length; i += 1) {
    if (lines[i].column === lines[i - 1].column) gaps.push(Math.abs(lines[i - 1].y - lines[i].y));
  }
  const pitch = [...gaps].filter((gap) => gap > 0).sort((a, b) => a - b)[Math.floor(gaps.length / 2)] || 12;

  for (const line of lines) {
    const kept = line.items.filter((item) => item.str.trim() && !isPageNumberText(item.str));
    if (!kept.length) continue;
    if (
      previous &&
      (line.column !== previous.column || Math.abs(previous.y - line.y) > pitch * 1.6)
    ) {
      paragraphId += 1;
    }
    previous = { column: line.column, y: line.y };
    for (const item of coalesceKerningRuns(kept)) {
      const box = boxFromPdfItem(item, viewport);
      const split = splitItemIntoWords(item.str, box, pageNumber, paragraphId, startWordId + words.length);
      words.push(...split);
      selectableChars += usableCharCount(item.str);
    }
  }

  return { words, nextParagraphId: paragraphId + 1, selectableChars };
}

export function documentFromPdfPages(
  name: string,
  pages: PdfPageWords[],
  kind: DocumentModel["kind"] = "pdf",
): DocumentModel {
  const surfaces: PageSurface[] = pages.map((page) => ({
    pageNumber: page.pageNumber,
    kind: "pdf",
    width: page.width,
    height: page.height,
  }));
  const words = pages.flatMap((page) => page.words);
  return documentFromWords(name, kind, surfaces, words);
}

function coalesceKerningRuns<T extends { str: string; x: number; y: number; w: number; h: number }>(items: T[]): T[] {
  const runs: T[] = [];
  for (const item of items) {
    const prev = runs[runs.length - 1];
    const gap = prev ? item.x - (prev.x + prev.w) : Infinity;
    const limit = prev ? Math.max(1.5, Math.min(prev.h, item.h) * 0.16) : 0;
    const touching =
      prev &&
      gap <= limit &&
      !/\s$/.test(prev.str) &&
      !/^\s/.test(item.str);
    if (!touching || !prev) {
      runs.push({ ...item });
      continue;
    }
    const right = Math.max(prev.x + prev.w, item.x + item.w);
    prev.str = `${prev.str}${item.str}`;
    prev.x = Math.min(prev.x, item.x);
    prev.w = right - prev.x;
    prev.h = Math.max(prev.h, item.h);
    prev.y = Math.max(prev.y, item.y);
  }
  return runs;
}

export function splitItemIntoWords(
  raw: string,
  box: NormBox,
  page: number,
  paragraphId: number,
  startId: number,
): WordToken[] {
  const words: WordToken[] = [];
  const length = Math.max(raw.length, 1);
  const pattern = /\S+/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(raw))) {
    const start = match.index / length;
    const end = (match.index + match[0].length) / length;
    words.push({
      id: startId + words.length,
      text: match[0],
      page,
      paragraphId,
      box: {
        x: box.x + box.w * start,
        y: box.y,
        w: Math.max(0.004, box.w * (end - start)),
        h: box.h,
      },
    });
  }
  return words;
}

export function boxFromPdfItem(
  item: { x: number; y: number; w: number; h: number },
  viewport: PdfViewport,
): NormBox {
  const [x1, y1] = viewport.convertToViewportPoint(item.x, item.y);
  const [x2, y2] = viewport.convertToViewportPoint(item.x + item.w, item.y + item.h);
  const left = Math.min(x1, x2);
  const top = Math.min(y1, y2);
  return {
    x: left / viewport.width,
    y: top / viewport.height,
    w: Math.abs(x2 - x1) / viewport.width,
    h: Math.abs(y2 - y1) / viewport.height,
  };
}

export function orderOcrWords<T extends { text: string; box: NormBox }>(words: T[]): T[] {
  const byLine = [...words].sort((a, b) => a.box.y - b.box.y || a.box.x - b.box.x);
  if (byLine.length < 4) return byLine;
  // Cluster line starts, not every word start. Later words on a line sit further right
  // and must not look like a second column.
  const lineStarts: number[] = [];
  let lineY = -1;
  for (const word of byLine) {
    if (lineY < 0 || Math.abs(word.box.y - lineY) > Math.max(word.box.h, 0.012) * 0.7) {
      lineStarts.push(word.box.x);
      lineY = word.box.y;
    }
  }
  const starts = [...lineStarts].sort((a, b) => a - b);
  const clusters: number[][] = [];
  for (const start of starts) {
    const last = clusters[clusters.length - 1];
    if (!last || start - last[last.length - 1] > 0.12) clusters.push([start]);
    else last.push(start);
  }
  const columns = clusters.filter((cluster) => cluster.length >= 2).map((cluster) => Math.min(...cluster));
  if (columns.length < 2) return byLine;
  return [...words].sort((a, b) => {
    const col = (word: T) => {
      let best = 0;
      let dist = Infinity;
      columns.forEach((start, index) => {
        const d = Math.abs(word.box.x - start);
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
    return a.box.y - b.box.y || a.box.x - b.box.x;
  });
}

export function documentFromOcrWords(
  name: string,
  words: { text: string; box: NormBox }[],
  page: { pageNumber: number; width?: number; height?: number; imageUrl?: string },
): DocumentModel {
  const tokens = wordsFromOcrBoxes(
    words.map((word) => ({ text: word.text, ...word.box })),
    page.pageNumber,
    0,
    0,
  );
  return documentFromWords(
    name,
    "image",
    [{ pageNumber: page.pageNumber, kind: "image", width: page.width, height: page.height, imageUrl: page.imageUrl }],
    tokens,
  );
}

export function wordsFromOcrBoxes(
  boxes: { text: string; x: number; y: number; w: number; h: number }[],
  pageNumber: number,
  startWordId: number,
  startParagraphId: number,
): WordToken[] {
  const ordered = coalesceOcrFragments(
    orderOcrWords(
      boxes
        .filter((box) => box.text.trim() && !isPageNumberText(box.text))
        .map((box) => ({ text: box.text.trim(), box: { x: box.x, y: box.y, w: box.w, h: box.h } })),
    ),
  );
  const words: WordToken[] = [];
  let paragraphId = startParagraphId;
  let previousY: number | null = null;
  for (const item of ordered) {
    if (previousY !== null && Math.abs(item.box.y - previousY) > 0.035) paragraphId += 1;
    previousY = item.box.y;
    const split = splitItemIntoWords(item.text, item.box, pageNumber, paragraphId, startWordId + words.length);
    words.push(...split);
  }
  return words;
}

function coalesceOcrFragments<T extends { text: string; box: NormBox }>(items: T[]): T[] {
  const runs: T[] = [];
  for (const item of items) {
    const prev = runs[runs.length - 1];
    const sameLine = prev && Math.abs(prev.box.y - item.box.y) <= Math.max(prev.box.h, item.box.h) * 0.6;
    const gap = prev ? item.box.x - (prev.box.x + prev.box.w) : Infinity;
    const fragment = prev && looksLikeSplitFragment(prev.text, item.text);
    if (!prev || !sameLine || !fragment || gap > Math.min(prev.box.h, item.box.h) * 0.08) {
      runs.push({ ...item, box: { ...item.box } });
      continue;
    }
    const right = Math.max(prev.box.x + prev.box.w, item.box.x + item.box.w);
    const bottom = Math.max(prev.box.y + prev.box.h, item.box.y + item.box.h);
    prev.text = `${prev.text}${item.text}`;
    prev.box.x = Math.min(prev.box.x, item.box.x);
    prev.box.y = Math.min(prev.box.y, item.box.y);
    prev.box.w = right - prev.box.x;
    prev.box.h = bottom - prev.box.y;
  }
  return runs;
}

function looksLikeSplitFragment(left: string, right: string) {
  const a = left.replace(/[^\p{L}]/gu, "");
  const b = right.replace(/[^\p{L}]/gu, "");
  if (!a || !b) return false;
  return a.length <= 3 || b.length <= 3;
}
