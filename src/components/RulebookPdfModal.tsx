"use client";

import * as React from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { Check, Download, ExternalLink, FileText, X } from "lucide-react";

import type { PDFViewerHandle } from "@/components/ui/pdf-viewer";
import ErrorBoundary from "@/components/ErrorBoundary";
import { Spinner } from "@/components/ui/spinner";
import {
  PublicPortalProvider,
  usePublicPortalContainer,
} from "@/components/ui/portal-container";
import { getEventRulebookUrl } from "@/content/events";
import {
  fetchRemoteDocumentBlobUrl,
  hasRulebookChunk,
  loadRulebookBlobUrl,
  sanitizeDownloadFilename,
  triggerBlobDownload,
} from "@/lib/rulebookLoaders";

export interface RulebookCompetition {
  id?: string;
  title?: string;
  rulebook_pdf?: string;
  rulebook_page?: number;
  rulebook_section?: string;
  filename?: string;
}

export interface RulebookPdfModalProps {
  competition: RulebookCompetition | null;
  onOpenChange: (open: boolean) => void;
}

export default function RulebookPdfModal({
  competition,
  onOpenChange,
}: RulebookPdfModalProps) {
  const viewerRef = React.useRef<PDFViewerHandle>(null);
  const jumpTimerRef = React.useRef<number | null>(null);
  const open = Boolean(competition?.rulebook_pdf);
  const defaultZoom =
    open && typeof window !== "undefined" && window.innerWidth < 640 ? 0.56 : 1;

  const rulebookPath = competition?.rulebook_pdf || "";
  const targetPage = Math.max(1, Number(competition?.rulebook_page) || 1);
  const directUrl = getEventRulebookUrl(competition);
  const fileName = sanitizeDownloadFilename(competition?.filename, rulebookPath);

  const [pdfSrc, setPdfSrc] = React.useState<string>("");
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [viewerFailed, setViewerFailed] = React.useState(false);
  const [retryCount, setRetryCount] = React.useState(0);
  const [viewerEpoch, setViewerEpoch] = React.useState(0);
  const [isDownloading, setIsDownloading] = React.useState(false);
  const [downloadFeedback, setDownloadFeedback] = React.useState<{
    status: "success" | "error";
    message: string;
  } | null>(null);
  const timersRef = React.useRef<number[]>([]);
  const mountedRef = React.useRef(true);
  const publicPortalContainer = usePublicPortalContainer();
  const [dialogPortalContainer, setDialogPortalContainer] =
    React.useState<HTMLDivElement | null>(null);

  React.useEffect(() => {
    mountedRef.current = true;
    const activeTimers = timersRef.current;
    return () => {
      mountedRef.current = false;
      activeTimers.forEach((id) => window.clearTimeout(id));
      activeTimers.length = 0;
    };
  }, []);

  const LazyPDFViewer = React.useMemo(
    () => React.lazy(() => import("@/components/ui/pdf-viewer")),
    // viewerEpoch intentionally forces a fresh React.lazy retry after chunk load errors.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [viewerEpoch]
  );

  React.useEffect(() => {
    setDownloadFeedback(null);
    setIsDownloading(false);
    setViewerFailed(false);

    if (!open || !rulebookPath) {
      setPdfSrc("");
      setLoadError(null);
      return undefined;
    }

    if (!hasRulebookChunk(rulebookPath)) {
      setLoadError(null);
      setPdfSrc(
        /^https?:\/\//i.test(rulebookPath)
          ? rulebookPath
          : `${process.env.PUBLIC_URL || ""}${rulebookPath}`
      );
      return undefined;
    }

    const controller = new AbortController();
    let cancelled = false;
    let createdBlobUrl = "";
    setPdfSrc("");
    setLoadError(null);

    loadRulebookBlobUrl(rulebookPath, { signal: controller.signal })
      .then((blobUrl) => {
        if (cancelled) {
          if (typeof URL.revokeObjectURL === "function") {
            URL.revokeObjectURL(blobUrl);
          }
          return;
        }
        createdBlobUrl = blobUrl;
        setPdfSrc(createdBlobUrl);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        console.error("RulebookPdfModal failed to load PDF:", err);
        setLoadError(
          err instanceof Error && err.message
            ? err.message
            : "Unable to load the rulebook PDF. Please try again."
        );
      });

    return () => {
      cancelled = true;
      controller.abort();
      if (createdBlobUrl && typeof URL.revokeObjectURL === "function") {
        URL.revokeObjectURL(createdBlobUrl);
      }
    };
  }, [open, rulebookPath, retryCount]);

  React.useEffect(() => {
    return () => {
      if (jumpTimerRef.current !== null) {
        window.clearTimeout(jumpTimerRef.current);
        jumpTimerRef.current = null;
      }
    };
  }, [open, competition]);

  const handleRetry = React.useCallback(() => {
    setLoadError(null);
    setViewerFailed(false);
    setPdfSrc("");
    setDownloadFeedback(null);
    setRetryCount((n) => n + 1);
    setViewerEpoch((n) => n + 1);
  }, []);

  const handleDownload = React.useCallback(async () => {
    const sourceUrl = pdfSrc || directUrl || rulebookPath;
    if (!sourceUrl || isDownloading) return;

    setIsDownloading(true);
    setDownloadFeedback(null);
    try {
      let objectUrl = "";
      let shouldRevoke = false;
      if (pdfSrc && pdfSrc.startsWith("blob:")) {
        objectUrl = pdfSrc;
      } else if (hasRulebookChunk(rulebookPath)) {
        objectUrl = await loadRulebookBlobUrl(rulebookPath);
        shouldRevoke = true;
      } else {
        objectUrl = await fetchRemoteDocumentBlobUrl(sourceUrl, fileName);
        shouldRevoke = true;
      }

      if (!mountedRef.current) {
        if (shouldRevoke && typeof URL.revokeObjectURL === "function") {
          URL.revokeObjectURL(objectUrl);
        }
        return;
      }

      triggerBlobDownload(objectUrl, fileName);
      if (shouldRevoke && typeof URL.revokeObjectURL === "function") {
        const revokeTimer = window.setTimeout(
          () => URL.revokeObjectURL(objectUrl),
          1500
        );
        timersRef.current.push(revokeTimer);
      }

      setDownloadFeedback({
        status: "success",
        message: `Downloaded ${fileName}`,
      });
      const clearTimer = window.setTimeout(() => {
        if (!mountedRef.current) return;
        setDownloadFeedback((prev) =>
          prev?.status === "success" ? null : prev
        );
      }, 3000);
      timersRef.current.push(clearTimer);
    } catch (err: unknown) {
      if (!mountedRef.current) return;
      const reason =
        err instanceof Error && err.message
          ? err.message
          : "Please try again.";
      setDownloadFeedback({
        status: "error",
        message: `Could not download ${fileName} (${reason}).`,
      });
    } finally {
      if (mountedRef.current) {
        setIsDownloading(false);
      }
    }
  }, [directUrl, fileName, isDownloading, pdfSrc, rulebookPath]);

  const handleDocumentLoadSuccess = React.useCallback(
    (numPages: number) => {
      if (targetPage <= 1 || targetPage > numPages) return;
      if (jumpTimerRef.current !== null) {
        window.clearTimeout(jumpTimerRef.current);
      }
      jumpTimerRef.current = window.setTimeout(() => {
        jumpTimerRef.current = null;
        viewerRef.current?.scrollToPage(targetPage);
      }, 150);
    },
    [targetPage]
  );

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal container={publicPortalContainer}>
        <DialogPrimitive.Overlay className="fixed inset-0 z-[1100] bg-black/80 backdrop-blur-sm" />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          className="fixed left-1/2 top-1/2 z-[1100] flex h-[94dvh] w-[calc(100vw-0.75rem)] max-w-5xl -translate-x-1/2 -translate-y-1/2 flex-col rounded-lg border border-border bg-background pb-[env(safe-area-inset-bottom,0px)] text-foreground shadow-2xl outline-none sm:h-[90vh] sm:w-[96vw] sm:rounded-xl sm:pb-0"
        >
          <PublicPortalProvider
            container={dialogPortalContainer ?? publicPortalContainer ?? null}
          >
          <div className="flex items-center justify-between gap-2 rounded-t-lg border-b border-border bg-muted/40 px-3 py-2 sm:rounded-t-xl sm:px-4 sm:py-3">
            <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-2.5">
              <FileText className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
              <div className="min-w-0">
                <DialogPrimitive.Title className="m-0 truncate text-sm font-semibold sm:text-base">
                  {competition?.title || "Event Rulebook"}
                </DialogPrimitive.Title>
                {competition?.rulebook_section ? (
                  <p className="m-0 truncate text-[11px] text-muted-foreground sm:text-xs">
                    {competition.rulebook_section}
                    {competition.rulebook_page ? ` · p.${competition.rulebook_page}` : ""}
                  </p>
                ) : null}
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
              {directUrl || pdfSrc ? (
                <button
                  type="button"
                  onClick={() => void handleDownload()}
                  disabled={isDownloading}
                  aria-label={
                    downloadFeedback?.status === "success"
                      ? `Downloaded ${fileName}`
                      : `Download ${fileName}`
                  }
                  className="inline-flex h-11 min-w-[44px] items-center justify-center gap-1.5 rounded-md border border-border bg-background px-2.5 text-xs font-medium text-foreground hover:bg-accent disabled:opacity-60 sm:h-8 sm:px-2.5 sm:py-1.5"
                >
                  {downloadFeedback?.status === "success" ? (
                    <Check className="h-4 w-4 shrink-0 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
                  ) : (
                    <Download className="h-4 w-4 shrink-0 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
                  )}
                  <span>
                    {isDownloading
                      ? "Saving..."
                      : downloadFeedback?.status === "success"
                        ? "Downloaded"
                        : "Download"}
                  </span>
                </button>
              ) : null}
              {directUrl && (loadError || viewerFailed) ? (
                <a
                  href={directUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Open rulebook in new tab"
                  className="inline-flex h-11 w-11 items-center justify-center gap-1.5 rounded-md border border-border bg-background text-xs font-medium text-foreground no-underline hover:bg-accent sm:h-8 sm:w-auto sm:px-2.5 sm:py-1.5"
                >
                  <span className="hidden sm:inline">Open in new tab</span>
                  <ExternalLink className="h-4 w-4 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
                </a>
              ) : null}
              <DialogPrimitive.Close
                aria-label="Close rulebook reader"
                className="inline-flex h-11 w-11 items-center justify-center rounded-md border border-border bg-background text-foreground hover:bg-accent sm:h-8 sm:w-8"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </DialogPrimitive.Close>
            </div>
          </div>

          {downloadFeedback ? (
            <div
              role={downloadFeedback.status === "error" ? "alert" : "status"}
              className={
                downloadFeedback.status === "error"
                  ? "border-b border-destructive/40 bg-destructive/10 px-3 py-1.5 text-xs text-destructive sm:px-4"
                  : "border-b border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs text-emerald-700 dark:text-emerald-300 sm:px-4"
              }
            >
              {downloadFeedback.message}
            </div>
          ) : null}

          <div className="min-h-0 flex-1 overflow-hidden rounded-b-lg sm:rounded-b-xl">
            {open && loadError ? (
              <div
                role="alert"
                className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center"
              >
                <p className="m-0 text-sm font-medium text-foreground">
                  Unable to load the rulebook PDF.
                </p>
                <p className="m-0 max-w-md text-xs text-muted-foreground">
                  {loadError}
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={handleRetry}
                    className="inline-flex min-h-[44px] items-center justify-center rounded-md border border-border bg-background px-4 text-xs font-medium text-foreground hover:bg-accent sm:min-h-[36px]"
                  >
                    Retry
                  </button>
                </div>
              </div>
            ) : open && pdfSrc ? (
              <ErrorBoundary
                resetKey={`${rulebookPath}#${targetPage}#${retryCount}#${viewerEpoch}`}
                onRetry={handleRetry}
                onClose={() => onOpenChange(false)}
                onError={() => setViewerFailed(true)}
                title="Unable to open rulebook viewer"
                description="Try retrying or reloading the page. You can also use Open in new tab above."
              >
                <React.Suspense
                  fallback={
                    <div className="flex h-full items-center justify-center gap-2 text-sm text-muted-foreground">
                      <Spinner className="h-5 w-5" />
                      <span>Loading rulebook PDF...</span>
                    </div>
                  }
                >
                  <LazyPDFViewer
                    key={`${pdfSrc}#${targetPage}#${retryCount}`}
                    ref={viewerRef}
                    src={pdfSrc}
                    fileName={fileName}
                    defaultZoom={defaultZoom}
                    showUpload={false}
                    onDocumentLoadSuccess={handleDocumentLoadSuccess}
                    onErrorStateChange={setViewerFailed}
                    className="h-full rounded-none border-0"
                  />
                </React.Suspense>
              </ErrorBoundary>
            ) : open ? (
              <div className="flex h-full items-center justify-center gap-2 text-sm text-muted-foreground">
                <Spinner className="h-5 w-5" />
                <span>Preparing rulebook PDF...</span>
              </div>
            ) : null}
          </div>
          <div ref={setDialogPortalContainer} data-modal-portal-root="" />
          </PublicPortalProvider>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
