import React from 'react';
import '@testing-library/jest-dom';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import fs from 'fs';
import path from 'path';
import Events from '../screens/Events';
import { CinematicList } from './CinematicList';

function mockPhoneMatchMedia(matchesPhone: boolean, reducedMotion = false) {
  const listeners = new Set<(e: MediaQueryListEvent) => void>();
  let current = matchesPhone;
  const mql = {
    media: '(max-width: 767px)',
    get matches() {
      return current;
    },
    onchange: null,
    addEventListener: jest.fn((_ev: string, cb: (e: MediaQueryListEvent) => void) => listeners.add(cb)),
    removeEventListener: jest.fn((_ev: string, cb: (e: MediaQueryListEvent) => void) => listeners.delete(cb)),
    addListener: jest.fn((cb: (e: MediaQueryListEvent) => void) => listeners.add(cb)),
    removeListener: jest.fn((cb: (e: MediaQueryListEvent) => void) => listeners.delete(cb)),
    dispatchEvent: jest.fn(),
  };

  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    configurable: true,
    value: jest.fn().mockImplementation((query: string) => {
      if (query === '(max-width: 767px)') return mql;
      return {
        media: query,
        matches: query === '(prefers-reduced-motion: reduce)' ? reducedMotion : false,
        onchange: null,
        addEventListener: jest.fn(),
        removeEventListener: jest.fn(),
        addListener: jest.fn(),
        removeListener: jest.fn(),
        dispatchEvent: jest.fn(),
      };
    }),
  });

  return mql;
}

describe('Mobile Events CinematicList optimisation (<=767px)', () => {
  const origMatchMedia = window.matchMedia;
  const origIO = window.IntersectionObserver;
  const origRO = window.ResizeObserver;
  const origGetContext = HTMLCanvasElement.prototype.getContext;

  beforeAll(() => {
    (window as unknown as Record<string, unknown>).IntersectionObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
    (window as unknown as Record<string, unknown>).ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
    HTMLCanvasElement.prototype.getContext = jest.fn(() => null) as unknown as typeof HTMLCanvasElement.prototype.getContext;
  });

  afterEach(() => {
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      configurable: true,
      value: origMatchMedia,
    });
  });

  afterAll(() => {
    window.IntersectionObserver = origIO;
    window.ResizeObserver = origRO;
    HTMLCanvasElement.prototype.getContext = origGetContext;
  });

  test('CinematicList.scss hides pills, hint, bg-layer and unpins 380px height on max-width: 767px', () => {
    const scss = fs.readFileSync(
      path.join(process.cwd(), 'src', 'components', 'CinematicList.scss'),
      'utf8',
    );
    expect(scss).toMatch(/@media\s*\(max-width:\s*767px\)/);
    expect(scss).toContain('.cinematic-bg-layer');
    expect(scss).toContain('.cinematic-expanded-footer');
    expect(scss).toContain('display: none !important;');
    expect(scss).toContain('height: auto;');
    expect(scss).toContain('scroll-margin-top:');
  });

  test('On phones (<=767px), Events renders full details inline inside the tapped row, switches rows, respects reduced motion, and cleans up matchMedia', () => {
    const mql = mockPhoneMatchMedia(true, true);
    const scrollIntoViewMock = jest.fn();
    Element.prototype.scrollIntoView = scrollIntoViewMock;

    const { unmount } = render(
      <MemoryRouter>
        <Events />
      </MemoryRouter>,
    );

    const firstTrigger = screen.getByRole('button', { name: /The Limited-AI Hackathon/i });
    const secondTrigger = screen.getByRole('button', { name: /Code Chaos/i });
    expect(firstTrigger).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(firstTrigger);
    expect(firstTrigger).toHaveAttribute('aria-expanded', 'true');
    expect(scrollIntoViewMock).toHaveBeenCalledWith({ behavior: 'auto', block: 'start' });
    expect(screen.getByRole('button', { name: /Close Details/i })).toBeInTheDocument();

    // Switching to second row closes first row (only one open at a time) without stealing focus
    fireEvent.click(secondTrigger);
    expect(firstTrigger).toHaveAttribute('aria-expanded', 'false');
    expect(firstTrigger).not.toHaveFocus();
    expect(secondTrigger).toHaveAttribute('aria-expanded', 'true');

    // Close Details button collapses the row and restores focus to trigger
    const closeBtn = screen.getByRole('button', { name: /Close Details/i });
    const controlsId = secondTrigger.getAttribute('aria-controls');
    expect(controlsId).toBeTruthy();

    closeBtn.focus();
    fireEvent.click(closeBtn);
    expect(secondTrigger).toHaveAttribute('aria-expanded', 'false');
    expect(secondTrigger).not.toHaveAttribute('aria-controls');
    expect(screen.queryByRole('button', { name: /Close Details/i })).not.toBeInTheDocument();
    expect(secondTrigger).toHaveFocus();

    unmount();
    expect(mql.removeEventListener).toHaveBeenCalled();
  });

  test('On 768px+ viewports, Events keeps the desktop drawer behavior and hint text unchanged', () => {
    mockPhoneMatchMedia(false);

    render(
      <MemoryRouter>
        <Events />
      </MemoryRouter>,
    );

    const firstTrigger = screen.getByRole('button', { name: /The Limited-AI Hackathon/i });
    fireEvent.click(firstTrigger);
    expect(firstTrigger).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getAllByText(/Select row to view full rules & registration/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByRole('button', { name: /Close Details/i })).toBeInTheDocument();
  });

  test('FAQ mode (variant="faq") stays unchanged', () => {
    render(
      <CinematicList
        variant="faq"
        items={[
          { id: '01', title: 'What is Technoriti?', answer: 'Annual tech fest.' },
        ]}
      />,
    );

    const faqBtn = screen.getByRole('button', { name: /What is Technoriti\?/i });
    expect(faqBtn).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(faqBtn);
    expect(faqBtn).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('Annual tech fest.')).toBeVisible();
  });
});
