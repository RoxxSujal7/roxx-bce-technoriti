import React from "react";
import "@testing-library/jest-dom";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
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

    expect(
      await screen.findByTestId("mock-pdf-viewer", {}, { timeout: 5000 }),
    ).toHaveAttribute(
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

    await waitFor(
      () => {
        expect(screen.getByTestId("mock-pdf-viewer")).toHaveAttribute(
          "data-src",
          "blob:rulebook-ok",
        );
      },
      { timeout: 5000 },
    );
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

    await screen.findByTestId("mock-pdf-viewer", {}, { timeout: 5000 });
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
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
    expect(await screen.findByRole("status")).toHaveTextContent(/Downloaded Official_Notice\.pdf/i);

    // Download failure shows visible error alert
    fireEvent.click(screen.getByRole("button", { name: "Downloaded Official_Notice.pdf" }));
    const dlError = await screen.findByRole("alert");
    expect(dlError).toHaveTextContent(/Could not download Official_Notice\.pdf/i);

    // PDFViewer failure signal reveals fallback link, and recovery hides it again
    act(() => {
      mockTriggerViewerError?.(true);
    });
    expect(screen.getByRole("link", { name: /Open rulebook in new tab/i })).toBeInTheDocument();
    act(() => {
      mockTriggerViewerError?.(false);
    });
    expect(screen.queryByRole("link", { name: /Open rulebook in new tab/i })).not.toBeInTheDocument();
  });

  test("cancels in-flight download when modal closes and revokes late object URL", async () => {
    jest.spyOn(rulebookLoaders, "hasRulebookChunk").mockReturnValue(false);
    const triggerSpy = jest
      .spyOn(rulebookLoaders, "triggerBlobDownload")
      .mockImplementation(() => {});
    let resolveLateDownload: ((url: string) => void) | null = null;
    const fetchBlobSpy = jest
      .spyOn(rulebookLoaders, "fetchRemoteDocumentBlobUrl")
      .mockImplementation(
        () =>
          new Promise<string>((resolve) => {
            resolveLateDownload = resolve;
          }),
      );

    const { rerender } = render(
      <RulebookPdfModal
        competition={{
          id: "notice-slow",
          title: "Slow Circular",
          rulebook_pdf: "https://example.com/files/slow.pdf",
          filename: "Slow.pdf",
        }}
        onOpenChange={jest.fn()}
      />,
    );

    await screen.findByTestId("mock-pdf-viewer", {}, { timeout: 5000 });
    fireEvent.click(screen.getByRole("button", { name: "Download Slow.pdf" }));
    expect(fetchBlobSpy).toHaveBeenCalledTimes(1);

    rerender(<RulebookPdfModal competition={null} onOpenChange={jest.fn()} />);

    await act(async () => {
      resolveLateDownload?.("blob:late-stale-url");
    });

    expect(triggerSpy).not.toHaveBeenCalled();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:late-stale-url");
  });

  test("sanitizeDownloadFilename and resolveSafeDocumentUrl reject unsafe schemes and clean paths", () => {
    expect(
      rulebookLoaders.sanitizeDownloadFilename("../folder/Notice 2027.pdf?dl=1#page=3"),
    ).toBe("Notice 2027.pdf");
    expect(
      rulebookLoaders.sanitizeDownloadFilename("   ", "https://cdn.test/docs/Schedule.pdf?x=1"),
    ).toBe("Schedule.pdf");
    expect(
      rulebookLoaders.sanitizeDownloadFilename("", "blob:http://localhost:3000/abc-123"),
    ).toBe("document.pdf");
    const scriptUrl = ["javascript", "alert(1)"].join(":");
    expect(rulebookLoaders.resolveSafeDocumentUrl(scriptUrl)).toBe("");
    expect(rulebookLoaders.resolveSafeDocumentUrl("vbscript:msgbox(1)")).toBe("");
    expect(rulebookLoaders.resolveSafeDocumentUrl("file:///etc/passwd")).toBe("");
    expect(rulebookLoaders.resolveSafeDocumentUrl("blob:http://localhost:3000/id")).toBe("");
    expect(rulebookLoaders.resolveSafeDocumentUrl("data:text/html,<h1>x</h1>")).toBe("");
    expect(rulebookLoaders.resolveSafeDocumentUrl("//evil.example/x.pdf")).toBe("");
    expect(rulebookLoaders.resolveSafeDocumentUrl("/\\evil.example/x.pdf")).toBe("");
    expect(rulebookLoaders.resolveSafeDocumentUrl("https://evil.example\\x.pdf")).toBe("");
    expect(rulebookLoaders.resolveSafeDocumentUrl("/\t/evil.example/x.pdf")).toBe("");
    expect(rulebookLoaders.resolveSafeDocumentUrl("https://cdn.test/bad\nline.pdf")).toBe("");
    expect(rulebookLoaders.resolveSafeDocumentUrl("/files/bad\u0000char.pdf")).toBe("");
    expect(rulebookLoaders.resolveSafeDocumentUrl("https://bad host/x.pdf")).toBe("");
    expect(rulebookLoaders.resolveSafeDocumentUrl("https:///missing-host.pdf")).toBe("");
    expect(rulebookLoaders.resolveSafeDocumentUrl("https://good.com@evil.com/x.pdf")).toBe("");
    expect(rulebookLoaders.resolveSafeDocumentUrl("https://user:pass@evil.com/x.pdf")).toBe("");
    expect(rulebookLoaders.resolveSafeDocumentUrl("https://@evil.com/x.pdf")).toBe("");
    expect(
      rulebookLoaders.resolveSafeDocumentUrl("/files/notices/Exam_Circular.pdf"),
    ).toBe("/files/notices/Exam_Circular.pdf");
    expect(
      rulebookLoaders.resolveSafeDocumentUrl("http://localhost:3000/files/circular.pdf"),
    ).toBe("http://localhost:3000/files/circular.pdf");
    expect(
      rulebookLoaders.resolveSafeDocumentUrl(
        "https://lcrbreoqpperthyyxqvj.supabase.co/storage/v1/object/public/official-documents/circular.pdf",
      ),
    ).toBe(
      "https://lcrbreoqpperthyyxqvj.supabase.co/storage/v1/object/public/official-documents/circular.pdf",
    );
    expect(
      rulebookLoaders.resolveSafeDocumentUrl("https://cdn.test/notice.pdf", 2),
    ).toBe("https://cdn.test/notice.pdf#page=2&view=FitH");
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
