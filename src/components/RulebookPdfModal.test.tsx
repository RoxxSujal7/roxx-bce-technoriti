import React from "react";
import "@testing-library/jest-dom";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import RulebookPdfModal from "./RulebookPdfModal";
import * as rulebookLoaders from "@/lib/rulebookLoaders";

let mockShouldThrowViewer = false;
let mockTriggerViewerError: ((hasError: boolean) => void) | null = null;

jest.mock("@/components/ui/pdf-viewer", () => ({
  __esModule: true,
  default: function MockPDFViewer({
    src,
    onErrorStateChange,
  }: {
    src: string;
    onErrorStateChange?: (hasError: boolean) => void;
  }) {
    mockTriggerViewerError = onErrorStateChange ?? null;
    if (mockShouldThrowViewer) {
      throw new Error("Chunk load failed");
    }
    return <div data-testid="mock-pdf-viewer" data-src={src} />;
  },
}));

jest.mock("@/components/ui/spinner", () => ({
  Spinner: () => <span data-testid="spinner" />,
}));

jest.mock("@/content/events", () => ({
  getEventRulebookUrl: (comp: { rulebook_pdf?: string; rulebook_page?: number } | null) =>
    comp?.rulebook_pdf
      ? `${comp.rulebook_pdf}${comp.rulebook_page ? `#page=${comp.rulebook_page}` : ""}`
      : "",
}));

describe("RulebookPdfModal & rulebookLoaders stability", () => {
  let consoleErrorSpy: jest.SpyInstance;
  let origCreateObjectUrl: typeof URL.createObjectURL;
  let origRevokeObjectUrl: typeof URL.revokeObjectURL;

  beforeEach(() => {
    mockShouldThrowViewer = false;
    mockTriggerViewerError = null;
    consoleErrorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
    origCreateObjectUrl = URL.createObjectURL;
    origRevokeObjectUrl = URL.revokeObjectURL;
    URL.createObjectURL = jest.fn(() => "blob:mock-rulebook-url");
    URL.revokeObjectURL = jest.fn();
  });

  afterEach(() => {
    jest.restoreAllMocks();
    consoleErrorSpy.mockRestore();
  });

  afterAll(() => {
    URL.createObjectURL = origCreateObjectUrl;
    URL.revokeObjectURL = origRevokeObjectUrl;
  });

  test("shows explicit error message on loader failure and recovers via Retry without falling back to raw PDF", async () => {
    jest.spyOn(rulebookLoaders, "hasRulebookChunk").mockReturnValue(true);
    const loadSpy = jest
      .spyOn(rulebookLoaders, "loadRulebookBlobUrl")
      .mockRejectedValueOnce(new Error("Network offline"))
      .mockResolvedValueOnce("blob:rulebook-recovered");

    const onOpenChange = jest.fn();
    render(
      <RulebookPdfModal
        competition={{
          id: "hackathon",
          title: "The Limited-AI Hackathon",
          rulebook_pdf: "/rulebooks/events/CSE_Limited_AI_Hackathon.pdf",
          rulebook_page: 2,
          rulebook_section: "CSE Track",
        }}
        onOpenChange={onOpenChange}
      />,
    );

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(/Unable to load the rulebook PDF/i);
    expect(alert).toHaveTextContent(/Network offline/i);
    expect(screen.queryByTestId("mock-pdf-viewer")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Open rulebook in new tab/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Retry" }));

    expect(await screen.findByTestId("mock-pdf-viewer")).toHaveAttribute(
      "data-src",
      "blob:rulebook-recovered",
    );
    expect(loadSpy).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("link", { name: /Open rulebook in new tab/i })).not.toBeInTheDocument();
  });

  test("catches PDFViewer render/lazy errors inside modal ErrorBoundary and recovers on Retry", async () => {
    mockShouldThrowViewer = true;
    jest.spyOn(rulebookLoaders, "hasRulebookChunk").mockReturnValue(true);
    jest
      .spyOn(rulebookLoaders, "loadRulebookBlobUrl")
      .mockResolvedValue("blob:rulebook-ok");

    const onOpenChange = jest.fn();
    render(
      <RulebookPdfModal
        competition={{
          id: "codechaos",
          title: "Code Chaos",
          rulebook_pdf: "/rulebooks/events/CSE_Code_Chaos.pdf",
        }}
        onOpenChange={onOpenChange}
      />,
    );

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(/Unable to open rulebook viewer/i);
    expect(screen.getByRole("button", { name: "Reload" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Open rulebook in new tab/i })).toBeInTheDocument();

    mockShouldThrowViewer = false;
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));

    await waitFor(() => {
      expect(screen.getByTestId("mock-pdf-viewer")).toHaveAttribute(
        "data-src",
        "blob:rulebook-ok",
      );
    });
    expect(screen.queryByRole("link", { name: /Open rulebook in new tab/i })).not.toBeInTheDocument();
  });

  test("hides Open in new tab on healthy viewer, downloads with sanitised filename, and reveals fallback on onErrorStateChange", async () => {
    jest.spyOn(rulebookLoaders, "hasRulebookChunk").mockReturnValue(false);
    const triggerSpy = jest
      .spyOn(rulebookLoaders, "triggerBlobDownload")
      .mockImplementation(() => {});
    const fetchBlobSpy = jest
      .spyOn(rulebookLoaders, "fetchRemoteDocumentBlobUrl")
      .mockResolvedValueOnce("blob:notice-downloaded")
      .mockRejectedValueOnce(new Error("HTTP 503"));

    render(
      <RulebookPdfModal
        competition={{
          id: "notice-1",
          title: "Official Schedule",
          rulebook_pdf: "https://example.com/files/notices/Schedule.pdf?v=9",
          filename: "../../dirty/Official_Notice.pdf?token=secret#top",
        }}
        onOpenChange={jest.fn()}
      />,
    );

    await screen.findByTestId("mock-pdf-viewer");
    expect(screen.queryByRole("link", { name: /Open rulebook in new tab/i })).not.toBeInTheDocument();

    const downloadBtn = screen.getByRole("button", { name: "Download Official_Notice.pdf" });
    fireEvent.click(downloadBtn);

    await waitFor(() => {
      expect(triggerSpy).toHaveBeenCalledWith(
        "blob:notice-downloaded",
        "Official_Notice.pdf",
      );
    });
    expect(fetchBlobSpy).toHaveBeenCalledWith(
      "https://example.com/files/notices/Schedule.pdf?v=9",
      "Official_Notice.pdf",
    );
    expect(await screen.findByRole("status")).toHaveTextContent(/Downloaded Official_Notice\.pdf/i);

    // Download failure shows visible error alert
    fireEvent.click(screen.getByRole("button", { name: "Downloaded Official_Notice.pdf" }));
    const dlError = await screen.findByRole("alert");
    expect(dlError).toHaveTextContent(/Could not download Official_Notice\.pdf/i);

    // PDFViewer failure signal reveals fallback link
    const { act } = await import("@testing-library/react");
    act(() => {
      mockTriggerViewerError?.(true);
    });
    expect(screen.getByRole("link", { name: /Open rulebook in new tab/i })).toBeInTheDocument();
  });

  test("sanitizeDownloadFilename strips paths, queries, illegal chars and falls back to document.pdf", () => {
    expect(
      rulebookLoaders.sanitizeDownloadFilename("../folder/Notice 2027.pdf?dl=1#page=3"),
    ).toBe("Notice 2027.pdf");
    expect(
      rulebookLoaders.sanitizeDownloadFilename("   ", "https://cdn.test/docs/Schedule.pdf?x=1"),
    ).toBe("Schedule.pdf");
    expect(
      rulebookLoaders.sanitizeDownloadFilename("", "blob:http://localhost:3000/abc-123"),
    ).toBe("document.pdf");
  });

  test("dataUrlToPdfBlobUrl preserves blob URL creation and rejects empty payload", () => {
    const validDataUrl = `data:application/octet-stream;base64,${window.btoa("%PDF-1.4\n")}`;
    const blobUrl = rulebookLoaders.dataUrlToPdfBlobUrl(validDataUrl);
    expect(blobUrl).toBe("blob:mock-rulebook-url");
    expect(URL.createObjectURL).toHaveBeenCalledTimes(1);

    expect(() => rulebookLoaders.dataUrlToPdfBlobUrl("data:application/pdf;base64,")).toThrow(
      /Empty PDF data payload/i,
    );
  });

  test("loadRulebookBlobUrl rejects HTML SPA fallback responses", async () => {
    const origLoader =
      rulebookLoaders.RULEBOOK_CHUNK_LOADERS["/rulebooks/events/CSE_Code_Chaos.pdf"];
    const origFetch = global.fetch;

    rulebookLoaders.RULEBOOK_CHUNK_LOADERS["/rulebooks/events/CSE_Code_Chaos.pdf"] = async () => ({
      default: "/static/media/fake-chunk.pdf",
    });
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      headers: { get: () => "text/html; charset=utf-8" },
      blob: async () => new Blob(["<html></html>"], { type: "text/html" }),
    }) as unknown as typeof fetch;

    try {
      await expect(
        rulebookLoaders.loadRulebookBlobUrl("/rulebooks/events/CSE_Code_Chaos.pdf"),
      ).rejects.toThrow(/HTML fallback/i);
    } finally {
      rulebookLoaders.RULEBOOK_CHUNK_LOADERS["/rulebooks/events/CSE_Code_Chaos.pdf"] = origLoader;
      global.fetch = origFetch;
    }
  });
});
