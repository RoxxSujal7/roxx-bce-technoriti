import fs from "fs";
import path from "path";
import "@testing-library/jest-dom";
import React from "react";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

jest.mock("@vercel/analytics/react", () => ({ Analytics: () => null }), { virtual: true });
jest.mock("@vercel/speed-insights/react", () => ({ SpeedInsights: () => null }), { virtual: true });
jest.mock("bootstrap/dist/css/bootstrap.min.css", () => ({}), { virtual: true });
jest.mock("../App", () => () => <div data-testid="mock-home" />);
jest.mock("../components/Navbar", () => () => <nav data-testid="mock-navbar" />);
jest.mock("../components/Footer", () => () => <footer data-testid="mock-footer" />);
jest.mock("../components/IntroOverlay", () => () => null);
jest.mock("../context/AuthContext", () => ({
  AuthProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  useAuth: () => ({ configured: false, loading: false, session: null, profile: null }),
}));
jest.mock("../context/ThemeContext", () => ({
  ThemeProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  useTheme: () => ({ theme: "dark", isLight: false, toggleTheme: jest.fn(), setTheme: jest.fn() }),
}));
jest.mock("../context/MotionContext", () => ({
  MotionProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
jest.mock("../lib/routePrefetch", () => ({
  getRouteLoader: () => () => Promise.resolve({ default: () => null }),
  scheduleIdleRoutePrefetch: () => () => {},
}));
jest.mock("../screens/NotFound", () => ({
  __esModule: true,
  default: () => <div data-testid="not-found-route">Not Found 404</div>,
}));

const { AppLayout } = require("../index");

describe("/pdf-demo route environment gating", () => {
  beforeEach(() => {
    window.scrollTo = jest.fn();
  });

  test("gates PdfDemo import and /pdf-demo route on NODE_ENV === development and keeps /404 routes", () => {
    const indexSrc = fs.readFileSync(path.join(process.cwd(), "src", "index.js"), "utf8");
    expect(indexSrc).toContain("process.env.NODE_ENV === 'development'");
    expect(indexSrc).not.toContain('className="pt-24 pb-12"');
    expect(indexSrc).toContain('path="/404" element={<NotFound />}');
    expect(indexSrc).toContain('path="*" element={<NotFound />}');
  });

  test("renders NotFound when visiting /pdf-demo outside development", async () => {
    render(
      <MemoryRouter initialEntries={["/pdf-demo"]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <AppLayout />
      </MemoryRouter>
    );

    expect(await screen.findByTestId("not-found-route")).toBeInTheDocument();
    expect(screen.queryByTestId("pdf-demo-route")).toBeNull();
  });

  test("renders PdfDemo directly without outer pt-24 pb-12 wrapper when enabled", async () => {
    render(
      <MemoryRouter initialEntries={["/pdf-demo"]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <AppLayout pdfDemoElement={<div data-testid="pdf-demo-route">PDF Demo Screen</div>} />
      </MemoryRouter>
    );

    const demoEl = await screen.findByTestId("pdf-demo-route");
    expect(demoEl).toBeInTheDocument();
    expect(screen.getByRole("main").outerHTML).not.toContain("pt-24 pb-12");
  });
});
