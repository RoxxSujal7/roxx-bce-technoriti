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
  let errorSpy;
  let warnSpy;

  beforeEach(() => {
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
  });

  test('About renders the same leadership people from teams.jsx', () => {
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
    const closeBtn = screen.getByRole('button', { name: /Close message/i });
    await waitFor(() => expect(closeBtn).toHaveFocus());

    // Shift+Tab from dialog panel stays trapped on closeBtn
    act(() => {
      dialog.focus();
    });
    fireEvent.keyDown(dialog, { key: 'Tab', shiftKey: true });
    expect(closeBtn).toHaveFocus();

    fireEvent.keyDown(dialog, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(rootEl.inert).toBe(false);
    expect(rootEl).not.toHaveAttribute('aria-hidden');
    expect(readBtn).toHaveFocus();
  });
});
