import React from 'react';
import '@testing-library/jest-dom';
import { act, fireEvent, render, screen } from '@testing-library/react';
import ReadingMorphCard, {
  clamp01,
  inkCut,
  lead,
  lerp,
  ringOffset,
  seg,
  springStep,
} from './reading-morph-card';

describe('ReadingMorphCard pure helpers', () => {
  test('clamp01 clamps values to [0, 1]', () => {
    expect(clamp01(-0.5)).toBe(0);
    expect(clamp01(0.4)).toBe(0.4);
    expect(clamp01(1.8)).toBe(1);
  });

  test('lerp interpolates linearly', () => {
    expect(lerp(10, 20, 0)).toBe(10);
    expect(lerp(10, 20, 0.5)).toBe(15);
    expect(lerp(10, 20, 1)).toBe(20);
  });

  test('seg smoothsteps within [a, b]', () => {
    expect(seg(0.1, 0.2, 0.8)).toBe(0);
    expect(seg(0.5, 0.2, 0.8)).toBeCloseTo(0.5, 5);
    expect(seg(0.9, 0.2, 0.8)).toBe(1);
  });

  test('springStep moves toward target without overshoot', () => {
    const [nextX, nextV] = springStep(0, 0, 1, 6, 1 / 60);
    expect(nextX).toBeGreaterThan(0);
    expect(nextX).toBeLessThan(1);
    expect(nextV).toBeGreaterThan(0);
  });

  test('ringOffset computes shortest wrapped offset', () => {
    expect(ringOffset(0, 0, 4)).toBe(0);
    expect(ringOffset(3, 0, 4)).toBe(-1);
    expect(ringOffset(0, 3, 4)).toBe(1);
  });

  test('lead accelerates progress by power k', () => {
    expect(lead(0, 2)).toBe(0);
    expect(lead(0.5, 2)).toBe(0.75);
    expect(lead(1, 2)).toBe(1);
  });

  test('inkCut splits box height at frame boundary fb', () => {
    expect(inkCut(10, 20, 50)).toEqual([0, 20]);
    expect(inkCut(10, 20, 22)).toEqual([8, 12]);
    expect(inkCut(40, 20, 20)).toEqual([20, 0]);
  });
});

describe('ReadingMorphCard component interactions', () => {
  const origMatchMedia = window.matchMedia;
  const origRO = window.ResizeObserver;
  const origPE = window.PointerEvent;

  beforeEach(() => {
    if (!window.PointerEvent) {
      class TestPointerEvent extends MouseEvent {
        pointerType: string;
        constructor(type: string, params: PointerEventInit = {}) {
          super(type, params);
          this.pointerType = params.pointerType || 'mouse';
        }
      }
      window.PointerEvent = TestPointerEvent as unknown as typeof PointerEvent;
    }
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      configurable: true,
      value: jest.fn().mockImplementation((query: string) => ({
        media: query,
        matches: false,
        addEventListener: jest.fn(),
        removeEventListener: jest.fn(),
      })),
    });
    window.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    } as unknown as typeof ResizeObserver;
  });

  afterEach(() => {
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      configurable: true,
      value: origMatchMedia,
    });
    window.ResizeObserver = origRO;
    window.PointerEvent = origPE;
  });

  test('hides carousel arrows and dots when there is only one photo', () => {
    render(
      <ReadingMorphCard
        title="Dr. Bimlesh Kumar"
        author="Principal"
        synopsis="Sample message"
        scenes={[{ src: '/patron.webp', alt: 'Dr. Bimlesh Kumar' }]}
        resumeLabel="Read Message"
      />,
    );

    expect(screen.queryByRole('button', { name: /Previous scene/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Next scene/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Show scene/i })).not.toBeInTheDocument();
  });

  test('opens and closes on mouse hover, Escape, and tap without toggling on button click or scroll drag', () => {
    const onResume = jest.fn();
    render(
      <ReadingMorphCard
        title="Dr. Abhinav Kumar"
        author="Convenor"
        synopsis="Message"
        scenes={[{ src: '/a.webp', alt: 'Dr. Abhinav Kumar' }]}
        resumeLabel="Read Message"
        onResume={onResume}
      />,
    );

    const card = screen.getByRole('group', { name: /Dr\. Abhinav Kumar/i });
    const toggle = screen.getByRole('button', { name: /Dr\. Abhinav Kumar/i });
    expect(card).toHaveAttribute('data-open', 'false');
    expect(toggle).toHaveAttribute('aria-expanded', 'false');

    // Mouse hover opens & leaves closes
    fireEvent.pointerEnter(card, { pointerType: 'mouse' });
    expect(card).toHaveAttribute('data-open', 'true');
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    fireEvent.pointerLeave(card, { pointerType: 'mouse' });
    expect(card).toHaveAttribute('data-open', 'false');

    // Touch tap (or synthesized click) opens, button click calls onResume without closing card, Escape closes
    fireEvent.pointerDown(toggle, { pointerType: 'touch', clientX: 100, clientY: 100 });
    fireEvent.pointerUp(toggle, { pointerType: 'touch', clientX: 100, clientY: 100 });
    fireEvent.click(toggle);
    expect(card).toHaveAttribute('data-open', 'true');
    expect(toggle).toHaveAttribute('aria-expanded', 'true');

    const btn = screen.getByRole('button', { name: /Read Message/i });
    fireEvent.click(btn);
    expect(onResume).toHaveBeenCalledTimes(1);
    expect(card).toHaveAttribute('data-open', 'true');

    // Vertical scroll gesture (>10px) must not toggle
    fireEvent.pointerDown(toggle, { pointerType: 'touch', clientX: 100, clientY: 100 });
    fireEvent.pointerUp(toggle, { pointerType: 'touch', clientX: 100, clientY: 140 });
    fireEvent.click(toggle);
    expect(card).toHaveAttribute('data-open', 'true');

    // Escape from descendant button returns focus to toggle without re-opening
    act(() => {
      btn.focus();
    });
    fireEvent.keyDown(btn, { key: 'Escape' });
    expect(card).toHaveAttribute('data-open', 'false');
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(toggle).toHaveFocus();

    // Synthesized / keyboard click toggles card
    fireEvent.click(toggle);
    expect(card).toHaveAttribute('data-open', 'true');
    fireEvent.click(toggle);
    expect(card).toHaveAttribute('data-open', 'false');
  });

  test('hides multi-scene controls from tab order when closed and exposes them when open', () => {
    render(
      <ReadingMorphCard
        title="Multi Scene"
        author="Leader"
        synopsis="Desc"
        scenes={[
          { src: '/1.webp', alt: 'Scene 1' },
          { src: '/2.webp', alt: 'Scene 2' },
        ]}
        resumeLabel="Read Message"
      />,
    );

    const card = screen.getByRole('group', { name: /Multi Scene/i });
    const toggle = screen.getByRole('button', { name: /Multi Scene/i });
    const prevBtn = screen.getByLabelText(/Previous scene/i);
    expect(prevBtn).toHaveAttribute('tabindex', '-1');

    fireEvent.click(toggle);
    expect(card).toHaveAttribute('data-open', 'true');
    const openPrevBtn = screen.getByRole('button', { name: /Previous scene/i });
    expect(openPrevBtn).toHaveAttribute('tabindex', '0');
    expect(openPrevBtn).toBeEnabled();

    fireEvent.keyDown(card, { key: 'ArrowRight' });
    expect(screen.getByRole('button', { name: /Show scene 2 of 2/i })).toHaveAttribute(
      'aria-current',
      'true',
    );
    fireEvent.click(screen.getByRole('button', { name: /Previous scene/i }));
    expect(screen.getByRole('button', { name: /Show scene 1 of 2/i })).toHaveAttribute(
      'aria-current',
      'true',
    );
    fireEvent.click(screen.getByRole('button', { name: /Next scene/i }));
    expect(screen.getByRole('button', { name: /Show scene 2 of 2/i })).toHaveAttribute(
      'aria-current',
      'true',
    );
    fireEvent.keyDown(card, { key: 'ArrowLeft' });
    expect(screen.getByRole('button', { name: /Show scene 1 of 2/i })).toHaveAttribute(
      'aria-current',
      'true',
    );
  });

  test('supports controlled open/onOpenChange, outside pointerdown close, fontHref allowlist, and empty scenes initials fallback', () => {
    const onOpenChange = jest.fn();
    render(
      <div data-testid="card-host">
        <button type="button">Outside</button>
        <ReadingMorphCard
          title="Dr. Sample Leader"
          author="Role"
          synopsis="Msg"
          scenes={[]}
          open={true}
          onOpenChange={onOpenChange}
          fontHref="http://insecure.example.com/font.css"
          resumeLabel="Read Message"
        />
      </div>,
    );

    const card = screen.getByRole('group', { name: /Dr\. Sample Leader/i });
    const toggle = screen.getByRole('button', { name: /Dr\. Sample Leader/i });
    expect(card).toHaveAttribute('data-open', 'true');
    expect(screen.getByText('SL')).toBeInTheDocument();
    expect(screen.getByTestId('card-host')).not.toContainHTML(
      '<link rel="stylesheet" href="http://insecure.example.com/font.css" />',
    );

    // Touch tap / click on controlled open card requests close
    fireEvent.pointerDown(toggle, { pointerType: 'touch', clientX: 50, clientY: 50 });
    fireEvent.pointerUp(toggle, { pointerType: 'touch', clientX: 50, clientY: 50 });
    fireEvent.click(toggle);
    expect(onOpenChange).toHaveBeenCalledWith(false);

    // Outside pointerdown requests close
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Outside' }), { pointerType: 'touch' });
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  test('respects prefers-reduced-motion: reduce without crashing', () => {
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      configurable: true,
      value: jest.fn().mockImplementation((query: string) => ({
        media: query,
        matches: query === '(prefers-reduced-motion: reduce)',
        addEventListener: jest.fn(),
        removeEventListener: jest.fn(),
      })),
    });

    render(
      <ReadingMorphCard
        title="Prof. Shashank Shekhar"
        author="Co-Patron"
        synopsis="Academic rigor"
        scenes={[{ src: '/s.webp', alt: 'Prof. Shashank Shekhar' }]}
        resumeLabel="Read Message"
      />,
    );

    const card = screen.getByRole('group', { name: /Prof\. Shashank Shekhar/i });
    fireEvent.pointerEnter(card, { pointerType: 'mouse' });
    expect(card).toHaveAttribute('data-open', 'true');
  });
});
