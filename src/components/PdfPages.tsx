"use client";

import { useEffect, useRef } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import type { ReaderChunk } from "@/lib/reader/boxes";
import type { PdfPageModel } from "@/lib/reader/pdf";
import { renderPdfPage } from "@/lib/reader/pdf";

type Props = {
  doc: PDFDocumentProxy;
  pages: PdfPageModel[];
  chunks: ReaderChunk[];
  current: number;
  pageCount: number;
  redrawToken: number;
  onSelectChunk: (index: number) => void;
};

export function PdfPages({ doc, pages, chunks, current, pageCount, redrawToken, onSelectChunk }: Props) {
  return (
    <div className="rtm-pages" id="rtm-pages">
      {pages.map((page) => (
        <PdfPage
          key={page.pageNumber}
          doc={doc}
          page={page}
          chunks={chunks}
          current={current}
          pageCount={pageCount}
          redrawToken={redrawToken}
          onSelectChunk={onSelectChunk}
        />
      ))}
    </div>
  );
}

function PdfPage({
  doc,
  page,
  chunks,
  current,
  pageCount,
  redrawToken,
  onSelectChunk,
}: {
  doc: PDFDocumentProxy;
  page: PdfPageModel;
  chunks: ReaderChunk[];
  current: number;
  pageCount: number;
  redrawToken: number;
  onSelectChunk: (index: number) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sheetRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const sheet = sheetRef.current;
    if (!canvas || !sheet) return;
    let cancelled = false;
    let drawing = Promise.resolve();
    const draw = () => {
      drawing = drawing.then(async () => {
        if (cancelled) return;
        const pdfPage = await doc.getPage(page.pageNumber);
        if (cancelled) return;
        const width = Math.max(280, sheet.clientWidth);
        await renderPdfPage(pdfPage, canvas, width);
      }).catch((error) => {
        if (!cancelled) console.error(error);
      });
    };
    draw();
    const observer = new ResizeObserver(() => {
      draw();
    });
    observer.observe(sheet);
    return () => {
      cancelled = true;
      observer.disconnect();
    };
  }, [doc, page.pageNumber, redrawToken]);

  const pageChunks = chunks
    .map((chunk, index) => ({ chunk, index }))
    .filter((entry) => entry.chunk.page === page.pageNumber);
  const active = current >= 0 ? chunks[current] : undefined;
  const fallbackBoxes = active?.page === page.pageNumber && !active.boxes.length ? page.boxes : [];

  useEffect(() => {
    if (current < 0) return;
    const active = chunks[current];
    if (!active || active.page !== page.pageNumber) return;
    sheetRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [chunks, current, page.pageNumber]);

  return (
    <figure className="rtm-sheet" ref={sheetRef} data-page={page.pageNumber}>
      <canvas ref={canvasRef} className="rtm-canvas" aria-label={`Page ${page.pageNumber}`} />
      <div className="rtm-overlay">
        {pageChunks.map(({ chunk, index }) =>
          (chunk.boxes.length ? chunk.boxes : index === current ? fallbackBoxes : []).map((box, boxIndex) => (
            <button
              key={`${index}-${boxIndex}`}
              type="button"
              className={`rtm-hit ${index === current ? "is-active" : ""}`}
              data-chunk={index}
              style={{
                left: `${box.x * 100}%`,
                top: `${box.y * 100}%`,
                width: `${Math.max(box.w, 0.04) * 100}%`,
                height: `${Math.max(box.h, 0.018) * 100}%`,
              }}
              onClick={() => onSelectChunk(index)}
              aria-label={chunk.text}
            />
          )),
        )}
        {pageChunks.every(({ chunk }) => !chunk.boxes.length) &&
          page.boxes.map((box, boxIndex) => (
            <button
              key={`page-${boxIndex}`}
              type="button"
              className={`rtm-hit ${active?.page === page.pageNumber ? "is-active" : ""}`}
              data-chunk={pageChunks[0]?.index ?? 0}
              style={{
                left: `${box.x * 100}%`,
                top: `${box.y * 100}%`,
                width: `${Math.max(box.w, 0.04) * 100}%`,
                height: `${Math.max(box.h, 0.018) * 100}%`,
              }}
              onClick={() => onSelectChunk(pageChunks[0]?.index ?? 0)}
              aria-label={pageChunks[0]?.chunk.text || page.text}
            />
          ))}
      </div>
      <figcaption className="rtm-page-label">
        {page.pageNumber} / {pageCount}
      </figcaption>
    </figure>
  );
}