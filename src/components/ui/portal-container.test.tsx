import React from "react";
import { render, screen } from "@testing-library/react";

import { PublicPortalProvider } from "@/components/ui/portal-container";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import RulebookPdfModal from "@/components/RulebookPdfModal";

jest.mock("@radix-ui/react-tooltip", () => {
  const React = require("react");
  const ReactDOM = require("react-dom");
  return {
    Provider: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
    Root: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
    Trigger: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
    Portal: ({
      children,
      container,
    }: {
      children: React.ReactNode;
      container?: HTMLElement;
    }) => ReactDOM.createPortal(children, container || globalThis.document.body),
    Content: React.forwardRef(
      (
        { children, className }: { children: React.ReactNode; className?: string },
        ref: React.Ref<HTMLDivElement>
      ) => (
        <div ref={ref} role="tooltip" className={className}>
          {children}
        </div>
      )
    ),
  };
});

jest.mock("@radix-ui/react-dropdown-menu", () => {
  const React = require("react");
  const ReactDOM = require("react-dom");
  return {
    Root: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
    Trigger: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
    Group: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
    Portal: ({
      children,
      container,
    }: {
      children: React.ReactNode;
      container?: HTMLElement;
    }) => ReactDOM.createPortal(children, container || globalThis.document.body),
    Content: React.forwardRef(
      (
        { children, className }: { children: React.ReactNode; className?: string },
        ref: React.Ref<HTMLDivElement>
      ) => (
        <div ref={ref} role="menu" className={className}>
          {children}
        </div>
      )
    ),
    Item: React.forwardRef(
      ({ children }: { children: React.ReactNode }, ref: React.Ref<HTMLDivElement>) => (
        <div ref={ref} role="menuitem">
          {children}
        </div>
      )
    ),
    Label: React.forwardRef(
      ({ children }: { children: React.ReactNode }, ref: React.Ref<HTMLDivElement>) => (
        <div ref={ref}>{children}</div>
      )
    ),
    Separator: React.forwardRef((_props: unknown, ref: React.Ref<HTMLHRElement>) => (
      <hr ref={ref} />
    )),
  };
});

jest.mock("@radix-ui/react-popover", () => {
  const React = require("react");
  const ReactDOM = require("react-dom");
  return {
    Root: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
    Trigger: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
    Anchor: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
    Portal: ({
      children,
      container,
    }: {
      children: React.ReactNode;
      container?: HTMLElement;
    }) => ReactDOM.createPortal(children, container || globalThis.document.body),
    Content: React.forwardRef(
      (
        { children, className }: { children: React.ReactNode; className?: string },
        ref: React.Ref<HTMLDivElement>
      ) => (
        <div ref={ref} role="dialog" className={className}>
          {children}
        </div>
      )
    ),
  };
});

jest.mock("@radix-ui/react-select", () => {
  const React = require("react");
  const ReactDOM = require("react-dom");
  return {
    Root: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
    Group: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
    Value: ({ placeholder }: { placeholder?: string }) => <span>{placeholder}</span>,
    Icon: ({ children }: { children: React.ReactNode }) => <span>{children}</span>,
    Trigger: React.forwardRef(
      ({ children }: { children: React.ReactNode }, ref: React.Ref<HTMLButtonElement>) => (
        <button ref={ref} type="button">
          {children}
        </button>
      )
    ),
    ScrollUpButton: React.forwardRef(() => null),
    ScrollDownButton: React.forwardRef(() => null),
    Portal: ({
      children,
      container,
    }: {
      children: React.ReactNode;
      container?: HTMLElement;
    }) => ReactDOM.createPortal(children, container || globalThis.document.body),
    Content: React.forwardRef(
      (
        { children, className }: { children: React.ReactNode; className?: string },
        ref: React.Ref<HTMLDivElement>
      ) => (
        <div ref={ref} role="listbox" className={className}>
          {children}
        </div>
      )
    ),
    Viewport: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
    Label: React.forwardRef(
      ({ children }: { children: React.ReactNode }, ref: React.Ref<HTMLDivElement>) => (
        <div ref={ref}>{children}</div>
      )
    ),
    Item: React.forwardRef(
      ({ children }: { children: React.ReactNode }, ref: React.Ref<HTMLDivElement>) => (
        <div ref={ref} role="option" aria-selected="false">
          {children}
        </div>
      )
    ),
    ItemIndicator: ({ children }: { children: React.ReactNode }) => <span>{children}</span>,
    ItemText: ({ children }: { children: React.ReactNode }) => <span>{children}</span>,
    Separator: React.forwardRef((_props: unknown, ref: React.Ref<HTMLDivElement>) => (
      <div ref={ref} />
    )),
  };
});

jest.mock("@/lib/rulebookLoaders", () => ({
  ...jest.requireActual<typeof import("@/lib/rulebookLoaders")>("@/lib/rulebookLoaders"),
  hasRulebookChunk: () => false,
  loadRulebookBlobUrl: jest.fn(),
}));

jest.mock("@/components/ui/pdf-viewer", () => {
  const React = require("react");
  const { Popover, PopoverContent, PopoverTrigger } = require("@/components/ui/popover");
  return {
    __esModule: true,
    default: React.forwardRef((_props: unknown, _ref: React.Ref<unknown>) => (
      <div data-testid="mock-pdf-viewer">
        <Popover defaultOpen>
          <PopoverTrigger asChild>
            <button type="button">Search PDF</button>
          </PopoverTrigger>
          <PopoverContent>
            <input aria-label="Search text inside modal" />
          </PopoverContent>
        </Popover>
      </div>
    )),
  };
});

function PublicHarness() {
  const [portalContainer, setPortalContainer] = React.useState<HTMLDivElement | null>(null);

  return (
    <div className="site-public-shell" data-testid="public-shell">
      <PublicPortalProvider container={portalContainer}>
        <DropdownMenu defaultOpen>
          <DropdownMenuTrigger asChild>
            <button type="button">Menu</button>
          </DropdownMenuTrigger>
          <DropdownMenuContent>
            <DropdownMenuItem>Download PDF</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        <Popover defaultOpen>
          <PopoverTrigger asChild>
            <button type="button">Open Popover</button>
          </PopoverTrigger>
          <PopoverContent>Public Popover Body</PopoverContent>
        </Popover>

        <Select defaultOpen value="1" onValueChange={() => {}}>
          <SelectTrigger>
            <SelectValue placeholder="Zoom" />
          </SelectTrigger>
          <SelectContent alignItemWithTrigger={false}>
            <SelectItem value="1">100%</SelectItem>
          </SelectContent>
        </Select>

        <TooltipProvider>
          <Tooltip defaultOpen>
            <TooltipTrigger asChild>
              <button type="button">Tip trigger</button>
            </TooltipTrigger>
            <TooltipContent>Public Tooltip</TooltipContent>
          </Tooltip>
        </TooltipProvider>

        <Popover defaultOpen>
          <PopoverTrigger asChild>
            <button type="button">Opt-out Popover</button>
          </PopoverTrigger>
          <PopoverContent container={null}>Body Opt-out Popover</PopoverContent>
        </Popover>

        <RulebookPdfModal
          competition={{
            id: "comp-1",
            title: "Code Chaos",
            rulebook_pdf: "/rulebooks/code-chaos.pdf",
          }}
          onOpenChange={() => {}}
        />

        <div ref={setPortalContainer} data-public-portal-root="" />
      </PublicPortalProvider>
    </div>
  );
}

describe("PublicPortalProvider scope", () => {
  test("mounts DropdownMenu, Popover, Select, and RulebookPdfModal inside .site-public-shell", async () => {
    render(<PublicHarness />);

    const shell = screen.getByTestId("public-shell");
    const menuItem = await screen.findByText("Download PDF");
    const popoverBody = await screen.findByText("Public Popover Body");
    const selectOption = await screen.findByText("100%");
    const tooltipBody = await screen.findByText("Public Tooltip");
    const optOutPopoverBody = await screen.findByText("Body Opt-out Popover");
    const dialog = await screen.findByRole("dialog", { name: "Code Chaos" });
    const modalSearchInput = await screen.findByLabelText("Search text inside modal");

    expect(shell.contains(menuItem)).toBe(true);
    expect(shell.contains(popoverBody)).toBe(true);
    expect(shell.contains(selectOption)).toBe(true);
    expect(shell.contains(tooltipBody)).toBe(true);
    expect(shell.contains(optOutPopoverBody)).toBe(false);
    expect(document.body.contains(optOutPopoverBody)).toBe(true);
    expect(shell.contains(dialog)).toBe(true);
    expect(shell.contains(modalSearchInput)).toBe(true);
    expect(dialog.contains(modalSearchInput)).toBe(true);
  });

  test("keeps Admin portal behavior on document.body when provider container is null", async () => {
    render(
      <div className="technoriti-admin-shell" data-testid="admin-shell">
        <PublicPortalProvider container={null}>
          <Popover defaultOpen>
            <PopoverTrigger asChild>
              <button type="button">Admin Popover</button>
            </PopoverTrigger>
            <PopoverContent>Admin Popover Body</PopoverContent>
          </Popover>
        </PublicPortalProvider>
      </div>
    );

    const adminShell = screen.getByTestId("admin-shell");
    const adminPopoverBody = await screen.findByText("Admin Popover Body");

    expect(adminShell.contains(adminPopoverBody)).toBe(false);
    expect(document.body.contains(adminPopoverBody)).toBe(true);
  });
});
