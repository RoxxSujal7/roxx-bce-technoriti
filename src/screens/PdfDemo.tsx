"use client";

import { PDFViewer } from "@/components/ui/pdf-viewer";

const SAMPLE_PDF =
  "https://cdn.jsdelivr.net/gh/mozilla/pdf.js@master/web/compressed.tracemonkey-pldi-09.pdf";

export default function Default() {
  const defaultZoom =
    typeof window !== "undefined" && window.innerWidth < 640 ? 0.56 : 1;
  return (
    <div className="mx-auto w-full max-w-3xl px-2 pt-20 pb-6 sm:px-6 sm:pt-24">
      <PDFViewer
        src={SAMPLE_PDF}
        fileName="tracemonkey-pldi-09.pdf"
        defaultZoom={defaultZoom}
        showUpload={false}
        className="h-[calc(100dvh-6.5rem)] min-h-[480px] sm:h-[640px]"
      />
    </div>
  );
}
