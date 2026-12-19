// Text cleanup and chunking for the web reader.

const ABBREV = /(?:\b(?:Mr|Mrs|Ms|Dr|Prof|Sr|Jr|St|Mt|vs|etc|e\.g|i\.e|No|Fig|Ch|pp|Vol|Capt|Gen|Sgt|Lt)\.)$/i;

/** Join PDF/visual line wraps into paragraphs, de-hyphenate, drop page numbers. */
export function reflowDocument(raw: string): string[] {
  const text = raw
    .replace(/\r\n?/g, "\n")
    .replace(/\u00ad/g, "")
    .replace(/(^|\s)_([^_\n]+)_(?=\s|[.,;:!?"”’)]|$)/g, "$1$2"); // markdown italics
  const blocks = text.split(/\n\s*\n+/);
  const paragraphs: string[] = [];
  for (const block of blocks) {
    const lines = block
      .split("\n")
      .map((l) => l.replace(/[ \t]+/g, " ").trim())
      .filter((l) => l && !/^\d{1,4}$/.test(l) && !/^page \d+( of \d+)?$/i.test(l));
    if (!lines.length) continue;
    let para = "";
    for (const line of lines) {
      if (!para) para = line;
      else if (/[\p{L}]-$/u.test(para)) para = para.slice(0, -1) + line;
      else para += " " + line;
    }
    para = para.replace(/\s+/g, " ").trim();
    if (para) paragraphs.push(para);
  }
  return paragraphs;
}

export function splitSentences(paragraph: string): string[] {
  const out: string[] = [];
  const re = /[.!?]+["'”’\)\]]*(?=\s|$)/g;
  let start = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(paragraph)) !== null) {
    const end = m.index + m[0].length;
    const piece = paragraph.slice(start, end);
    if (ABBREV.test(piece.trim()) || /\b[A-Z]\.$/.test(piece.trim())) continue;
    if (/^\s*[a-z]/.test(paragraph.slice(end))) continue; // "e.g. this" style
    out.push(piece.trim());
    start = end;
  }
  const tail = paragraph.slice(start).trim();
  if (tail) out.push(tail);
  return out.filter(Boolean);
}

export type Chunk = { text: string; sentences: string[]; paragraphEnd: boolean };

export function chunksFromPlainText(raw: string) {
  return prepareDocument(raw).map((chunk) => ({ ...chunk, page: 0, boxes: [] }));
}

/**
 * Group sentences into synth chunks of up to `max` characters. Chunks are long
 * enough that the next chunk is synthesized before the current one finishes. Playback joins chunks
 * on one timeline, so chunk edges are not pauses.
 */
export function buildChunks(paragraphs: string[], max = 320): Chunk[] {
  const chunks: Chunk[] = [];
  for (let p = 0; p < paragraphs.length; p += 1) {
    const sentences = splitSentences(paragraphs[p]);
    let buf: string[] = [];
    let len = 0;
    const flush = (paragraphEnd: boolean) => {
      if (!buf.length) return;
      chunks.push({ text: buf.join(" "), sentences: buf, paragraphEnd });
      buf = [];
      len = 0;
    };
    for (const s of sentences) {
      const pieces = s.length > max ? hardSplit(s, max) : [s];
      for (const piece of pieces) {
        const limit = max;
        if (buf.length && len + 1 + piece.length > limit) flush(false);
        buf.push(piece);
        len += (len ? 1 : 0) + piece.length;
      }
    }
    flush(true);
  }
  return chunks;
}

function hardSplit(sentence: string, max: number): string[] {
  const out: string[] = [];
  let rest = sentence;
  while (rest.length > max) {
    let cut = rest.lastIndexOf(", ", max);
    if (cut < max * 0.4) cut = rest.lastIndexOf("; ", max);
    if (cut < max * 0.4) cut = rest.lastIndexOf(" ", max);
    if (cut < max * 0.4) cut = max;
    out.push(rest.slice(0, cut + 1).trim());
    rest = rest.slice(cut + 1).trim();
  }
  if (rest) out.push(rest);
  return out;
}

export function prepareDocument(raw: string): Chunk[] {
  const chunks: Chunk[] = [];
  for (const paragraph of reflowDocument(raw)) {
    const sentences = splitSentences(paragraph);
    sentences.forEach((sentence, index) => {
      chunks.push({
        text: sentence,
        sentences: [sentence],
        paragraphEnd: index === sentences.length - 1,
      });
    });
  }
  return chunks;
}
