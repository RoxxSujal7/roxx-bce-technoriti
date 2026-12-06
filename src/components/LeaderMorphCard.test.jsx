import React from 'react';
import '@testing-library/jest-dom';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Team from '../screens/Team';
import About from '../screens/About';
import { leadershipSections, noticeAttribution } from '../content/teams';
import LeaderMorphCard from './LeaderMorphCard';

jest.mock('./ui/themed-gravity-stars', () => ({
  ThemedGravityStars: ({ children }) => <div>{children}</div>,
}));

jest.mock('./ui/gsap-card-flip', () => () => <div data-testid="gsap-flip" />);

jest.mock('./Title_Jumbotron', () => () => <div data-testid="jumbotron" />);

describe('LeaderMorphCard & Team/About integration', () => {
  const origMatchMedia = window.matchMedia;
  const origRO = window.ResizeObserver;
  const origPE = window.PointerEvent;
  let errorSpy;
  let warnSpy;

  beforeEach(() => {
    if (!window.PointerEvent) {
      class TestPointerEvent extends MouseEvent {
        constructor(type, params = {}) {
          super(type, params);
          this.pointerType = params.pointerType || 'mouse';
        }
      }
      window.PointerEvent = TestPointerEvent;
    }
    errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
    window.matchMedia = jest.fn().mockImplementation((query) => ({
      media: query,
      matches: false,
      addEventListener: jest.fn(),
      removeEventListener: jest.fn(),
    }));
    window.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  });

  afterEach(() => {
    expect(errorSpy).not.toHaveBeenCalled();
    expect(warnSpy).not.toHaveBeenCalled();
    errorSpy.mockRestore();
    warnSpy.mockRestore();
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      configurable: true,
      value: origMatchMedia,
    });
    window.ResizeObserver = origRO;
    window.PointerEvent = origPE;
  });

  test('Team renders every member from teams.jsx and keeps committee grids intact', () => {
    render(
      <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <Team />
      </MemoryRouter>,
    );

    const featuredIds = new Set(['patron', 'co-patrons', 'convenors']);
    leadershipSections
      .filter((sec) => featuredIds.has(sec.id))
      .forEach((sec) => {
        sec.members.forEach((m) => {
          expect(screen.getByRole('group', { name: new RegExp(m.name, 'i') })).toBeInTheDocument();
        });
      });

    leadershipSections
      .filter((sec) => !featuredIds.has(sec.id))
      .forEach((sec) => {
        sec.members.forEach((m) => {
          expect(screen.getAllByText(m.name).length).toBeGreaterThan(0);
        });
      });

    // Committee grids remain intact
    leadershipSections
      .filter((s) => s.tier === 'grid')
      .forEach((sec) => {
        expect(screen.getByText(sec.title)).toBeInTheDocument();
      });

    // Only one morph card stays open at a time on Team
    const patronCard = screen.getByRole('group', { name: /Dr\. Bimlesh Kumar/i });
    const coPatronCard = screen.getByRole('group', { name: /Prof\. Shashank Shekhar/i });
    fireEvent.pointerEnter(patronCard, { pointerType: 'mouse' });
    expect(patronCard).toHaveAttribute('data-open', 'true');
    fireEvent.pointerEnter(coPatronCard, { pointerType: 'mouse' });
    expect(coPatronCard).toHaveAttribute('data-open', 'true');
    expect(patronCard).toHaveAttribute('data-open', 'false');
  });

  test('About renders the same leadership people from teams.jsx and enforces single open card', () => {
    render(
      <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <About />
      </MemoryRouter>,
    );

    const featuredSections = leadershipSections.filter((s) =>
      ['patron', 'co-patrons', 'convenors'].includes(s.id),
    );
    featuredSections.forEach((sec) => {
      sec.members.forEach((m) => {
        expect(screen.getByRole('group', { name: new RegExp(m.name, 'i') })).toBeInTheDocument();
      });
    });

    const patronCard = screen.getByRole('group', { name: /Dr\. Bimlesh Kumar/i });
    const convenorCard = screen.getByRole('group', { name: /Dr\. Abhinav Kumar/i });
    fireEvent.pointerEnter(patronCard, { pointerType: 'mouse' });
    expect(patronCard).toHaveAttribute('data-open', 'true');
    fireEvent.pointerEnter(convenorCard, { pointerType: 'mouse' });
    expect(convenorCard).toHaveAttribute('data-open', 'true');
    expect(patronCard).toHaveAttribute('data-open', 'false');
  });

  test('hides Read Message button for members without caption and opens accessible dialog with focus trap for members with caption', async () => {
    const memberNoCaption = leadershipSections
      .find((s) => s.id === 'convenors')
      .members.find((m) => !m.caption);

    const { rerender } = render(
      <LeaderMorphCard
        member={memberNoCaption}
        roleTitle="Convenor & Co-Convenors"
        noticeAttribution={noticeAttribution}
      />,
    );

    expect(screen.queryByRole('button', { name: /Read Message/i })).not.toBeInTheDocument();

    const patron = leadershipSections.find((s) => s.id === 'patron').members[0];
    rerender(
      <div id="root" data-testid="app-root">
        <LeaderMorphCard
          member={patron}
          roleTitle="Patron"
          noticeAttribution={noticeAttribution}
        />
      </div>,
    );

    const rootEl = screen.getByTestId('app-root');
    const readBtn = screen.getByRole('button', { name: /Read Message/i });
    act(() => {
      readBtn.focus();
    });
    fireEvent.click(readBtn);

    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveTextContent(patron.caption);
    expect(rootEl.inert).toBe(true);
    expect(rootEl).toHaveAttribute('aria-hidden', 'true');
    expect(document.body.style.overflow).toBe('hidden');
    const closeBtn = screen.getByRole('button', { name: /Close message/i });
    await waitFor(() => expect(closeBtn).toHaveFocus());

    // Tab and Shift+Tab stay trapped inside dialog
    fireEvent.keyDown(dialog, { key: 'Tab' });
    expect(closeBtn).toHaveFocus();
    act(() => {
      dialog.focus();
    });
    fireEvent.keyDown(dialog, { key: 'Tab', shiftKey: true });
    expect(closeBtn).toHaveFocus();

    // Clicking close button closes dialog and restores body overflow + focus
    fireEvent.click(closeBtn);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(document.body.style.overflow).toBe('');
    expect(rootEl.inert).toBe(false);
    expect(rootEl).not.toHaveAttribute('aria-hidden');
    expect(readBtn).toHaveFocus();

    // Re-open and close via Escape
    fireEvent.click(readBtn);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
