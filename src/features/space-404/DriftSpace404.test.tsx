import fs from "fs";
import path from "path";
import "@testing-library/jest-dom";
import React from "react";
import { render, screen } from "@testing-library/react";
import DriftSpace404, { ASTRONAUT_IMAGE_PATH } from "@/features/space-404/DriftSpace404";

let mockWebGLRendererThrows = true;

jest.mock("three", () => ({
  WebGLRenderer: class MockWebGLRenderer {
    constructor() {
      if (mockWebGLRendererThrows) {
        throw new Error("No WebGL in jsdom");
      }
    }
    setClearColor = jest.fn();
    setPixelRatio = jest.fn();
    setSize = jest.fn();
    render = jest.fn();
    dispose = jest.fn();
  },
  Scene: class MockScene {
    add = jest.fn();
  },
  OrthographicCamera: class MockOrthographicCamera {
    left = 0;
    right = 1;
    top = 0;
    bottom = 1;
    position = { z: 1000 };
    updateProjectionMatrix = jest.fn();
  },
  HemisphereLight: class MockHemisphereLight {},
  DirectionalLight: class MockDirectionalLight {
    position = { set: jest.fn() };
  },
  BufferGeometry: class MockBufferGeometry {
    setAttribute = jest.fn();
    setIndex = jest.fn();
    getAttribute = jest.fn(() => ({ needsUpdate: false }));
    dispose = jest.fn();
  },
  BufferAttribute: class MockBufferAttribute {
    setUsage = jest.fn(() => this);
  },
  DynamicDrawUsage: 0,
  MeshStandardMaterial: class MockMeshStandardMaterial {
    opacity = 0;
    dispose = jest.fn();
  },
  Mesh: class MockMesh {
    position = { set: jest.fn() };
    rotation = { z: 0 };
    geometry = { dispose: jest.fn() };
    frustumCulled = true;
    renderOrder = 0;
    scale = { set: jest.fn() };
  },
  DoubleSide: 2,
  Texture: class MockTexture {
    colorSpace = "";
    flipY = false;
    anisotropy = 1;
    needsUpdate = false;
    dispose = jest.fn();
  },
  SRGBColorSpace: "srgb",
  MeshBasicMaterial: class MockMeshBasicMaterial {
    opacity = 0;
    onBeforeCompile: ((sh: unknown) => void) | null = null;
    dispose = jest.fn();
  },
  PlaneGeometry: class MockPlaneGeometry {
    dispose = jest.fn();
  },
}));

describe("DriftSpace404 self-hosted asset & fallback", () => {
  beforeEach(() => {
    mockWebGLRendererThrows = true;
  });

  test("references local self-hosted astronaut image path without external smartduke dependency", () => {
    expect(ASTRONAUT_IMAGE_PATH).toBe("/images/astronaut.webp");
    const src = fs.readFileSync(
      path.join(process.cwd(), "src", "features", "space-404", "DriftSpace404.tsx"),
      "utf8"
    );
    expect(src).not.toContain("smartduke.studio");

    const vercelCfg = fs.readFileSync(path.join(process.cwd(), "vercel.json"), "utf8");
    const htaccess = fs.readFileSync(path.join(process.cwd(), "public", ".htaccess"), "utf8");
    expect(vercelCfg).toContain("img-src 'self'");
    expect(htaccess).toContain("img-src 'self'");
  });

  test("renders non-crashing SVG astronaut + tether fallback when WebGL/2D canvas is unavailable", () => {
    render(<DriftSpace404 onGoHome={jest.fn()} onGoBack={jest.fn()} />);

    expect(screen.getByTestId("not-found-page")).toBeInTheDocument();
    expect(screen.getByTestId("space-404-fallback")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Back to Home/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Go Back/i })).toBeInTheDocument();
  });

  test("applies canvas astronaut fallback if /images/astronaut.webp fails to load", () => {
    mockWebGLRendererThrows = false;
    const origImage = global.Image;
    let lastImageInstance: { onerror?: (() => void) | null; src?: string } | null = null;

    class MockImage {
      src = "";
      crossOrigin = "";
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      constructor() {
        lastImageInstance = this;
      }
    }

    const fakeCtx = {
      fillStyle: "",
      globalAlpha: 1,
      setTransform: jest.fn(),
      clearRect: jest.fn(),
      fillRect: jest.fn(),
      beginPath: jest.fn(),
      arc: jest.fn(),
      ellipse: jest.fn(),
      fill: jest.fn(),
      moveTo: jest.fn(),
      lineTo: jest.fn(),
      stroke: jest.fn(),
      drawImage: jest.fn(),
      createRadialGradient: jest.fn(() => ({ addColorStop: jest.fn() })),
      getImageData: jest.fn(() => ({ data: new Uint8ClampedArray(141 * 150 * 4) })),
    };

    const glCtxMock = jest.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(
      function (contextId: string) {
        if (contextId === "2d") {
          return fakeCtx as unknown as CanvasRenderingContext2D;
        }
        return null;
      } as typeof HTMLCanvasElement.prototype.getContext
    );

    (global as unknown as { Image: typeof MockImage }).Image = MockImage;

    try {
      const view = render(<DriftSpace404 onGoHome={jest.fn()} onGoBack={jest.fn()} />);

      expect(lastImageInstance?.src).toBe("/images/astronaut.webp");
      lastImageInstance?.onerror?.();

      const root = screen.getByTestId("not-found-page");
      expect(root).toHaveAttribute("data-ready", "1");
      expect(root).toHaveAttribute("data-fallback", "astronaut");
      view.unmount();
      expect(lastImageInstance?.onerror).toBeNull();
      expect(lastImageInstance?.src).toBe("");
    } finally {
      glCtxMock.mockRestore();
      (global as unknown as { Image: typeof origImage }).Image = origImage;
    }
  });
});
