// Column-aware PDF reading order. Full-width banners and running headers or
// footers stay in vertical order. Body text is read one column top-to-bottom
// before the next column.

export type LayoutItem = {
  str: string;
  transform: number[];
  width: number;
  height: number;
  hasEOL?: boolean;
};

export type PlacedItem = {
  str: string;
  x: number;
  y: number;
  w: number;
  h: number;
  index: number;
};

export type PageLine = {
  y: number;
  x: number;
  end: number;
  text: string;
  fullWidth: boolean;
  column: number;
  items: PlacedItem[];
};

const FULL_WIDTH = 0.58;
const SPAN_WIDTH = 0.55;
const GUTTER_MIN = 8;
const HEADING_SCALE = 1.22;

export function layoutPage(items: LayoutItem[], pageWidth = 612, pageHeight = 792): string {
  const lines = orderPageLines(items, pageWidth, pageHeight);
  if (!lines.length) return "";
  return joinLines(lines);
}

export function readingOrderIndexes(items: LayoutItem[], pageWidth = 612, pageHeight = 792): number[] {
  return orderPageItems(items, pageWidth, pageHeight).map((item) => item.index);
}

export function orderPageItems(items: LayoutItem[], pageWidth = 612, pageHeight = 792): PlacedItem[] {
  return orderPageLines(items, pageWidth, pageHeight).flatMap((line) => line.items);
}

export function orderPageLines(items: LayoutItem[], pageWidth = 612, pageHeight = 792): PageLine[] {
  const placed = items
    .map((item, index) => ({ ...placeItem(item), index }))
    .filter((item) => item.str.trim());
  if (!placed.length) return [];

  const medianHeight = medianItemHeight(placed);
  const spanning = new Set<number>();
  for (const item of placed) {
    if (isFurniture(item, pageWidth, pageHeight) || item.h >= medianHeight * HEADING_SCALE) spanning.add(item.index);
  }
  for (const line of continuousLines(placed)) {
    const start = Math.min(...line.map((item) => item.x));
    const end = Math.max(...line.map((item) => item.x + item.w));
    if (end - start >= pageWidth * SPAN_WIDTH) {
      for (const item of line) spanning.add(item.index);
    }
  }
  const furniture = placed.filter((item) => spanning.has(item.index));
  const body = placed.filter((item) => !spanning.has(item.index));
  const detected = detectColumns(body, pageWidth);
  const columns = detected.columns;
  const lines = [
    ...groupLines(furniture, -2),
    ...groupLines(body, columns).map((line) =>
      columns.length >= 2 && crossesGutter(line, detected.gutters) ? { ...line, fullWidth: true, column: -2 } : line,
    ),
  ];

  const banners = lines.filter((line) => line.fullWidth).sort((a, b) => b.y - a.y || a.x - b.x);
  const bodyLines = lines.filter((line) => !line.fullWidth);
  if (columns.length < 2) {
    return [...lines].sort((a, b) => b.y - a.y || a.x - b.x);
  }

  const ordered: PageLine[] = [];
  let cursor = Infinity;
  const flushBand = (top: number, bottom: number) => {
    const band = bodyLines.filter((line) => line.y < top - 1 && line.y > bottom + 1);
    for (let index = 0; index < columns.length; index += 1) {
      ordered.push(...band.filter((line) => line.column === index).sort((a, b) => b.y - a.y || a.x - b.x));
    }
    ordered.push(...band.filter((line) => line.column < 0).sort((a, b) => b.y - a.y || a.x - b.x));
  };

  for (const banner of banners) {
    flushBand(cursor, banner.y);
    ordered.push(banner);
    cursor = banner.y;
  }
  flushBand(cursor, -Infinity);
  return ordered;
}

function placeItem(item: LayoutItem): Omit<PlacedItem, "index"> {
  return {
    str: item.str,
    x: item.transform[4],
    y: item.transform[5],
    w: Math.abs(item.width) || 8,
    h: Math.abs(item.height) || 10,
  };
}

function isFurniture(item: PlacedItem, pageWidth: number, pageHeight: number) {
  if (item.w >= pageWidth * FULL_WIDTH) return true;
  const topBand = item.y >= pageHeight - 56;
  const bottomBand = item.y <= 48;
  if (!topBand && !bottomBand) return false;
  const center = item.x + item.w / 2;
  const centered = Math.abs(center - pageWidth / 2) < pageWidth * 0.22;
  return centered || item.w >= pageWidth * 0.28;
}

function medianItemHeight(items: PlacedItem[]) {
  const heights = items.map((item) => item.h).sort((a, b) => a - b);
  return heights[Math.floor(heights.length / 2)] || 12;
}

function continuousLines(items: PlacedItem[]): PlacedItem[][] {
  const groups: PlacedItem[][] = [];
  for (const item of [...items].sort((a, b) => b.y - a.y || a.x - b.x)) {
    const group = groups.find((candidate) => Math.abs(candidate[0].y - item.y) < Math.max(item.h, 8) * 0.55);
    if (group) group.push(item);
    else groups.push([item]);
  }
  const lines: PlacedItem[][] = [];
  for (const group of groups) {
    group.sort((a, b) => a.x - b.x);
    let run: PlacedItem[] = [];
    for (const item of group) {
      const prev = run[run.length - 1];
      if (prev && item.x - (prev.x + prev.w) > GUTTER_MIN) {
        lines.push(run);
        run = [];
      }
      run.push(item);
    }
    if (run.length) lines.push(run);
  }
  return lines;
}

function crossesGutter(line: PageLine, gutters: { start: number; end: number }[]) {
  return gutters.some((gutter) => line.x < gutter.start && line.end > gutter.end);
}

function detectColumns(
  items: PlacedItem[],
  pageWidth: number,
): { columns: { start: number; end: number }[]; gutters: { start: number; end: number }[] } {
  if (items.length < 4) return { columns: [], gutters: [] };
  const width = Math.max(1, Math.ceil(pageWidth));
  const covered = new Array<number>(width + 1).fill(0);
  for (const item of items) {
    const start = Math.max(0, Math.floor(item.x));
    const end = Math.min(width, Math.ceil(item.x + item.w));
    for (let x = start; x < end; x += 1) covered[x] += 1;
  }

  const bodyLineCount = continuousLines(items).length;
  const valley = Math.max(1, Math.floor(bodyLineCount * 0.04));
  const gutters: { start: number; end: number }[] = [];
  let runStart = -1;
  for (let x = 0; x <= width; x += 1) {
    const empty = x < width && covered[x] <= valley;
    if (empty && runStart < 0) runStart = x;
    if ((!empty || x === width) && runStart >= 0) {
      const runEnd = x;
      if (runEnd - runStart >= GUTTER_MIN) {
        const left = items.some((item) => item.x + item.w <= runStart + 1);
        const right = items.some((item) => item.x >= runEnd - 1);
        const leftCount = items.filter((item) => item.x + item.w / 2 < runStart).length;
        const rightCount = items.filter((item) => item.x + item.w / 2 > runEnd).length;
        if (left && right && leftCount >= 2 && rightCount >= 2) gutters.push({ start: runStart, end: runEnd });
      }
      runStart = -1;
    }
  }
  if (!gutters.length) return { columns: [], gutters: [] };

  const bounds = [0, ...gutters.flatMap((gutter) => [gutter.start, gutter.end]), pageWidth];
  const columns: { start: number; end: number }[] = [];
  for (let i = 0; i < bounds.length - 1; i += 2) {
    const start = bounds[i];
    const end = bounds[i + 1];
    const members = items.filter((item) => {
      const mid = item.x + item.w / 2;
      return mid >= start && mid <= end;
    });
    if (members.length < 2) continue;
    columns.push({
      start: Math.min(...members.map((item) => item.x)),
      end: Math.max(...members.map((item) => item.x + item.w)),
    });
  }
  return {
    columns: columns.length >= 2 ? columns.sort((a, b) => a.start - b.start) : [],
    gutters: columns.length >= 2 ? gutters : [],
  };
}

function columnFor(item: PlacedItem, columns: { start: number; end: number }[]) {
  if (!columns.length) return 0;
  const mid = item.x + item.w / 2;
  let best = 0;
  let bestDist = Infinity;
  columns.forEach((column, index) => {
    const dist = mid < column.start ? column.start - mid : mid > column.end ? mid - column.end : 0;
    if (dist < bestDist) {
      best = index;
      bestDist = dist;
    }
  });
  return best;
}

function groupLines(items: PlacedItem[], columns: { start: number; end: number }[] | -2): PageLine[] {
  const lines: { y: number; column: number; parts: PlacedItem[] }[] = [];
  for (const item of items) {
    const column = columns === -2 ? -2 : columnFor(item, columns);
    let line = lines.find(
      (candidate) => candidate.column === column && Math.abs(candidate.y - item.y) < Math.max(item.h, 8) * 0.55,
    );
    if (!line) {
      line = { y: item.y, column, parts: [] };
      lines.push(line);
    }
    line.parts.push(item);
  }
  return lines.map((line) => {
    line.parts.sort((a, b) => a.x - b.x);
    let text = "";
    let prevEnd: number | null = null;
    for (const part of line.parts) {
      if (prevEnd !== null && part.x - prevEnd > 1.5 && !text.endsWith(" ") && !part.str.startsWith(" ")) text += " ";
      text += part.str;
      prevEnd = part.x + part.w;
    }
    const x = Math.min(...line.parts.map((part) => part.x));
    const end = Math.max(...line.parts.map((part) => part.x + part.w));
    return {
      y: line.y,
      x,
      end,
      text: text.replace(/\s+/g, " ").trim(),
      fullWidth: line.column === -2,
      column: line.column,
      items: line.parts,
    };
  }).filter((line) => line.text);
}

function joinLines(lines: PageLine[]): string {
  const gaps: number[] = [];
  for (let i = 1; i < lines.length; i += 1) {
    if (lines[i].column === lines[i - 1].column) gaps.push(Math.abs(lines[i - 1].y - lines[i].y));
  }
  const sorted = [...gaps].filter((gap) => gap > 0).sort((a, b) => a - b);
  const pitch = sorted[Math.floor(sorted.length / 2)] || 12;
  const out: string[] = [];
  lines.forEach((line, index) => {
    if (index > 0 && (line.column !== lines[index - 1].column || Math.abs(lines[index - 1].y - line.y) > pitch * 1.6)) {
      out.push("");
    }
    out.push(line.text);
  });
  return out.join("\n");
}
