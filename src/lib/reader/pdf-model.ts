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
  let previous: { column: number; y: number; lastWord: string } | null = null;
  const gaps: number[] = [];
  for (let i = 1; i < lines.length; i += 1) {
    if (lines[i].column === lines[i - 1].column) gaps.push(Math.abs(lines[i - 1].y - lines[i].y));
  }
  const pitch = [...gaps].filter((gap) => gap > 0).sort((a, b) => a - b)[Math.floor(gaps.length / 2)] || 12;

  for (const line of lines) {
    const kept = line.items.filter((item) => item.str.trim());
    if (!kept.length) continue;
    const lineText = kept.map((item) => item.str).join(" ").replace(/\s+/g, " ").trim();
    const lineBox = boxFromPdfItem(
      {
        x: Math.min(...kept.map((item) => item.x)),
        y: Math.min(...kept.map((item) => item.y)),
        w: Math.max(...kept.map((item) => item.x + item.w)) - Math.min(...kept.map((item) => item.x)),
        h: Math.max(...kept.map((item) => item.h)),
      },
      viewport,
    );
    if (isPageNumberText(lineText) && (lineBox.y < 0.1 || lineBox.y > 0.9)) continue;
    if (previous && startsNewParagraph(previous, line, kept, pitch)) paragraphId += 1;
    previous = {
      column: line.column,
      y: line.y,
      lastWord: kept[kept.length - 1]?.str.trim().split(/\s+/).pop() || "",
    };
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
  const lines = visualLines(words);
  const columns = detectOcrColumns(words);
  if (columns.length < 2) return lines.flatMap((line) => line.words);
  const ordered: T[] = [];
  const pending = [...lines].sort((a, b) => a.centerY - b.centerY);
  const flushColumns = (band: typeof lines) => {
    for (let index = 0; index < columns.length; index += 1) {
      const columnLines = band
        .filter((line) => !line.fullWidth && line.column === index)
        .sort((a, b) => a.centerY - b.centerY);
      for (const line of columnLines) ordered.push(...line.words);
    }
    const loose = band.filter((line) => !line.fullWidth && line.column < 0).sort((a, b) => a.centerY - b.centerY);
    for (const line of loose) ordered.push(...line.words);
  };
  let band: typeof lines = [];
  for (const line of pending) {
    line.column = columnForCenter(line, columns);
    line.fullWidth = line.end - line.start >= 0.55 || crossesOcrGutter(line, columns);
    if (line.fullWidth) {
      flushColumns(band);
      band = [];
      ordered.push(...line.words);
    } else {
      band.push(line);
    }
  }
  flushColumns(band);
  return ordered;
}

function visualLines<T extends { text: string; box: NormBox }>(words: T[]) {
  const lines: { words: T[]; centerY: number; start: number; end: number; column: number; fullWidth: boolean }[] = [];
  for (const word of [...words].sort((a, b) => centerY(a.box) - centerY(b.box) || a.box.x - b.box.x)) {
    const line = lines.find(
      (candidate) => Math.abs(candidate.centerY - centerY(word.box)) <= Math.max(word.box.h, lineHeight(candidate)) * 0.55,
    );
    if (!line) {
      lines.push({
        words: [word],
        centerY: centerY(word.box),
        start: word.box.x,
        end: word.box.x + word.box.w,
        column: 0,
        fullWidth: false,
      });
      continue;
    }
    line.words.push(word);
    line.centerY = line.words.reduce((sum, item) => sum + centerY(item.box), 0) / line.words.length;
  }
  const split: typeof lines = [];
  for (const line of lines) {
    line.words.sort((a, b) => a.box.x - b.box.x);
    let run: T[] = [];
    const flush = () => {
      if (!run.length) return;
      split.push({
        words: run,
        centerY: run.reduce((sum, item) => sum + centerY(item.box), 0) / run.length,
        start: Math.min(...run.map((item) => item.box.x)),
        end: Math.max(...run.map((item) => item.box.x + item.box.w)),
        column: 0,
        fullWidth: false,
      });
      run = [];
    };
    for (const word of line.words) {
      const prev = run[run.length - 1];
      if (prev && word.box.x - (prev.box.x + prev.box.w) > 0.08) flush();
      run.push(word);
    }
    flush();
  }
  return split;
}

function linesInReadingOrder<T extends { text: string; box: NormBox }>(words: T[]) {
  const lines: { words: T[]; centerY: number }[] = [];
  for (const word of words) {
    const last = lines[lines.length - 1];
    const prev = last?.words[last.words.length - 1];
    const sameLine =
      last &&
      prev &&
      Math.abs(last.centerY - centerY(word.box)) <= Math.max(prev.box.h, word.box.h) * 0.55 &&
      word.box.x + 0.01 >= prev.box.x;
    if (!sameLine || !last) {
      lines.push({ words: [word], centerY: centerY(word.box) });
      continue;
    }
    last.words.push(word);
    last.centerY = last.words.reduce((sum, item) => sum + centerY(item.box), 0) / last.words.length;
  }
  return lines;
}

function lineHeight(line: { words: { box: NormBox }[] }) {
  return Math.max(...line.words.map((word) => word.box.h), 0.012);
}

function centerY(box: NormBox) {
  return box.y + box.h / 2;
}

function detectOcrColumns(words: { box: NormBox }[]) {
  if (words.length < 4) return [];
  const bins = 200;
  const covered = new Array<number>(bins + 1).fill(0);
  for (const word of words) {
    const start = Math.max(0, Math.floor(word.box.x * bins));
    const end = Math.min(bins, Math.ceil((word.box.x + word.box.w) * bins));
    for (let x = start; x < end; x += 1) covered[x] += 1;
  }
  const lineCount = visualLines(words.map((word) => ({ text: "", box: word.box }))).length;
  const valley = Math.max(1, Math.floor(lineCount * 0.04));
  const gutters: { start: number; end: number }[] = [];
  let runStart = -1;
  for (let x = 0; x <= bins; x += 1) {
    const empty = x < bins && covered[x] <= valley;
    if (empty && runStart < 0) runStart = x;
    if ((!empty || x === bins) && runStart >= 0) {
      // Word gaps inside a line are narrow. A column gutter has to be wider than that,
      // and both sides need more than one word, or a space between "beta" and "gamma"
      // looks like a second column.
      if ((x - runStart) / bins >= 0.045) {
        const leftCount = words.filter((word) => word.box.x + word.box.w / 2 < runStart / bins).length;
        const rightCount = words.filter((word) => word.box.x + word.box.w / 2 > x / bins).length;
        if (leftCount >= 2 && rightCount >= 2) gutters.push({ start: runStart / bins, end: x / bins });
      }
      runStart = -1;
    }
  }
  if (!gutters.length) return [];
  const bounds = [0, ...gutters.flatMap((gutter) => [gutter.start, gutter.end]), 1];
  const columns: { start: number; end: number }[] = [];
  for (let i = 0; i < bounds.length - 1; i += 2) {
    const start = bounds[i];
    const end = bounds[i + 1];
    const members = words.filter((word) => {
      const mid = word.box.x + word.box.w / 2;
      return mid >= start && mid <= end;
    });
    if (members.length < 2) continue;
    columns.push({
      start: Math.min(...members.map((word) => word.box.x)),
      end: Math.max(...members.map((word) => word.box.x + word.box.w)),
    });
  }
  return columns.length >= 2 ? columns.sort((a, b) => a.start - b.start) : [];
}

function columnForCenter(
  line: { start: number; end: number },
  columns: { start: number; end: number }[],
) {
  const mid = (line.start + line.end) / 2;
  const index = columns.findIndex((column) => mid >= column.start && mid <= column.end);
  if (index >= 0) return index;
  let best = 0;
  let dist = Infinity;
  columns.forEach((column, columnIndex) => {
    const d = mid < column.start ? column.start - mid : mid > column.end ? mid - column.end : 0;
    if (d < dist) {
      best = columnIndex;
      dist = d;
    }
  });
  return best;
}

function crossesOcrGutter(line: { start: number; end: number }, columns: { start: number; end: number }[]) {
  for (let i = 0; i < columns.length - 1; i += 1) {
    if (line.start < columns[i].end && line.end > columns[i + 1].start) return true;
  }
  return false;
}

function startsNewParagraph(
  previous: { column: number; y: number; lastWord: string },
  line: { column: number; y: number },
  kept: { str: string }[],
  pitch: number,
) {
  const gap = Math.abs(previous.y - line.y);
  const columnChanged = line.column !== previous.column;
  if (!columnChanged && gap <= pitch * 1.6) return false;
  const firstWord = kept[0]?.str.trim().split(/\s+/)[0] || "";
  const continues = !/[.!?:]["'”’)\]]*$/.test(previous.lastWord) && /^[\p{Ll}]/u.test(firstWord);
  if (continues && (columnChanged || gap <= pitch * 2.1)) return false;
  return true;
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
        .filter((box) => box.text.trim())
        .map((box) => ({ text: box.text.trim(), box: { x: box.x, y: box.y, w: box.w, h: box.h } })),
    ),
  );
  const lines = linesInReadingOrder(ordered).filter((line) => {
    const text = line.words.map((word) => word.text).join(" ");
    return !(isPageNumberText(text) && (line.centerY < 0.1 || line.centerY > 0.9));
  });
  const pitches = lines.slice(1).map((line, index) => Math.abs(line.centerY - lines[index].centerY)).filter((gap) => gap > 0);
  const pitch = [...pitches].sort((a, b) => a - b)[Math.floor(pitches.length / 2)] || 0.03;
  const words: WordToken[] = [];
  let paragraphId = startParagraphId;
  let previousY: number | null = null;
  for (const line of lines) {
    if (previousY !== null && Math.abs(line.centerY - previousY) > pitch * 1.6) paragraphId += 1;
    previousY = line.centerY;
    for (const item of line.words) {
      const split = splitItemIntoWords(item.text, item.box, pageNumber, paragraphId, startWordId + words.length);
      words.push(...split);
    }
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
