import { useState, useCallback, useMemo, useEffect, useRef } from 'react';
import { Document, Page, pdfjs } from 'react-pdf';
import pdfWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import 'react-pdf/dist/Page/AnnotationLayer.css';
import 'react-pdf/dist/Page/TextLayer.css';
import {
  ZoomIn, ZoomOut, RotateCcw,
  Maximize2, Minimize2, Loader2, AlertCircle, LayoutList
} from 'lucide-react';
import { pdfApi } from '../../services/api';

pdfjs.GlobalWorkerOptions.workerSrc = pdfWorker;

interface PDFViewerProps {
  pdfId: string;
}

const THUMB_WIDTH = 80;
const PAGE_GAP = 16; // px gap between pages in scroll mode

function decodeBase64Pdf(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function loadPdfBytes(pdfId: string): Promise<Uint8Array> {
  // Try binary POST first (fastest when download managers are not intercepting)
  try {
    const response = await pdfApi.downloadFile(pdfId);
    const buffer = response.data as ArrayBuffer;
    if (buffer?.byteLength > 0) {
      return new Uint8Array(buffer).slice();
    }
    if (response.status === 204) {
      throw new Error('Binary response intercepted (204)');
    }
  } catch {
    // Fall through to JSON/base64 transport
  }

  // JSON/base64 fallback — not intercepted by IDM and similar tools
  const jsonRes = await pdfApi.downloadFileData(pdfId);
  const payload = jsonRes.data?.data;
  if (!payload?.data || !payload.size) {
    throw new Error('Invalid PDF data response from server');
  }

  const bytes = decodeBase64Pdf(payload.data);
  if (bytes.length !== payload.size) {
    throw new Error('PDF data size mismatch after transfer');
  }
  return bytes;
}

// ── Thumbnail Page ────────────────────────────────────────────────────────────

function ThumbnailPage({
  page,
  isActive,
  onSelect,
}: {
  page: number;
  isActive: boolean;
  onSelect: (page: number) => void;
}) {
  const ref = useRef<HTMLButtonElement>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: '200px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <button
      ref={ref}
      onClick={() => onSelect(page)}
      className={`relative w-full rounded-lg overflow-hidden border-2 transition-all duration-150 min-h-[96px]
        ${isActive ? 'border-brand-500 scale-[0.97]' : 'border-surface-700 hover:border-surface-500'}`}
      title={`Page ${page}`}
    >
      {visible ? (
        <Page
          pageNumber={page}
          width={THUMB_WIDTH}
          renderAnnotationLayer={false}
          renderTextLayer={false}
          loading={
            <div className="w-full h-24 bg-surface-800 animate-pulse flex items-center justify-center">
              <span className="text-xs text-surface-500">{page}</span>
            </div>
          }
        />
      ) : (
        <div className="w-full h-24 bg-surface-800 flex items-center justify-center">
          <span className="text-xs text-surface-500">{page}</span>
        </div>
      )}
      <div
        className={`absolute bottom-0 left-0 right-0 text-center text-xs py-0.5
          ${isActive ? 'bg-brand-600 text-white' : 'bg-surface-900/80 text-surface-400'}`}
      >
        {page}
      </div>
    </button>
  );
}

// ── Main Viewer ───────────────────────────────────────────────────────────────

export function PDFViewer({ pdfId }: PDFViewerProps) {
  const [pdfData, setPdfData] = useState<Uint8Array | null>(null);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [isFetching, setIsFetching] = useState(true);

  const [numPages, setNumPages] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [scale, setScale] = useState(1.2);
  const [fullscreen, setFullscreen] = useState(false);
  const [showSidebar, setShowSidebar] = useState(true);
  const [loadError, setLoadError] = useState(false);

  const viewerRef = useRef<HTMLDivElement>(null);
  const mainAreaRef = useRef<HTMLDivElement>(null);
  const pageRefs = useRef<Map<number, HTMLDivElement>>(new Map());
  const [containerWidth, setContainerWidth] = useState(0);

  // ── PDF bytes fetch ────────────────────────────────────────────────────────

  useEffect(() => {
    let cancelled = false;
    async function loadPdf() {
      setIsFetching(true);
      setFetchError(null);
      setPdfData(null);
      setLoadError(false);
      setNumPages(0);
      setCurrentPage(1);
      pageRefs.current.clear();

      try {
        const bytes = await loadPdfBytes(pdfId);
        if (!cancelled) setPdfData(bytes);
      } catch (err: unknown) {
        if (!cancelled) {
          const message = err instanceof Error ? err.message : 'Failed to download PDF';
          setFetchError(message);
        }
      } finally {
        if (!cancelled) setIsFetching(false);
      }
    }
    loadPdf();
    return () => { cancelled = true; };
  }, [pdfId]);

  // ── Container width tracking ───────────────────────────────────────────────

  useEffect(() => {
    const el = mainAreaRef.current;
    if (!el) return;
    const update = () => {
      const w = el.clientWidth - 32; // 16px padding each side
      if (w > 0) setContainerWidth(w);
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [showSidebar, fullscreen, numPages, isFetching]);

  // ── Scroll → current page sync ─────────────────────────────────────────────

  useEffect(() => {
    const scrollEl = mainAreaRef.current;
    if (!scrollEl || numPages === 0) return;

    const onScroll = () => {
      const scrollTop = scrollEl.scrollTop;
      const clientHeight = scrollEl.clientHeight;
      const mid = scrollTop + clientHeight / 2;

      let bestPage = 1;
      let bestDist = Infinity;

      pageRefs.current.forEach((el, pg) => {
        if (!el) return;
        const center = el.offsetTop + el.clientHeight / 2;
        const dist = Math.abs(center - mid);
        if (dist < bestDist) { bestDist = dist; bestPage = pg; }
      });

      setCurrentPage(bestPage);
    };

    scrollEl.addEventListener('scroll', onScroll, { passive: true });
    return () => scrollEl.removeEventListener('scroll', onScroll);
  }, [numPages]);

  // ── Memo ───────────────────────────────────────────────────────────────────

  const documentFile = useMemo(
    () => (pdfData ? { data: pdfData } : null),
    [pdfData]
  );

  const pageWidth = useMemo(() => {
    const base = containerWidth > 0 ? containerWidth : 720;
    return Math.floor(base * scale);
  }, [containerWidth, scale]);

  // ── Callbacks ──────────────────────────────────────────────────────────────

  const onDocumentLoadSuccess = useCallback(({ numPages: pages }: { numPages: number }) => {
    setNumPages(pages);
    setLoadError(false);
    setCurrentPage(1);
  }, []);

  const onDocumentLoadError = useCallback(() => setLoadError(true), []);

  /** Scroll to a specific page */
  const goToPage = useCallback((page: number) => {
    const clamped = Math.max(1, Math.min(page, numPages));
    setCurrentPage(clamped);
    const el = pageRefs.current.get(clamped);
    if (el && mainAreaRef.current) {
      mainAreaRef.current.scrollTo({ top: el.offsetTop - 8, behavior: 'smooth' });
    }
  }, [numPages]);

  const zoomIn = useCallback(() => setScale((s) => Math.min(s + 0.25, 3)), []);
  const zoomOut = useCallback(() => setScale((s) => Math.max(s - 0.25, 0.5)), []);
  const resetZoom = useCallback(() => setScale(1.2), []);
  const toggleFullscreen = useCallback(() => setFullscreen((f) => !f), []);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { e.preventDefault(); goToPage(currentPage + 1); }
      if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { e.preventDefault(); goToPage(currentPage - 1); }
      if (e.key === '+' || e.key === '=') { e.preventDefault(); zoomIn(); }
      if (e.key === '-') { e.preventDefault(); zoomOut(); }
      if (e.key === 'f') { e.preventDefault(); toggleFullscreen(); }
    },
    [currentPage, goToPage, zoomIn, zoomOut, toggleFullscreen]
  );

  // ── Render ─────────────────────────────────────────────────────────────────

  if (fetchError || loadError) {
    return (
      <div className="flex flex-col items-center justify-center h-full gap-3 text-center p-8">
        <AlertCircle className="w-12 h-12 text-red-400" />
        <p className="text-white font-medium">Failed to load PDF</p>
        <p className="text-surface-400 text-sm">
          {fetchError || 'The file may be corrupted or inaccessible'}
        </p>
      </div>
    );
  }

  const pageNumbers = numPages > 0
    ? Array.from({ length: numPages }, (_, i) => i + 1)
    : [];

  return (
    <div
      ref={viewerRef}
      tabIndex={0}
      onKeyDown={handleKeyDown}
      className={`flex flex-col h-full bg-surface-900 outline-none ${fullscreen ? 'fixed inset-0 z-50' : ''}`}
    >
      {/* ── Toolbar ── */}
      <div className="flex items-center gap-2 px-3 py-2 border-b border-surface-800 bg-surface-950/80 backdrop-blur-sm shrink-0">
        <button
          onClick={() => setShowSidebar((s) => !s)}
          className="btn-ghost py-1.5 px-2"
          title="Toggle sidebar"
        >
          <LayoutList className="w-4 h-4" />
        </button>

        <div className="h-4 w-px bg-surface-700" />

        {/* Page indicator — shows current / total */}
        <div className="flex items-center gap-1">
          <input
            type="number"
            value={currentPage}
            onChange={(e) => goToPage(parseInt(e.target.value, 10) || 1)}
            className="w-12 text-center py-1 px-1 rounded-lg bg-surface-800 border border-surface-700 text-sm text-white focus:outline-none focus:border-brand-500"
            min={1}
            max={numPages || 1}
          />
          <span className="text-surface-400 text-xs">/ {numPages || '—'}</span>
        </div>

        <div className="h-4 w-px bg-surface-700" />

        <button onClick={zoomOut} className="btn-ghost py-1.5 px-2" title="Zoom out">
          <ZoomOut className="w-4 h-4" />
        </button>
        <span className="text-xs text-surface-300 w-12 text-center font-mono">
          {Math.round(scale * 100)}%
        </span>
        <button onClick={zoomIn} className="btn-ghost py-1.5 px-2" title="Zoom in">
          <ZoomIn className="w-4 h-4" />
        </button>
        <button onClick={resetZoom} className="btn-ghost py-1.5 px-2" title="Reset zoom">
          <RotateCcw className="w-3.5 h-3.5" />
        </button>

        <div className="flex-1" />

        <button
          onClick={toggleFullscreen}
          className="btn-ghost py-1.5 px-2"
          title={fullscreen ? 'Exit fullscreen' : 'Fullscreen'}
        >
          {fullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
        </button>
      </div>

      {/* ── Content ── */}
      {isFetching || !documentFile ? (
        <div className="flex flex-1 flex-col items-center justify-center bg-surface-900 w-full h-full">
          <Loader2 className="w-8 h-8 text-brand-400 animate-spin" />
          <p className="text-surface-400 text-sm mt-3">Loading PDF...</p>
        </div>
      ) : (
        // Single <Document> wrapping sidebar thumbnails + main view
        // This prevents ArrayBuffer detachment when two <Document>s share the same data
        <Document
          file={documentFile}
          onLoadSuccess={onDocumentLoadSuccess}
          onLoadError={onDocumentLoadError}
          className="flex flex-1 overflow-hidden"
          loading={
            <div className="flex flex-1 flex-col items-center justify-center gap-3 w-full h-full bg-surface-900">
              <Loader2 className="w-8 h-8 text-brand-400 animate-spin" />
              <p className="text-surface-400 text-sm">Parsing PDF...</p>
            </div>
          }
          error={
            <div className="flex flex-1 flex-col items-center justify-center gap-3 w-full h-full bg-surface-900">
              <AlertCircle className="w-8 h-8 text-red-400" />
              <p className="text-surface-300 text-sm">Failed to parse PDF</p>
            </div>
          }
        >
          {/* Thumbnail sidebar */}
          {showSidebar && numPages > 0 && (
            <div className="w-24 border-r border-surface-800 overflow-y-auto bg-surface-950 flex flex-col gap-2 p-2 shrink-0 h-full relative z-10">
              {pageNumbers.map((page) => (
                <ThumbnailPage
                  key={page}
                  page={page}
                  isActive={currentPage === page}
                  onSelect={goToPage}
                />
              ))}
            </div>
          )}

          {/* Main scrollable page area — continuous scroll */}
          <div
            ref={mainAreaRef}
            className="flex-1 overflow-auto p-4 flex flex-col items-center bg-surface-900 h-full relative z-0"
            style={{ gap: PAGE_GAP }}
          >
            {numPages === 0 ? (
              <div className="flex items-center justify-center h-full">
                <Loader2 className="w-8 h-8 text-brand-400 animate-spin" />
              </div>
            ) : (
              pageNumbers.map((pageNum) => (
                <div
                  key={pageNum}
                  ref={(el) => {
                    if (el) pageRefs.current.set(pageNum, el);
                    else pageRefs.current.delete(pageNum);
                  }}
                  className="relative"
                  style={{ marginBottom: PAGE_GAP }}
                >
                  {/*
                   * The text layer offset bug is caused by react-pdf applying a CSS transform
                   * to the text layer that's inconsistent with the canvas scale.
                   *
                   * Fix: let react-pdf compute its own devicePixelRatio scaling via `devicePixelRatio`.
                   * We do NOT override the canvas size manually. We only set `width` and let
                   * react-pdf handle everything else. This keeps canvas + text layer in sync.
                   *
                   * We key on pageWidth so that when zoom changes, the Page fully remounts
                   * and redraws — avoiding stale text layer transforms.
                   */}
                  <Page
                    key={`p${pageNum}-w${pageWidth}`}
                    pageNumber={pageNum}
                    width={pageWidth}
                    renderAnnotationLayer={true}
                    renderTextLayer={true}
                    className="shadow-2xl"
                    loading={
                      <div
                        className="bg-surface-800 rounded-lg animate-pulse flex items-center justify-center"
                        style={{ width: pageWidth, height: Math.round(pageWidth * 1.414) }}
                      >
                        <Loader2 className="w-8 h-8 text-brand-400 animate-spin" />
                      </div>
                    }
                  />
                  {/* Page number badge */}
                  <div className="absolute -bottom-5 left-0 right-0 flex justify-center">
                    <span className="text-xs text-surface-500 bg-surface-900/80 px-2 py-0.5 rounded">
                      {pageNum}
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>
        </Document>
      )}
    </div>
  );
}
