import React from "react";
import "@testing-library/jest-dom";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import RulebookPdfModal from "./RulebookPdfModal";
import * as rulebookLoaders from "@/lib/rulebookLoaders";

let mockShouldThrowViewer = false;

jest.mock("@/components/ui/pdf-viewer", () => ({
  __esModule: true,
  default: function MockPDFViewer({ src }: { src: string }) {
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

    await waitFor(() => {
      expect(loadSpy).toHaveBeenCalledTimes(2);
      expect(screen.getByTestId("mock-pdf-viewer")).toHaveAttribute(
        "data-src",
        "blob:rulebook-recovered",
      );
    });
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

    mockShouldThrowViewer = false;
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));

    await waitFor(() => {
      expect(screen.getByTestId("mock-pdf-viewer")).toHaveAttribute(
        "data-src",
        "blob:rulebook-ok",
      );
    });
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
