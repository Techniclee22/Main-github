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
      if (!piece) {
        unused.shift();
        continue;
      }
      if (!needle.includes(piece) && !piece.includes(needle) && covered && !needle.startsWith(covered)) {
        break;
      }
      boxes.push(next);
      unused.shift();
      covered = normalize(`${covered} ${piece}`);
      if (needle.startsWith(covered) || covered.includes(needle) || needle.includes(covered)) {
        if (covered.length >= needle.length * 0.7) break;
      }
    }
    return { ...chunk, boxes: boxes.length ? boxes : chunk.boxes };
  });
}

export function boxesForChunk(chunk: ReaderChunk | undefined) {
  return chunk?.boxes ?? [];
}
