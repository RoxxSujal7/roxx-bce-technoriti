"use client";

import * as React from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { ExternalLink, FileText, X } from "lucide-react";

import type { PDFViewerHandle } from "@/components/ui/pdf-viewer";
import { Spinner } from "@/components/ui/spinner";
import { getEventRulebookUrl } from "@/content/events";
import { hasRulebookChunk, loadRulebookBlobUrl } from "@/lib/rulebookLoaders";

const LazyPDFViewer = React.lazy(() => import("@/components/ui/pdf-viewer"));

export interface RulebookCompetition {
  id?: string;
  title?: string;
  rulebook_pdf?: string;
  rulebook_page?: number;
  rulebook_section?: string;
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
  const fileName = rulebookPath.split("/").pop() || "rulebook.pdf";

  const [pdfSrc, setPdfSrc] = React.useState<string>("");

  React.useEffect(() => {
    if (!open || !rulebookPath) {
      setPdfSrc("");
      return undefined;
    }

    if (!hasRulebookChunk(rulebookPath)) {
      setPdfSrc(`${process.env.PUBLIC_URL || ""}${rulebookPath}`);
      return undefined;
    }

    let cancelled = false;
    let createdBlobUrl = "";
    setPdfSrc("");

    loadRulebookBlobUrl(rulebookPath)
      .then((blobUrl) => {
        if (cancelled) {
          URL.revokeObjectURL(blobUrl);
          return;
        }
        createdBlobUrl = blobUrl;
        setPdfSrc(createdBlobUrl);
      })
      .catch(() => {
        if (!cancelled) {
          setPdfSrc(`${process.env.PUBLIC_URL || ""}${rulebookPath}`);
        }
      });

    return () => {
      cancelled = true;
      if (createdBlobUrl) {
        URL.revokeObjectURL(createdBlobUrl);
      }
    };
  }, [open, rulebookPath]);

  React.useEffect(() => {
    return () => {
      if (jumpTimerRef.current !== null) {
        window.clearTimeout(jumpTimerRef.current);
      }
    };
  }, [competition]);

  const handleDocumentLoadSuccess = React.useCallback(
    (numPages: number) => {
      if (targetPage <= 1 || targetPage > numPages) return;
      if (jumpTimerRef.current !== null) {
        window.clearTimeout(jumpTimerRef.current);
      }
      jumpTimerRef.current = window.setTimeout(() => {
        viewerRef.current?.scrollToPage(targetPage);
      }, 150);
    },
    [targetPage]
  );

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-[1100] bg-black/80 backdrop-blur-sm" />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          className="fixed left-1/2 top-1/2 z-[1100] flex h-[94dvh] w-[calc(100vw-0.75rem)] max-w-5xl -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-lg border border-border bg-background pb-[env(safe-area-inset-bottom,0px)] text-foreground shadow-2xl outline-none sm:h-[90vh] sm:w-[96vw] sm:rounded-xl sm:pb-0"
        >
          <div className="flex items-center justify-between gap-2 border-b border-border bg-muted/40 px-3 py-2 sm:px-4 sm:py-3">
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
              {directUrl ? (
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

          <div className="min-h-0 flex-1 overflow-hidden">
            {open && pdfSrc ? (
              <React.Suspense
                fallback={
                  <div className="flex h-full items-center justify-center gap-2 text-sm text-muted-foreground">
                    <Spinner className="h-5 w-5" />
                    <span>Loading rulebook PDF...</span>
                  </div>
                }
              >
                <LazyPDFViewer
                  key={`${pdfSrc}#${targetPage}`}
                  ref={viewerRef}
                  src={pdfSrc}
                  fileName={fileName}
                  defaultZoom={defaultZoom}
                  showUpload={false}
                  onDocumentLoadSuccess={handleDocumentLoadSuccess}
                  className="h-full rounded-none border-0"
                />
              </React.Suspense>
            ) : open ? (
              <div className="flex h-full items-center justify-center gap-2 text-sm text-muted-foreground">
                <Spinner className="h-5 w-5" />
                <span>Preparing rulebook PDF...</span>
              </div>
            ) : null}
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
