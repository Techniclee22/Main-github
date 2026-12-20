"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { sentenceBoxes, sentenceText, type DocumentModel, type PageSurface } from "@/lib/reader/document";
import { renderPdfPage } from "@/lib/reader/pdf";

type Props = {
  document: DocumentModel;
  pdfDoc: PDFDocumentProxy | null;
  current: number;
  follow: boolean;
  onSelectSentence: (sentenceId: number) => void;
};

const MOBILE_CANVAS_CAP = 3;

export function PdfPages({ document, pdfDoc, current, follow, onSelectSentence }: Props) {
  const currentPage = current >= 0 ? document.sentences[current]?.page ?? 1 : 1;
  const [visible, setVisible] = useState<Record<number, boolean>>({});
  const [mobile, setMobile] = useState(false);

  useEffect(() => {
    const update = () => setMobile(window.innerWidth < 800);
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);

  const onVisible = useCallback((pageNumber: number, isVisible: boolean) => {
    setVisible((prev) => (prev[pageNumber] === isVisible ? prev : { ...prev, [pageNumber]: isVisible }));
  }, []);

  const renderPages = useMemo(() => {
    const chosen = new Set<number>();
    const near = mobile ? 1 : 2;
    const ranked = [...document.pages].sort((a, b) => {
      const aVisible = visible[a.pageNumber] ? 0 : 1;
      const bVisible = visible[b.pageNumber] ? 0 : 1;
      if (mobile && aVisible !== bVisible) return aVisible - bVisible;
      return Math.abs(a.pageNumber - currentPage) - Math.abs(b.pageNumber - currentPage);
    });
    for (const page of ranked) {
      const isVisible = !!visible[page.pageNumber];
      const isNear = Math.abs(page.pageNumber - currentPage) <= near;
      const early = !mobile && page.pageNumber <= 2;
      if (!isVisible && !isNear && !early) continue;
      if (mobile && chosen.size >= MOBILE_CANVAS_CAP) break;
      chosen.add(page.pageNumber);
    }
    if (!chosen.size && document.pages[0]) chosen.add(document.pages[0].pageNumber);
    return chosen;
  }, [currentPage, document.pages, mobile, visible]);

  return (
    <div className="rtm-pages" id="rtm-pages">
      {document.pages.map((page) => (
        <VisualPage
          key={page.pageNumber}
          document={document}
          pdfDoc={pdfDoc}
          page={page}
          current={current}
          follow={follow}
          pageCount={document.pages.length}
          shouldRender={page.kind === "image" || renderPages.has(page.pageNumber)}
          mobile={mobile}
          onVisible={onVisible}
          onSelectSentence={onSelectSentence}
        />
      ))}
    </div>
  );
}

function VisualPage({
  document,
  pdfDoc,
  page,
  current,
  follow,
  pageCount,
  shouldRender,
  mobile,
  onVisible,
  onSelectSentence,
}: {
  document: DocumentModel;
  pdfDoc: PDFDocumentProxy | null;
  page: PageSurface;
  current: number;
  follow: boolean;
  pageCount: number;
  shouldRender: boolean;
  mobile: boolean;
  onVisible: (pageNumber: number, visible: boolean) => void;
  onSelectSentence: (sentenceId: number) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sheetRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const sheet = sheetRef.current;
    if (!sheet) return;
    const observer = new IntersectionObserver(
      (entries) => {
        onVisible(page.pageNumber, entries.some((entry) => entry.isIntersecting));
      },
      { root: null, rootMargin: mobile ? "35% 0px" : "80% 0px", threshold: 0.01 },
    );
    observer.observe(sheet);
    return () => observer.disconnect();
  }, [mobile, onVisible, page.pageNumber]);

  useEffect(() => {
    if (page.kind !== "pdf" || !pdfDoc) return;
    const canvas = canvasRef.current;
    const sheet = sheetRef.current;
    if (!shouldRender) {
      if (canvas) {
        canvas.width = 0;
        canvas.height = 0;
        canvas.dataset.rendered = "0";
      }
      return;
    }
    if (!canvas || !sheet) return;
    let cancelled = false;
    let drawing = Promise.resolve();
    let lastWidth = 0;
    const draw = () => {
      drawing = drawing
        .then(async () => {
          if (cancelled || !canvasRef.current) return;
          const width = Math.max(280, Math.min(sheet.clientWidth, sheet.parentElement?.clientWidth || sheet.clientWidth));
          if (width === lastWidth && canvasRef.current.dataset.rendered === "1") return;
          lastWidth = width;
          const pdfPage = await pdfDoc.getPage(page.pageNumber);
          if (cancelled || !canvasRef.current) return;
          await renderPdfPage(pdfPage, canvasRef.current, width);
          if (!cancelled && canvasRef.current) canvasRef.current.dataset.rendered = "1";
        })
        .catch((error) => {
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
  }, [page.kind, page.pageNumber, pdfDoc, shouldRender]);

  useEffect(() => {
    if (!follow || current < 0) return;
    const active = document.sentences[current];
    if (!active || active.page !== page.pageNumber) return;
    sheetRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [current, document.sentences, follow, page.pageNumber]);

  const pageSentences = document.sentences.filter((sentence) => sentence.page === page.pageNumber);
  const aspect = page.width && page.height ? `${page.width} / ${page.height}` : undefined;

  return (
    <figure className="rtm-sheet" ref={sheetRef} data-page={page.pageNumber}>
      <div className="rtm-stage" style={aspect ? { aspectRatio: aspect } : undefined}>
        {page.kind === "image" && page.imageUrl ? (
          // OCR overlays sit on the original screenshot.
          // eslint-disable-next-line @next/next/no-img-element
          <img className="rtm-canvas" src={page.imageUrl} alt={document.name} data-rendered="1" />
        ) : shouldRender ? (
          <canvas ref={canvasRef} className="rtm-canvas" data-rendered="0" aria-label={`Page ${page.pageNumber}`} />
        ) : (
          <div className="rtm-canvas-placeholder" aria-hidden="true" />
        )}
        <div className="rtm-overlay">
          {pageSentences.map((sentence) =>
            sentenceBoxes(document, sentence.id).map((box, boxIndex) => (
              <button
                key={`${sentence.id}-${boxIndex}`}
                type="button"
                className={`rtm-hit ${sentence.id === current ? "is-active" : ""}`}
                data-chunk={sentence.id}
                data-sentence-id={sentence.id}
                style={{
                  left: `${box.x * 100}%`,
                  top: `${box.y * 100}%`,
                  width: `${Math.max(box.w, 0.02) * 100}%`,
                  height: `${Math.max(box.h, 0.012) * 100}%`,
                }}
                onClick={() => onSelectSentence(sentence.id)}
                aria-label={sentenceText(document, sentence.id)}
              />
            )),
          )}
        </div>
      </div>
      <figcaption className="rtm-page-label">
        {page.pageNumber} / {pageCount}
      </figcaption>
    </figure>
  );
}
