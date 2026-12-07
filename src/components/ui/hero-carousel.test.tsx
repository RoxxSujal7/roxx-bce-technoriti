import React from 'react';
import '@testing-library/jest-dom';
import { render, screen, fireEvent, act } from '@testing-library/react';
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
    mql,
    setMatches(next: boolean) {
      current = next;
      const evt = { matches: next, media: '(max-width: 767px)' } as MediaQueryListEvent;
      listeners.forEach((cb) => cb(evt));
    },
  };
}

describe('HeroCarousel & Homepage phone-only replacement', () => {
  const origMatchMedia = window.matchMedia;
  const origGetContext = HTMLCanvasElement.prototype.getContext;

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

  afterEach(() => {
    jest.useRealTimers();
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      configurable: true,
      value: origMatchMedia,
    });
  });

  afterAll(() => {
    HTMLCanvasElement.prototype.getContext = origGetContext;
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

    render(<HeroCarousel items={realItems} />);

    expect(screen.getAllByText(realItems[0].title).length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText(/Back/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Menu/i)).not.toBeInTheDocument();

    const region = screen.getByRole('region', { name: 'Featured competition arenas' });
    expect(region).toBeInTheDocument();
    expect(region.style.touchAction).toBe('pan-y');
  });

  test('HeroCarousel supports thumbnail click, Arrow/Home/End keyboard nav, autoplay off by default, vertical wheel pass-through, and safe href validation', () => {
    jest.useFakeTimers();
    const blockedUrl = ['java', 'script:alert(1)'].join('');
    const realItems = getHaloReelItems(competitionsList).slice(0, 4).map((item, idx) => ({
      id: item.id,
      title: item.title,
      image: item.src,
      subtitle: item.subtitle,
      alt: item.alt,
      accent: item.bgColor,
      href: idx === 0 ? '#/events' : idx === 1 ? blockedUrl : undefined,
    }));
    const onActiveChange = jest.fn();

    render(<HeroCarousel items={realItems} onActiveChange={onActiveChange} />);

    const region = screen.getByRole('region', { name: 'Featured competition arenas' });
    expect(screen.getByText('01 / 04')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /View Arena/i })).toHaveAttribute('href', '#/events');

    act(() => {
      jest.advanceTimersByTime(6000);
    });
    expect(screen.getByText('01 / 04')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: `Select ${realItems[1].title}` }));
    expect(screen.getByText('02 / 04')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /View Arena/i })).not.toBeInTheDocument();
    expect(onActiveChange).toHaveBeenLastCalledWith(realItems[1], 1);

    fireEvent.keyDown(region, { key: 'ArrowRight' });
    expect(screen.getByText('03 / 04')).toBeInTheDocument();
    fireEvent.keyDown(region, { key: 'End' });
    expect(screen.getByText('04 / 04')).toBeInTheDocument();
    fireEvent.keyDown(region, { key: 'ArrowRight' });
    expect(screen.getByText('04 / 04')).toBeInTheDocument();
    fireEvent.keyDown(region, { key: 'Home' });
    expect(screen.getByText('01 / 04')).toBeInTheDocument();
    fireEvent.keyDown(region, { key: 'ArrowLeft' });
    expect(screen.getByText('01 / 04')).toBeInTheDocument();

    const verticalWheel = new WheelEvent('wheel', { deltaY: 120, deltaX: 0, bubbles: true, cancelable: true });
    act(() => {
      region.dispatchEvent(verticalWheel);
    });
    expect(verticalWheel.defaultPrevented).toBe(false);
    expect(screen.getByText('01 / 04')).toBeInTheDocument();

    const horizWheel = new WheelEvent('wheel', { deltaX: 50, deltaY: 0, bubbles: true, cancelable: true });
    act(() => {
      region.dispatchEvent(horizWheel);
    });
    expect(horizWheel.defaultPrevented).toBe(true);
    expect(screen.getByText('02 / 04')).toBeInTheDocument();
  });

  test('HeroCarousel supports horizontal pointer swipe on image area without double-counting rail swipes, and vertical swipe does not change slide', () => {
    const items = getHaloReelItems(competitionsList).slice(0, 4).map((item) => ({
      id: item.id,
      title: item.title,
      image: item.src,
      accent: item.bgColor,
    }));

    render(<HeroCarousel items={items} />);
    const region = screen.getByRole('region', { name: 'Featured competition arenas' });
    const heading = screen.getByRole('heading', { level: 3 });

    expect(screen.getByText('01 / 04')).toBeInTheDocument();

    // Horizontal swipe left on large image/title area -> advances 1 slide
    act(() => {
      heading.dispatchEvent(new MouseEvent('pointerdown', { clientX: 250, clientY: 200, bubbles: true }));
      region.dispatchEvent(new MouseEvent('pointerup', { clientX: 130, clientY: 205, bubbles: true }));
    });
    expect(screen.getByText('02 / 04')).toBeInTheDocument();

    // Vertical swipe on large image/title area -> does NOT change slide
    act(() => {
      heading.dispatchEvent(new MouseEvent('pointerdown', { clientX: 200, clientY: 300, bubbles: true }));
      region.dispatchEvent(new MouseEvent('pointerup', { clientX: 205, clientY: 160, bubbles: true }));
    });
    expect(screen.getByText('02 / 04')).toBeInTheDocument();

    // Fast tap jitter (< 16px) on image area -> does NOT change slide
    act(() => {
      heading.dispatchEvent(new MouseEvent('pointerdown', { clientX: 200, clientY: 200, bubbles: true }));
      region.dispatchEvent(new MouseEvent('pointerup', { clientX: 194, clientY: 200, bubbles: true }));
    });
    expect(screen.getByText('02 / 04')).toBeInTheDocument();

    // Pointer swipe starting on thumbnail button -> ignored by stage swipe handler (no double count)
    const thumbBtn = screen.getByRole('button', { name: `Select ${items[1].title}` });
    act(() => {
      thumbBtn.dispatchEvent(new MouseEvent('pointerdown', { clientX: 250, clientY: 600, bubbles: true }));
      region.dispatchEvent(new MouseEvent('pointerup', { clientX: 120, clientY: 600, bubbles: true }));
    });
    expect(screen.getByText('02 / 04')).toBeInTheDocument();
  });

  test('HeroCarousel returns null on empty items and supports autoplay={true}', () => {
    jest.useFakeTimers();
    render(<HeroCarousel items={[]} />);
    expect(screen.queryByRole('region', { name: 'Featured competition arenas' })).not.toBeInTheDocument();

    const items = getHaloReelItems(competitionsList).slice(0, 2).map((item) => ({
      id: item.id,
      title: item.title,
      image: item.src,
      accent: item.bgColor,
    }));
    render(<HeroCarousel items={items} autoplay autoplayInterval={1000} />);
    expect(screen.getByText('01 / 02')).toBeInTheDocument();
    act(() => {
      jest.advanceTimersByTime(1100);
    });
    expect(screen.getByText('02 / 02')).toBeInTheDocument();
  });

  test('App hides HaloReel & legacy mobile title on phones and cleans up matchMedia', async () => {
    const mm = mockMatchMedia(true);

    const { unmount } = render(
      <MemoryRouter>
        <App />
      </MemoryRouter>,
    );

    expect(
      await screen.findByRole('region', { name: 'Featured competition arenas' }, { timeout: 5000 }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Image carousel' })).not.toBeInTheDocument();
    expect(screen.queryByText(/26 TECHNICAL ARENAS/i)).not.toBeInTheDocument();

    unmount();
    expect(mm.mql.removeEventListener).toHaveBeenCalled();
  }, 15000);

  test('App renders ONLY HaloReel on 768px+ viewports and switches cleanly across 767 <-> 768', async () => {
    const mm = mockMatchMedia(false);

    render(
      <MemoryRouter>
        <App />
      </MemoryRouter>,
    );

    expect(screen.getByRole('region', { name: 'Image carousel' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Featured competition arenas' })).not.toBeInTheDocument();

    act(() => {
      mm.setMatches(true);
    });

    expect(
      await screen.findByRole('region', { name: 'Featured competition arenas' }, { timeout: 5000 }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Image carousel' })).not.toBeInTheDocument();

    act(() => {
      mm.setMatches(false);
    });

    expect(
      await screen.findByRole('region', { name: 'Image carousel' }, { timeout: 5000 }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Featured competition arenas' })).not.toBeInTheDocument();
  }, 15000);
});
