export type PageBox = {
  text: string;
  x: number;
  y: number;
  w: number;
  h: number;
};

export type ReaderChunk = {
  text: string;
  sentences: string[];
  paragraphEnd: boolean;
  page: number;
  boxes: PageBox[];
};

function normalize(value: string) {
  return value.replace(/\s+/g, " ").trim().toLowerCase();
}

/** Attach page boxes to chunks by walking reading-order items. */
export function attachBoxes(chunks: ReaderChunk[], items: PageBox[]): ReaderChunk[] {
  const unused = items.filter((item) => item.text.trim());
  return chunks.map((chunk) => {
    const needle = normalize(chunk.text);
    const boxes: PageBox[] = [];
    let covered = "";
    while (unused.length && covered.length < needle.length) {
      const next = unused[0];
      const piece = normalize(next.text);
      unused.shift();
      if (!piece) continue;
      // Page numbers are dropped from spoken text, so they must not consume a sentence.
      if (/^\d{1,4}$/.test(piece) || /^page \d+( of \d+)?$/.test(piece)) continue;
      boxes.push(next);
      covered = normalize(`${covered} ${piece}`);
    }
    return { ...chunk, boxes: mergeLineBoxes(boxes.length ? boxes : chunk.boxes) };
  });
}

/** Merge pdf.js item boxes that sit on the same visual line into one highlight. */
export function mergeLineBoxes(boxes: PageBox[]): PageBox[] {
  if (boxes.length < 2) return boxes;
  const sorted = [...boxes].sort((a, b) => a.y - b.y || a.x - b.x);
  const lines: PageBox[] = [];
  for (const box of sorted) {
    const line = lines.find((candidate) => {
      const sameLine = Math.abs(candidate.y + candidate.h / 2 - (box.y + box.h / 2)) <= Math.max(candidate.h, box.h) * 0.65;
      const adjacent = box.x <= candidate.x + candidate.w + 0.04 && candidate.x <= box.x + box.w + 0.04;
      return sameLine && adjacent;
    });
    if (!line) {
      lines.push({ ...box });
      continue;
    }
    const right = Math.max(line.x + line.w, box.x + box.w);
    const bottom = Math.max(line.y + line.h, box.y + box.h);
    line.x = Math.min(line.x, box.x);
    line.y = Math.min(line.y, box.y);
    line.w = right - line.x;
    line.h = bottom - line.y;
    line.text = `${line.text} ${box.text}`.replace(/\s+/g, " ").trim();
  }
  return lines;
}

export function boxesForChunk(chunk: ReaderChunk | undefined) {
  return chunk?.boxes ?? [];
}
