"use client";

import { useEffect, useRef, useState } from "react";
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
  const currentPage = current >= 0 ? chunks[current]?.page ?? 1 : 1;
  return (
    <div className="rtm-pages" id="rtm-pages">
      {pages.map((page) => (
        <PdfPage
          key={page.pageNumber}
          doc={doc}
          page={page}
          chunks={chunks}
          current={current}
          currentPage={currentPage}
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
  currentPage,
  pageCount,
  redrawToken,
  onSelectChunk,
}: {
  doc: PDFDocumentProxy;
  page: PdfPageModel;
  chunks: ReaderChunk[];
  current: number;
  currentPage: number;
  pageCount: number;
  redrawToken: number;
  onSelectChunk: (index: number) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sheetRef = useRef<HTMLElement>(null);
  const [visible, setVisible] = useState(page.pageNumber <= 2);
  const nearCurrent = Math.abs(page.pageNumber - currentPage) <= 2;
  const shouldRender = visible || nearCurrent;

  useEffect(() => {
    const sheet = sheetRef.current;
    if (!sheet) return;
    const observer = new IntersectionObserver(
      (entries) => {
        setVisible(entries.some((entry) => entry.isIntersecting));
      },
      { root: null, rootMargin: "140% 0px", threshold: 0.01 },
    );
    observer.observe(sheet);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    const sheet = sheetRef.current;
    if (!canvas || !sheet) return;
    if (!shouldRender) {
      canvas.width = 0;
      canvas.height = 0;
      canvas.dataset.rendered = "0";
      return;
    }
    let cancelled = false;
    let drawing = Promise.resolve();
    let lastWidth = 0;
    const draw = () => {
      drawing = drawing.then(async () => {
        if (cancelled || !canvasRef.current) return;
        const width = Math.max(280, Math.min(sheet.clientWidth, sheet.parentElement?.clientWidth || sheet.clientWidth));
        if (width === lastWidth && canvasRef.current.dataset.rendered === "1") return;
        lastWidth = width;
        const pdfPage = await doc.getPage(page.pageNumber);
        if (cancelled || !canvasRef.current) return;
        await renderPdfPage(pdfPage, canvasRef.current, width);
        if (!cancelled && canvasRef.current) canvasRef.current.dataset.rendered = "1";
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
  }, [doc, page.pageNumber, redrawToken, shouldRender]);

  const pageChunks = chunks
    .map((chunk, index) => ({ chunk, index }))
    .filter((entry) => entry.chunk.page === page.pageNumber);

  useEffect(() => {
    if (current < 0) return;
    const active = chunks[current];
    if (!active || active.page !== page.pageNumber) return;
    sheetRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [chunks, current, page.pageNumber]);

  return (
    <figure
      className="rtm-sheet"
      ref={sheetRef}
      data-page={page.pageNumber}
      style={shouldRender ? undefined : { aspectRatio: `${page.width} / ${page.height}` }}
    >
      {shouldRender ? (
        <canvas ref={canvasRef} className="rtm-canvas" data-rendered="0" aria-label={`Page ${page.pageNumber}`} />
      ) : (
        <div className="rtm-canvas-placeholder" aria-hidden="true" />
      )}
      <div className="rtm-overlay">
        {pageChunks.map(({ chunk, index }) =>
          chunk.boxes.map((box, boxIndex) => (
            <button
              key={`${index}-${boxIndex}`}
              type="button"
              className={`rtm-hit ${index === current ? "is-active" : ""}`}
              data-chunk={index}
              data-sentence-id={index}
              style={{
                left: `${box.x * 100}%`,
                top: `${box.y * 100}%`,
                width: `${Math.max(box.w, 0.02) * 100}%`,
                height: `${Math.max(box.h, 0.012) * 100}%`,
              }}
              onClick={() => onSelectChunk(index)}
              aria-label={chunk.text}
            />
          )),
        )}
      </div>
      <figcaption className="rtm-page-label">
        {page.pageNumber} / {pageCount}
      </figcaption>
    </figure>
  );
}
