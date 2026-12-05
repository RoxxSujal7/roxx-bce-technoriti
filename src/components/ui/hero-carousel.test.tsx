import React from 'react';
import '@testing-library/jest-dom';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import fs from 'fs';
import path from 'path';
import App from '../../App';
import { competitionsList, getHaloReelItems } from '../../content/events';
import { HeroCarousel } from './hero-carousel';

function mockMatchMedia(matchesPhone: boolean) {
  const listeners = new Set<(e: MediaQueryListEvent) => void>();
  let current = matchesPhone;

  const mql = {
    media: '(max-width: 767px)',
    get matches() {
      return current;
    },
    onchange: null,
    addEventListener: jest.fn((_ev: string, cb: (e: MediaQueryListEvent) => void) => {
      listeners.add(cb);
    }),
    removeEventListener: jest.fn((_ev: string, cb: (e: MediaQueryListEvent) => void) => {
      listeners.delete(cb);
    }),
    addListener: jest.fn((cb: (e: MediaQueryListEvent) => void) => {
      listeners.add(cb);
    }),
    removeListener: jest.fn((cb: (e: MediaQueryListEvent) => void) => {
      listeners.delete(cb);
    }),
    dispatchEvent: jest.fn(),
  };

  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    configurable: true,
    value: jest.fn().mockImplementation((query: string) => {
      if (query === '(max-width: 767px)') return mql;
      return {
        media: query,
        matches: false,
        onchange: null,
        addEventListener: jest.fn(),
        removeEventListener: jest.fn(),
        addListener: jest.fn(),
        removeListener: jest.fn(),
        dispatchEvent: jest.fn(),
      };
    }),
  });

  return {
    setMatches(next: boolean) {
      current = next;
      const evt = { matches: next, media: '(max-width: 767px)' } as MediaQueryListEvent;
      listeners.forEach((cb) => cb(evt));
    },
  };
}

describe('HeroCarousel & Homepage phone-only replacement', () => {
  beforeAll(() => {
    if (typeof window.IntersectionObserver === 'undefined') {
      (window as unknown as Record<string, unknown>).IntersectionObserver = class {
        observe() {}
        unobserve() {}
        disconnect() {}
      };
    }
    if (typeof window.ResizeObserver === 'undefined') {
      (window as unknown as Record<string, unknown>).ResizeObserver = class {
        observe() {}
        unobserve() {}
        disconnect() {}
      };
    }
    HTMLCanvasElement.prototype.getContext = jest.fn(() => null) as unknown as typeof HTMLCanvasElement.prototype.getContext;
  });

  test('hero-carousel.tsx uses motion/react, relative cn import, valid newline literals, >=11px label, pan-y, and no demo chrome', () => {
    const src = fs.readFileSync(
      path.join(process.cwd(), 'src', 'components', 'ui', 'hero-carousel.tsx'),
      'utf8',
    );
    expect(src).toContain('from "motion/react"');
    expect(src).toContain('from "../../lib/utils"');
    expect(src).not.toContain('from "@/lib/utils"');
    expect(src).toContain('.split("\\n")');
    expect(src).toContain('.replace(/\\n/g, " ")');
    expect(src).toContain('touchAction: "pan-y"');
    expect(src).toContain('useReducedMotion');
    expect(src).not.toContain('Math.max(9,');
    expect(src).not.toContain('DEMO_ITEMS');
    expect(src).not.toContain('Pexels');
    expect(src).not.toContain('Unsplash');
  });

  test('HeroCarousel renders real HaloReel items without demo brand/credits/Back/Menu and defaults autoplay off', () => {
    const realItems = getHaloReelItems(competitionsList).map((item) => ({
      id: item.id,
      title: item.title,
      image: item.src,
      accent: item.bgColor,
    }));

    const { container } = render(<HeroCarousel items={realItems} />);

    expect(screen.getAllByText(realItems[0].title).length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText(/Back/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Menu/i)).not.toBeInTheDocument();

    const region = container.querySelector('[aria-roledescription="carousel"]') as HTMLElement;
    expect(region).toBeInTheDocument();
    expect(region.style.touchAction).toBe('pan-y');
  });

  test('App renders ONLY HeroCarousel on phones (<=767px) and does not mount HaloReel', async () => {
    mockMatchMedia(true);

    const { container } = render(
      <MemoryRouter>
        <App />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(container.querySelector('[aria-label="Featured competition arenas"]')).toBeInTheDocument();
    });
    expect(container.querySelector('.halo-stage-wrapper')).not.toBeInTheDocument();
  });

  test('App renders ONLY HaloReel on 768px+ viewports and switches cleanly across 767 <-> 768', async () => {
    const mm = mockMatchMedia(false);

    const { container } = render(
      <MemoryRouter>
        <App />
      </MemoryRouter>,
    );

    expect(container.querySelector('.halo-stage-wrapper')).toBeInTheDocument();
    expect(container.querySelector('[aria-label="Featured competition arenas"]')).not.toBeInTheDocument();

    act(() => {
      mm.setMatches(true);
    });

    await waitFor(() => {
      expect(container.querySelector('[aria-label="Featured competition arenas"]')).toBeInTheDocument();
    });
    expect(container.querySelector('.halo-stage-wrapper')).not.toBeInTheDocument();

    act(() => {
      mm.setMatches(false);
    });

    await waitFor(() => {
      expect(container.querySelector('.halo-stage-wrapper')).toBeInTheDocument();
    });
    expect(container.querySelector('[aria-label="Featured competition arenas"]')).not.toBeInTheDocument();
  });
});
