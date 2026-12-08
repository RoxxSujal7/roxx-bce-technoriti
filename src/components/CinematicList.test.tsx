import React from 'react';
import '@testing-library/jest-dom';
import { render, screen, fireEvent, act } from '@testing-library/react';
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
    setMatches(next: boolean) {
      current = next;
      listeners.forEach((cb) => cb({ matches: next, media: '(max-width: 767px)' } as MediaQueryListEvent));
    },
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
  const origScrollIntoView = Element.prototype.scrollIntoView;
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
    if (origScrollIntoView === undefined) {
      delete (Element.prototype as unknown as Record<string, unknown>).scrollIntoView;
    } else {
      Element.prototype.scrollIntoView = origScrollIntoView;
    }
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
    expect(scss).toContain('.cinematic-faq-answer-wrapper');
  });

  test('On phones (<=767px), Events renders full details inline, supports second-tap close, cross-category switch, focus restoration without stealing, and reduced-motion scrollIntoView', () => {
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
    const roboticsTrigger = screen.getByRole('button', { name: /The RC Plane Challenge/i });
    expect(firstTrigger).toHaveAttribute('aria-expanded', 'false');

    // First tap opens inline details
    fireEvent.click(firstTrigger);
    expect(firstTrigger).toHaveAttribute('aria-expanded', 'true');
    expect(firstTrigger).toHaveAttribute('aria-controls');
    expect(scrollIntoViewMock).toHaveBeenCalledWith({ behavior: 'auto', block: 'start' });
    const firstCloseBtn = screen.getByRole('button', { name: /Close Details/i });
    expect(firstCloseBtn).toBeInTheDocument();

    // Focus inside inline detail, then switch to second row without focusing secondTrigger:
    // Row 1 must NOT steal focus back!
    firstCloseBtn.focus();
    fireEvent.click(secondTrigger);
    expect(firstTrigger).toHaveAttribute('aria-expanded', 'false');
    expect(firstTrigger).not.toHaveFocus();
    expect(secondTrigger).toHaveAttribute('aria-expanded', 'true');

    // Cross-category single-row open while secondTrigger is STILL expanded (and inline detail focused)
    expect(secondTrigger).toHaveAttribute('aria-expanded', 'true');
    const secondCloseBtn = screen.getByRole('button', { name: /Close Details/i });
    secondCloseBtn.focus();
    fireEvent.click(roboticsTrigger);
    expect(secondTrigger).toHaveAttribute('aria-expanded', 'false');
    expect(secondTrigger).not.toHaveFocus();
    expect(roboticsTrigger).toHaveAttribute('aria-expanded', 'true');

    // Second-tap close on same row
    fireEvent.click(roboticsTrigger);
    expect(roboticsTrigger).toHaveAttribute('aria-expanded', 'false');
    expect(roboticsTrigger).not.toHaveAttribute('aria-controls');
    expect(screen.queryByRole('button', { name: /Close Details/i })).not.toBeInTheDocument();

    // Close Details restores focus to active trigger
    fireEvent.click(roboticsTrigger);
    const roboticsCloseBtn = screen.getByRole('button', { name: /Close Details/i });
    roboticsCloseBtn.focus();
    fireEvent.click(roboticsCloseBtn);
    expect(roboticsTrigger).toHaveAttribute('aria-expanded', 'false');
    expect(roboticsTrigger).not.toHaveAttribute('aria-controls');
    expect(roboticsTrigger).toHaveFocus();

    // Moving focus out of inline detail to search input clears focus restoration (even if blurred to body before collapse)
    fireEvent.click(firstTrigger);
    const closeAgain = screen.getByRole('button', { name: /Close Details/i });
    closeAgain.focus();
    const searchInput = screen.getByRole('textbox');
    searchInput.focus();
    searchInput.blur();
    fireEvent.click(firstTrigger);
    expect(firstTrigger).toHaveAttribute('aria-expanded', 'false');
    expect(firstTrigger).not.toHaveFocus();

    // Live matchMedia resize to 768px+ keeps inline details directly below tapped row
    act(() => {
      mql.setMatches(false);
    });
    const desktopRow = screen.getByRole('button', { name: /The RC Plane Challenge/i });
    fireEvent.click(desktopRow);
    expect(desktopRow).toHaveAttribute('aria-expanded', 'true');
    expect(desktopRow).toHaveAttribute('aria-controls');

    unmount();
    expect(mql.removeEventListener).toHaveBeenCalled();
  });

  test('On phones with default motion (no reduced motion), scrollIntoView uses smooth behavior', () => {
    mockPhoneMatchMedia(true, false);
    const scrollIntoViewMock = jest.fn();
    Element.prototype.scrollIntoView = scrollIntoViewMock;

    render(
      <MemoryRouter>
        <Events />
      </MemoryRouter>,
    );

    const firstTrigger = screen.getByRole('button', { name: /The Limited-AI Hackathon/i });
    fireEvent.click(firstTrigger);
    expect(scrollIntoViewMock).toHaveBeenCalledWith({ behavior: 'smooth', block: 'start' });
  });

  test('On 768px+ viewports, Events expands full details inline directly below the tapped row, supports second-tap/Close Details, and scrolls nearest', () => {
    mockPhoneMatchMedia(false);
    const scrollIntoViewMock = jest.fn();
    Element.prototype.scrollIntoView = scrollIntoViewMock;

    render(
      <MemoryRouter>
        <Events />
      </MemoryRouter>,
    );

    const firstTrigger = screen.getByRole('button', { name: /The Limited-AI Hackathon/i });
    const secondTrigger = screen.getByRole('button', { name: /Code Chaos/i });
    fireEvent.click(firstTrigger);
    expect(firstTrigger).toHaveAttribute('aria-expanded', 'true');
    const detailPanelId = firstTrigger.getAttribute('aria-controls') || '';
    expect(detailPanelId).not.toBe('');
    const detailPanel = document.getElementById(detailPanelId);
    expect(detailPanel).toBeInTheDocument();
    // Detail panel must sit strictly after firstTrigger and BEFORE secondTrigger in DOM order
    expect(
      firstTrigger.compareDocumentPosition(detailPanel!) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      detailPanel!.compareDocumentPosition(secondTrigger) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    expect(scrollIntoViewMock).toHaveBeenCalledWith({ behavior: 'smooth', block: 'nearest' });
    expect(screen.getAllByText(/Tap row again to close details/i).length).toBeGreaterThanOrEqual(1);

    // Desktop second-tap close
    fireEvent.click(firstTrigger);
    expect(firstTrigger).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('button', { name: /Close Details/i })).not.toBeInTheDocument();

    // Desktop Close Details button
    fireEvent.click(firstTrigger);
    const closeBtn = screen.getByRole('button', { name: /Close Details/i });
    expect(closeBtn).toBeInTheDocument();
    fireEvent.click(closeBtn);
    expect(firstTrigger).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('button', { name: /Close Details/i })).not.toBeInTheDocument();
  });

  test('FAQ mode (variant="faq") stays unchanged with single-row open and second-tap close', () => {
    render(
      <CinematicList
        variant="faq"
        items={[
          { id: '01', title: 'What is Technoriti?', location: 'General', answer: 'Annual tech fest.' },
          { id: '02', title: 'Where is BCE?', location: 'Venue', answer: 'Bhagalpur, Bihar.' },
        ]}
      />,
    );

    const faqBtn1 = screen.getByRole('button', { name: /What is Technoriti\?/i });
    const faqBtn2 = screen.getByRole('button', { name: /Where is BCE\?/i });
    const panel1Id = faqBtn1.getAttribute('aria-controls') || '';
    const panel2Id = faqBtn2.getAttribute('aria-controls') || '';
    expect(faqBtn1).toHaveAttribute('aria-expanded', 'false');
    expect(document.getElementById(panel1Id)).toHaveAttribute('aria-hidden', 'true');

    fireEvent.click(faqBtn1);
    expect(faqBtn1).toHaveAttribute('aria-expanded', 'true');
    expect(document.getElementById(panel1Id)).toHaveAttribute('aria-hidden', 'false');
    expect(screen.getByText('Annual tech fest.')).toBeInTheDocument();

    fireEvent.click(faqBtn2);
    expect(faqBtn1).toHaveAttribute('aria-expanded', 'false');
    expect(document.getElementById(panel1Id)).toHaveAttribute('aria-hidden', 'true');
    expect(faqBtn2).toHaveAttribute('aria-expanded', 'true');
    expect(document.getElementById(panel2Id)).toHaveAttribute('aria-hidden', 'false');
    expect(screen.getByText('Bhagalpur, Bihar.')).toBeInTheDocument();

    // Second-tap closes FAQ item
    fireEvent.click(faqBtn2);
    expect(faqBtn2).toHaveAttribute('aria-expanded', 'false');
    expect(document.getElementById(panel2Id)).toHaveAttribute('aria-hidden', 'true');
  });

  test('Uncontrolled CinematicList with renderExpandedDetail guards focus on row switch and restores on collapse', () => {
    render(
      <CinematicList
        items={[
          { id: '01', title: 'Event One', location: 'Cat A' },
          { id: '02', title: 'Event Two', location: 'Cat A' },
        ]}
        renderExpandedDetail={(item) => (
          <div>
            <button type="button">{`Action ${item.id}`}</button>
            <button type="button">{`Secondary ${item.id}`}</button>
          </div>
        )}
      />,
    );

    const trigger1 = screen.getByRole('button', { name: /Event One/i });
    const trigger2 = screen.getByRole('button', { name: /Event Two/i });

    // Open Row 1 and focus inside inline detail
    fireEvent.click(trigger1);
    const action1 = screen.getByRole('button', { name: 'Action 01' });
    action1.focus();

    // Switching to Row 2 while inline detail had focus must NOT steal focus back to Row 1
    fireEvent.click(trigger2);
    expect(trigger1).toHaveAttribute('aria-expanded', 'false');
    expect(trigger1).not.toHaveFocus();
    expect(trigger2).toHaveAttribute('aria-expanded', 'true');

    // Moving focus between two controls inside Row 2 inline detail preserves focus restoration intent
    const action2 = screen.getByRole('button', { name: 'Action 02' });
    const secondary2 = screen.getByRole('button', { name: 'Secondary 02' });
    action2.focus();
    secondary2.focus();
    fireEvent.click(trigger2);
    expect(trigger2).toHaveAttribute('aria-expanded', 'false');
    expect(trigger2).toHaveFocus();
  });
});
