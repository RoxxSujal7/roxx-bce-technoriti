"use client";

import { PDFViewer } from "@/components/ui/pdf-viewer";

const SAMPLE_PDF =
  "https://cdn.jsdelivr.net/gh/mozilla/pdf.js@master/web/compressed.tracemonkey-pldi-09.pdf";

export default function Default() {
  const defaultZoom =
    typeof window !== "undefined" && window.innerWidth < 640 ? 0.5 : 1;
  return (
    <div className="mx-auto w-full max-w-3xl p-2 sm:p-6">
      <PDFViewer
        src={SAMPLE_PDF}
        fileName="tracemonkey-pldi-09.pdf"
        defaultZoom={defaultZoom}
        showUpload={false}
        className="h-[calc(100dvh-7rem)] min-h-[460px] sm:h-[640px]"
      />
    </div>
  );
}
