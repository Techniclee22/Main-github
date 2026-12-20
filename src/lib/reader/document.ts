// Universal reader document. Sentences are index slices over words, so spoken
// text and highlight boxes always come from the same tokens.

export type NormBox = {
  x: number;
  y: number;
  w: number;
  h: number;
};

export type WordToken = {
  id: number;
  text: string;
  page: number;
  box: NormBox | null;
  paragraphId: number;
};

export type SentenceSpan = {
  id: number;
  page: number;
  wordStart: number;
  wordEnd: number;
  paragraphEnd: boolean;
};

export type PageSurface = {
  pageNumber: number;
  kind: "pdf" | "image" | "flow";
  width?: number;
  height?: number;
  imageUrl?: string;
};

export type DocumentModel = {
  name: string;
  kind: "pdf" | "image" | "docx" | "text";
  pages: PageSurface[];
  words: WordToken[];
  sentences: SentenceSpan[];
};

const ABBREV =
  /(?:\b(?:Mr|Mrs|Ms|Dr|Prof|Sr|Jr|St|Mt|vs|etc|e\.g|i\.e|No|Fig|Ch|pp|Vol|Capt|Gen|Sgt|Lt)\.)$/i;

export function isPageNumberText(text: string) {
  const value = text.trim();
  return /^\d{1,4}$/.test(value) || /^page \d+( of \d+)?$/i.test(value);
}

/** Expand typographic ligatures and drop soft hyphens before speech. */
export function normalizeSpeechText(text: string) {
  return text
    .replace(/\u00ad/g, "")
    .replace(/[\u2010\u2011]/g, "-")
    .replace(/\uFB00/g, "ff")
    .replace(/\uFB01/g, "fi")
    .replace(/\uFB02/g, "fl")
    .replace(/\uFB03/g, "ffi")
    .replace(/\uFB04/g, "ffl");
}

export function sentenceSpan(doc: DocumentModel, sentenceId: number) {
  return doc.sentences[sentenceId];
}

/** Spoken string derived only from the sentence's word slice. */
export function sentenceText(doc: DocumentModel, sentenceId: number): string {
  const span = doc.sentences[sentenceId];
  if (!span) return "";
  const words = doc.words.slice(span.wordStart, span.wordEnd);
  let out = "";
  for (const word of words) {
    const text = normalizeSpeechText(word.text).trim();
    if (!text) continue;
    if (!out) {
      out = text;
      continue;
    }
    if (/[\p{L}][-\u2010\u2011]$/u.test(out) && /^[\p{Ll}]/u.test(text)) {
      out = `${out.replace(/[-\u2010\u2011]$/u, "")}${text}`;
    }
    else out = `${out} ${text}`;
  }
  return normalizeSpeechText(out).replace(/\s+/g, " ").trim();
}

/** Highlight rectangles derived only from the sentence's word boxes. */
export function sentenceBoxes(doc: DocumentModel, sentenceId: number): NormBox[] {
  const span = doc.sentences[sentenceId];
  if (!span) return [];
  const boxes = doc.words
    .slice(span.wordStart, span.wordEnd)
    .map((word) => word.box)
    .filter((box): box is NormBox => !!box);
  return mergeLineBoxes(boxes);
}

export function mergeLineBoxes(boxes: NormBox[]): NormBox[] {
  if (boxes.length < 2) return boxes.map((box) => ({ ...box }));
  const sorted = [...boxes].sort((a, b) => a.y - b.y || a.x - b.x);
  const lines: NormBox[] = [];
  for (const box of sorted) {
    const line = lines.find((candidate) => {
      const sameLine =
        Math.abs(candidate.y + candidate.h / 2 - (box.y + box.h / 2)) <= Math.max(candidate.h, box.h) * 0.65;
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
  }
  return lines;
}

export function sentencesFromWords(words: WordToken[]): SentenceSpan[] {
  const sentences: SentenceSpan[] = [];
  if (!words.length) return sentences;
  let start = 0;
  for (let i = 0; i < words.length; i += 1) {
    const next = words[i + 1];
    const endOfParagraph =
      !next || next.paragraphId !== words[i].paragraphId || next.page !== words[i].page;
    if (endsSentence(words[i].text, next?.text) || endOfParagraph) {
      sentences.push({
        id: sentences.length,
        page: words[start].page,
        wordStart: start,
        wordEnd: i + 1,
        paragraphEnd: endOfParagraph,
      });
      start = i + 1;
    }
  }
  return sentences;
}

export function documentFromWords(
  name: string,
  kind: DocumentModel["kind"],
  pages: PageSurface[],
  words: WordToken[],
): DocumentModel {
  const numbered = words.map((word, id) => ({ ...word, id, text: normalizeSpeechText(word.text) }));
  return {
    name,
    kind,
    pages,
    words: numbered,
    sentences: sentencesFromWords(numbered),
  };
}

export function spokenSentences(doc: DocumentModel) {
  return doc.sentences.map((span) => ({
    id: span.id,
    text: sentenceText(doc, span.id),
    page: span.page,
    paragraphEnd: span.paragraphEnd,
  }));
}

function endsSentence(word: string, next?: string) {
  const trimmed = word.trim();
  if (!/[.!?]+["'”’)\]]*$/.test(trimmed)) return false;
  if (ABBREV.test(trimmed) || /\b[A-Z]\.$/.test(trimmed)) return false;
  if (next && /^[a-z]/.test(next.trim())) return false;
  return true;
}
