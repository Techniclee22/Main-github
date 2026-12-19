// Column-aware PDF reading order. Full-width headers and footers stay in place;
// body text is read one column top-to-bottom before the next column.

export type LayoutItem = {
  str: string;
  transform: number[];
  width: number;
  height: number;
  hasEOL?: boolean;
};

type Placed = {
  str: string;
  x: number;
  y: number;
  w: number;
  h: number;
};

type Line = {
  y: number;
  x: number;
  end: number;
  text: string;
  fullWidth: boolean;
  column: number;
};

export function layoutPage(items: LayoutItem[], pageWidth = 612): string {
  const placed = placeItems(items);
  if (!placed.length) return "";
  return joinLines(orderLines(placed, pageWidth));
}

export function readingOrderIndexes(items: LayoutItem[], pageWidth = 612): number[] {
  const placed = items.map((item, index) => ({ ...placeItem(item), index }));
  const columns = detectColumns(placed, pageWidth);
  return [...placed]
    .sort((a, b) => {
      const colA = columnIndex(a, columns, pageWidth);
      const colB = columnIndex(b, columns, pageWidth);
      const fullA = isBanner(a, pageWidth, columns);
      const fullB = isBanner(b, pageWidth, columns);
      if (fullA !== fullB) return fullA ? -1 : 1;
      if (!fullA && colA !== colB) return colA - colB;
      if (Math.abs(a.y - b.y) > Math.max(a.h, b.h) * 0.5) return b.y - a.y;
      return a.x - b.x;
    })
    .map((item) => item.index);
}

function placeItem(item: LayoutItem): Placed {
  return {
    str: item.str,
    x: item.transform[4],
    y: item.transform[5],
    w: Math.abs(item.width) || 8,
    h: Math.abs(item.height) || 10,
  };
}

function placeItems(items: LayoutItem[]): Placed[] {
  return items.filter((item) => item.str.trim() || item.hasEOL).map(placeItem);
}

function orderLines(items: Placed[], pageWidth: number): Line[] {
  const columns = detectColumns(items, pageWidth);
  const lines = groupLines(items, pageWidth, columns);
  if (columns.length < 2) {
    return [...lines].sort((a, b) => b.y - a.y || a.x - b.x);
  }

  const banners = lines.filter((line) => line.fullWidth).sort((a, b) => b.y - a.y);
  const body = lines.filter((line) => !line.fullWidth);
  const ordered: Line[] = [];
  let cursor = Infinity;

  const flushBand = (top: number, bottom: number) => {
    const band = body.filter((line) => line.y < top - 1 && line.y > bottom + 1);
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

function groupLines(items: Placed[], pageWidth: number, columns: { start: number; end: number }[]): Line[] {
  const lines: { y: number; column: number; parts: Placed[] }[] = [];
  for (const item of items) {
    if (!item.str.trim()) continue;
    const column = isBanner(item, pageWidth, columns) ? -2 : columnIndex(item, columns, pageWidth);
    let line = lines.find(
      (candidate) => candidate.column === column && Math.abs(candidate.y - item.y) < item.h * 0.55,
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
      fullWidth: line.column === -2 || end - x > pageWidth * 0.62,
      column: line.column,
    };
  }).filter((line) => line.text);
}

function detectColumns(
  items: Placed[],
  pageWidth: number,
): { start: number; end: number }[] {
  const narrow = items.filter((item) => item.w < pageWidth * 0.55 && item.str.trim());
  if (narrow.length < 4) return [];
  const starts = narrow.map((item) => item.x).sort((a, b) => a - b);
  const clusters: number[][] = [];
  for (const start of starts) {
    const last = clusters[clusters.length - 1];
    if (!last || start - last[last.length - 1] > 36) clusters.push([start]);
    else last.push(start);
  }
  const columns = clusters
    .filter((cluster) => cluster.length >= 2)
    .map((cluster) => {
      const start = Math.min(...cluster);
      // Only items that actually start in this column. A centered banner in the
      // gutter must not stretch the left column across the right column.
      const members = narrow.filter((item) => Math.abs(item.x - start) <= 28);
      const end = Math.max(...members.map((item) => item.x + item.w), start + 40);
      return { start, end };
    })
    .sort((a, b) => a.start - b.start);

  return columns.length >= 2 ? columns : [];
}

function isBanner(
  item: { x: number; w: number },
  pageWidth: number,
  columns: { start: number; end: number }[],
) {
  if (item.w > pageWidth * 0.62) return true;
  if (columns.length < 2) return false;
  const center = item.x + item.w / 2;
  const nearPageCenter = Math.abs(center - pageWidth / 2) < pageWidth * 0.12;
  const inColumn = columns.some((column) => Math.abs(item.x - column.start) <= 28);
  return nearPageCenter && !inColumn;
}

function columnIndex(
  item: { x: number; w: number },
  columns: { start: number; end: number }[],
  pageWidth: number,
) {
  if (!columns.length || item.w > pageWidth * 0.62) return -1;
  let best = 0;
  let bestDist = Infinity;
  columns.forEach((column, index) => {
    const dist = item.x < column.start ? column.start - item.x : item.x > column.end ? item.x - column.end : 0;
    if (dist < bestDist) {
      best = index;
      bestDist = dist;
    }
  });
  return best;
}

function joinLines(lines: Line[]): string {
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
