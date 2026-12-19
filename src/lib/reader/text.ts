// Plain text and Markdown become the same DocumentModel as PDF and images.

import { documentFromWords, type DocumentModel, type WordToken } from "./document";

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

export function documentFromPlainText(
  raw: string,
  name = "Pasted text",
  kind: "text" | "docx" = "text",
): DocumentModel {
  const words: WordToken[] = [];
  reflowDocument(raw).forEach((paragraph, paragraphId) => {
    const parts = paragraph.split(/\s+/).filter(Boolean);
    for (const text of parts) {
      words.push({
        id: words.length,
        text,
        page: 1,
        box: null,
        paragraphId,
      });
    }
  });
  return documentFromWords(name, kind, [{ pageNumber: 1, kind: "flow" }], words);
}
