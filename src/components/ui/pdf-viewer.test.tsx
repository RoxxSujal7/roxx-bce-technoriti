import React from "react";
import "@testing-library/jest-dom";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import PDFViewer, { resetSharedPdfEngine } from "./pdf-viewer";

const mockCreatePdfiumEngine = jest.fn();
const mockDestroy = jest.fn();
const mockOpenDocumentUrl = jest.fn();
const mockCloseDocument = jest.fn();
const mockGetOpenDocuments = jest.fn();
const mockDocumentManager = {
  openDocumentUrl: (...args: unknown[]) => mockOpenDocumentUrl(...args),
  closeDocument: (...args: unknown[]) => mockCloseDocument(...args),
  getOpenDocuments: (...args: unknown[]) => mockGetOpenDocuments(...args),
};

let mockActiveDocState: {
  activeDocumentId: string | null;
  activeDocument: { status: string; document: { id: string; pageCount: number; pages: never[] } | null } | null;
} = {
  activeDocumentId: null,
  activeDocument: null,
};

jest.mock("@embedpdf/core", () => ({
  createPluginRegistration: (pkg: unknown, cfg?: unknown) => ({ pkg, cfg }),
  refreshPages: jest.fn(),
}), { virtual: true });

jest.mock("@embedpdf/core/react", () => ({
  EmbedPDF: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="embedpdf-root">{children}</div>
  ),
  useRegistry: () => ({ getPlugin: () => ({ provides: () => ({}) }) }),
}), { virtual: true });

jest.mock("@embedpdf/engines/pdfium-worker-engine", () => ({
  createPdfiumEngine: (...args: unknown[]) => mockCreatePdfiumEngine(...args),
}), { virtual: true });

jest.mock("@embedpdf/plugin-document-manager/react", () => ({
  DocumentManagerPluginPackage: {},
  useActiveDocument: () => mockActiveDocState,
  useDocumentManagerCapability: () => ({
    provides: mockDocumentManager,
  }),
}), { virtual: true });

jest.mock("@embedpdf/plugin-interaction-manager/react", () => ({
  GlobalPointerProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  InteractionManagerPluginPackage: {},
  PagePointerProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}), { virtual: true });
jest.mock("@embedpdf/plugin-render/react", () => ({
  RenderLayer: () => null,
  RenderPluginPackage: {},
}), { virtual: true });
jest.mock("@embedpdf/plugin-rotate/react", () => ({
  Rotate: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  RotatePluginPackage: {},
}), { virtual: true });
jest.mock("@embedpdf/plugin-scroll/react", () => ({
  ScrollPluginPackage: {},
  ScrollStrategy: { Vertical: "vertical" },
  useScroll: () => ({ provides: null, state: { currentPage: 1, totalPages: 1 } }),
  useScrollPlugin: () => ({ plugin: null }),
}), { virtual: true });
jest.mock("@embedpdf/plugin-search/react", () => ({
  SearchLayer: () => null,
  SearchPluginPackage: {},
  useSearch: () => ({ provides: null, state: { results: [], activeResultIndex: 0, total: 0, query: "", loading: false } }),
}), { virtual: true });
jest.mock("@embedpdf/plugin-selection/react", () => ({
  CopyToClipboard: () => null,
  SelectionPluginPackage: {},
  useSelectionCapability: () => ({ provides: null }),
  useSelectionPlugin: () => ({ plugin: null }),
}), { virtual: true });
jest.mock("@embedpdf/plugin-thumbnail/react", () => ({
  ThumbImg: () => null,
  ThumbnailPluginPackage: {},
  useThumbnailCapability: () => ({ provides: null }),
  useThumbnailPlugin: () => ({ plugin: null }),
}), { virtual: true });
jest.mock("@embedpdf/plugin-tiling/react", () => ({
  TilingLayer: () => null,
  TilingPluginPackage: {},
}), { virtual: true });
jest.mock("@embedpdf/plugin-viewport/react", () => {
  const ReactActual = require("react");
  return {
    useIsViewportGated: () => false,
    useViewportCapability: () => ({ provides: null }),
    useViewportElement: () => null,
    useViewportRef: () => ReactActual.createRef(),
    ViewportElementContext: ReactActual.createContext(null),
    ViewportPluginPackage: {},
  };
}, { virtual: true });
jest.mock("@embedpdf/plugin-zoom/react", () => ({
  useZoom: () => ({ provides: null, state: { currentZoomLevel: 1, zoomLevel: 1 } }),
  ZoomPluginPackage: {},
}), { virtual: true });

jest.mock("@/components/ui/document-viewer-sidebar", () => ({
  DocumentViewerSidebarSkeleton: () => <div data-testid="sidebar-skeleton" />,
  DocumentViewerThumbnailSidebar: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  useElementWidth: () => 800,
  useInlineThumbnailSidebar: () => false,
}));

jest.mock("@/components/ui/spinner", () => ({
  Spinner: () => <span data-testid="spinner" />,
}));

jest.mock("@/components/ui/tooltip", () => ({
  TooltipProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  Tooltip: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  TooltipTrigger: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  TooltipContent: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

jest.mock("@/components/ui/dropdown-menu", () => ({
  DropdownMenu: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  DropdownMenuTrigger: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  DropdownMenuContent: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  DropdownMenuItem: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

jest.mock("@/components/ui/popover", () => ({
  Popover: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  PopoverTrigger: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  PopoverContent: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

jest.mock("@/components/ui/scroll-area", () => ({
  ScrollArea: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

jest.mock("@/components/ui/select", () => ({
  Select: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  SelectTrigger: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  SelectValue: () => null,
  SelectContent: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  SelectItem: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

jest.mock("@/components/ui/separator", () => ({
  Separator: () => <hr />,
}));

jest.mock("@hugeicons/react", () => ({
  HugeiconsIcon: () => null,
}));

jest.mock("@hugeicons/core-free-icons", () => new Proxy({}, { get: (_t, prop) => String(prop) }));

describe("PDFViewer stability", () => {
  let consoleErrorSpy: jest.SpyInstance;

  beforeEach(() => {
    resetSharedPdfEngine();
    mockActiveDocState = { activeDocumentId: null, activeDocument: null };
    consoleErrorSpy = jest.spyOn(console, "error").mockImplementation(() => {});

    mockDestroy.mockImplementation(() => ({
      wait: (ok?: () => void) => ok?.(),
    }));
    mockGetOpenDocuments.mockReturnValue([]);
    mockCloseDocument.mockImplementation(() => ({
      wait: (ok?: () => void) => ok?.(),
    }));
  });

  afterEach(() => {
    jest.useRealTimers();
    consoleErrorSpy.mockRestore();
    resetSharedPdfEngine();
  });

  test("resets sharedEnginePromise on engine rejection and recovers on Retry", async () => {
    mockCreatePdfiumEngine
      .mockImplementationOnce(() => {
        throw new Error("Engine WASM boot failed");
      })
      .mockImplementation(() => ({
        destroy: mockDestroy,
      }));

    mockOpenDocumentUrl.mockImplementation(() => ({
      wait: () => undefined,
    }));

    render(<PDFViewer src="blob:rulebook-test" showUpload={false} />);

    expect(await screen.findByRole("alert")).toHaveTextContent("Engine WASM boot failed");
    const retryBtn = screen.getByRole("button", { name: "Retry" });

    fireEvent.click(retryBtn);

    await waitFor(() => {
      expect(screen.getByTestId("embedpdf-root")).toBeInTheDocument();
    });
    expect(mockCreatePdfiumEngine).toHaveBeenCalledTimes(2);
  });

  test("times out a hung engine load, resets sharedEnginePromise, and recovers on Retry", async () => {
    jest.useFakeTimers();

    mockCreatePdfiumEngine
      .mockImplementationOnce(() => new Promise(() => undefined))
      .mockImplementation(() => ({
        destroy: mockDestroy,
      }));

    mockOpenDocumentUrl.mockImplementation(() => ({
      wait: () => undefined,
    }));

    render(<PDFViewer src="blob:rulebook-timeout" showUpload={false} />);

    await act(async () => {
      jest.advanceTimersByTime(15_001);
    });

    expect(await screen.findByRole("alert")).toHaveTextContent(
      /Timed out while loading the PDF engine/i,
    );

    fireEvent.click(screen.getByRole("button", { name: "Retry" }));

    await waitFor(() => {
      expect(screen.getByTestId("embedpdf-root")).toBeInTheDocument();
    });
    expect(mockCreatePdfiumEngine).toHaveBeenCalledTimes(2);
  });

  test("shows Retry on document/WASM open error and timeout, closing failed doc and resetting engine", async () => {
    jest.useFakeTimers();

    mockCreatePdfiumEngine.mockImplementation(() => ({
      destroy: mockDestroy,
    }));

    // Attempt 1: openDocumentUrl rejects on task
    mockOpenDocumentUrl
      .mockImplementationOnce(() => ({
        wait: (onOk: (res: { documentId: string; task: { wait: (ok: () => void, err: (e: unknown) => void) => void } }) => void) => {
          onOk({
            documentId: "doc-fail-1",
            task: {
              wait: (_ok, onErr) => onErr(new Error("WASM init failed")),
            },
          });
        },
      }))
      // Attempt 2: hangs past DOCUMENT_LOAD_TIMEOUT_MS
      .mockImplementationOnce(() => ({
        wait: (onOk: (res: { documentId: string; task: { wait: () => void } }) => void) => {
          onOk({
            documentId: "doc-hang-2",
            task: { wait: () => undefined },
          });
        },
      }))
      // Attempt 3: succeeds
      .mockImplementationOnce(() => ({
        wait: (onOk: (res: { documentId: string; task: { wait: (ok: (d: { pageCount: number }) => void) => void } }) => void) => {
          onOk({
            documentId: "doc-ok-3",
            task: {
              wait: (ok) => ok({ pageCount: 4 }),
            },
          });
        },
      }));

    const onLoadSuccess = jest.fn();
    render(
      <PDFViewer
        src="blob:rulebook-doc"
        showUpload={false}
        onDocumentLoadSuccess={onLoadSuccess}
      />,
    );

    await act(async () => {
      await Promise.resolve();
    });

    expect(screen.getByRole("alert")).toHaveTextContent(
      /Unable to load the PDF preview/i,
    );
    expect(mockCloseDocument).toHaveBeenCalledWith("doc-fail-1");

    // Click Retry -> triggers engine reset + attempt 2 (hangs)
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(mockDestroy).toHaveBeenCalledTimes(1);
    expect(mockCreatePdfiumEngine).toHaveBeenCalledTimes(2);

    await act(async () => {
      jest.advanceTimersByTime(20_001);
    });

    expect(screen.getByRole("alert")).toHaveTextContent(
      /Timed out while loading the PDF preview/i,
    );
    expect(mockCloseDocument).toHaveBeenCalledWith("doc-hang-2");

    // Click Retry -> resets engine + attempt 3 succeeds
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(mockCreatePdfiumEngine).toHaveBeenCalledTimes(3);
    expect(onLoadSuccess).toHaveBeenCalledWith(4);
  });

  test("keeps opened document open across React.StrictMode double-mount and closes only on source change or unmount", async () => {
    mockCreatePdfiumEngine.mockImplementation(() => ({
      destroy: mockDestroy,
    }));
    mockOpenDocumentUrl.mockClear();
    mockCloseDocument.mockClear();

    const pendingDocs: Array<{
      documentId: string;
      resolveOpen: (pageCount: number) => void;
    }> = [];
    let nextId = 1;
    mockOpenDocumentUrl.mockImplementation(() => {
      const documentId = `doc-strict-${nextId++}`;
      let resolveDoc: ((doc: { pageCount: number }) => void) | null = null;
      pendingDocs.push({
        documentId,
        resolveOpen: (pageCount: number) => resolveDoc?.({ pageCount }),
      });
      return {
        wait: (
          onOk: (res: {
            documentId: string;
            task: { wait: (ok: (doc: { pageCount: number }) => void) => void };
          }) => void,
        ) => {
          onOk({
            documentId,
            task: {
              wait: (ok) => {
                resolveDoc = ok;
              },
            },
          });
        },
      };
    });

    const onLoadSuccess = jest.fn();
    const { rerender, unmount } = render(
      <React.StrictMode>
        <PDFViewer
          src="blob:rulebook-strict-1"
          showUpload={false}
          onDocumentLoadSuccess={onLoadSuccess}
        />
      </React.StrictMode>,
    );

    await waitFor(() => {
      expect(pendingDocs.length).toBeGreaterThanOrEqual(2);
    });

    // Resolve the cancelled StrictMode mount-1 open and the active mount-2 open
    await act(async () => {
      pendingDocs[0].resolveOpen(2);
      pendingDocs[1].resolveOpen(2);
    });

    expect(mockCloseDocument).toHaveBeenCalledWith("doc-strict-1");
    expect(mockCloseDocument).not.toHaveBeenCalledWith("doc-strict-2");
    expect(onLoadSuccess).toHaveBeenCalledTimes(1);
    expect(onLoadSuccess).toHaveBeenCalledWith(2);

    // Changing src closes the previous active document and keeps the new one open
    mockCloseDocument.mockClear();
    rerender(
      <React.StrictMode>
        <PDFViewer
          src="blob:rulebook-strict-2"
          showUpload={false}
          onDocumentLoadSuccess={onLoadSuccess}
        />
      </React.StrictMode>,
    );

    await waitFor(() => {
      expect(pendingDocs).toHaveLength(3);
    });

    const latestDoc = pendingDocs[2];
    await act(async () => {
      latestDoc.resolveOpen(3);
    });

    expect(mockCloseDocument).toHaveBeenCalledWith("doc-strict-2");
    expect(mockCloseDocument).not.toHaveBeenCalledWith(latestDoc.documentId);

    // Unmount closes the final active document
    mockCloseDocument.mockClear();
    unmount();
    expect(mockCloseDocument).toHaveBeenCalledWith(latestDoc.documentId);
  });

  test("keeps opened document open after render and closes only on source change or unmount", async () => {
    mockCreatePdfiumEngine.mockImplementation(() => ({
      destroy: mockDestroy,
    }));
    mockOpenDocumentUrl.mockClear();
    mockCloseDocument.mockClear();

    let nextId = 1;
    mockOpenDocumentUrl.mockImplementation(() => {
      const documentId = `doc-single-${nextId++}`;
      return {
        wait: (
          onOk: (res: {
            documentId: string;
            task: { wait: (ok: (doc: { pageCount: number }) => void) => void };
          }) => void,
        ) => {
          onOk({
            documentId,
            task: {
              wait: (ok) => ok({ pageCount: 2 }),
            },
          });
        },
      };
    });

    const onLoadSuccess = jest.fn();
    const { rerender, unmount } = render(
      <PDFViewer
        src="blob:rulebook-a"
        showUpload={false}
        onDocumentLoadSuccess={onLoadSuccess}
      />,
    );

    await waitFor(() => {
      expect(onLoadSuccess).toHaveBeenCalledWith(2);
    });
    expect(mockCloseDocument).not.toHaveBeenCalled();

    rerender(
      <PDFViewer
        src="blob:rulebook-b"
        showUpload={false}
        onDocumentLoadSuccess={onLoadSuccess}
      />,
    );

    await waitFor(() => {
      expect(onLoadSuccess).toHaveBeenCalledTimes(2);
    });
    expect(mockCloseDocument).toHaveBeenCalledWith("doc-single-1");
    expect(mockCloseDocument).not.toHaveBeenCalledWith("doc-single-2");

    mockCloseDocument.mockClear();
    unmount();
    expect(mockCloseDocument).toHaveBeenCalledWith("doc-single-2");
  });

  test("keeps document open across StrictMode callback identity changes and fires onErrorStateChange only on failure", async () => {
    mockCreatePdfiumEngine.mockImplementation(() => ({
      destroy: mockDestroy,
    }));
    mockOpenDocumentUrl.mockClear();
    mockCloseDocument.mockClear();

    const pendingDocs: Array<{
      documentId: string;
      resolveOpen: (pageCount: number) => void;
      rejectOpen: (err: unknown) => void;
    }> = [];
    let nextId = 1;
    mockOpenDocumentUrl.mockImplementation(() => {
      const documentId = `doc-errcb-${nextId++}`;
      let resolveDoc: ((doc: { pageCount: number }) => void) | null = null;
      let rejectDoc: ((err: unknown) => void) | null = null;
      pendingDocs.push({
        documentId,
        resolveOpen: (pageCount: number) => resolveDoc?.({ pageCount }),
        rejectOpen: (err: unknown) => rejectDoc?.(err),
      });
      return {
        wait: (
          onOk: (res: {
            documentId: string;
            task: {
              wait: (
                ok: (doc: { pageCount: number }) => void,
                err: (e: unknown) => void,
              ) => void;
            };
          }) => void,
        ) => {
          onOk({
            documentId,
            task: {
              wait: (ok, err) => {
                resolveDoc = ok;
                rejectDoc = err;
              },
            },
          });
        },
      };
    });

    const onErrorCb1 = jest.fn();
    const onErrorCb2 = jest.fn();
    const { rerender, unmount } = render(
      <React.StrictMode>
        <PDFViewer
          src="blob:rulebook-errcb-1"
          showUpload={false}
          onErrorStateChange={onErrorCb1}
        />
      </React.StrictMode>,
    );

    await waitFor(() => {
      expect(pendingDocs.length).toBeGreaterThanOrEqual(2);
    });

    await act(async () => {
      pendingDocs[0].resolveOpen(2);
      pendingDocs[1].resolveOpen(2);
    });

    expect(mockCloseDocument).toHaveBeenCalledWith("doc-errcb-1");
    expect(mockCloseDocument).not.toHaveBeenCalledWith("doc-errcb-2");
    expect(onErrorCb1).not.toHaveBeenCalled();

    const openCallsBeforeCallbackSwap = mockOpenDocumentUrl.mock.calls.length;
    rerender(
      <React.StrictMode>
        <PDFViewer
          src="blob:rulebook-errcb-1"
          showUpload={false}
          onErrorStateChange={onErrorCb2}
        />
      </React.StrictMode>,
    );

    expect(mockOpenDocumentUrl).toHaveBeenCalledTimes(openCallsBeforeCallbackSwap);
    expect(mockCloseDocument).not.toHaveBeenCalledWith("doc-errcb-2");
    expect(onErrorCb1).not.toHaveBeenCalled();
    expect(onErrorCb2).not.toHaveBeenCalled();

    // Switching to a failing document triggers onErrorStateChange(true) on the latest ref
    rerender(
      <React.StrictMode>
        <PDFViewer
          src="blob:rulebook-errcb-fail"
          showUpload={false}
          onErrorStateChange={onErrorCb2}
        />
      </React.StrictMode>,
    );

    await waitFor(() => {
      expect(pendingDocs.length).toBeGreaterThan(openCallsBeforeCallbackSwap);
    });

    await act(async () => {
      pendingDocs[pendingDocs.length - 1].rejectOpen(new Error("Corrupt PDF payload"));
    });

    await waitFor(() => {
      expect(onErrorCb2).toHaveBeenCalledWith(true);
    });
    expect(onErrorCb1).not.toHaveBeenCalled();

    // Clicking Retry clears error state and emits onErrorStateChange(false)
    onErrorCb2.mockClear();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await waitFor(() => {
      expect(onErrorCb2).toHaveBeenCalledWith(false);
    });

    unmount();
  });
});
