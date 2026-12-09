import React from 'react';
import '@testing-library/jest-dom';
import { fireEvent, render, screen } from '@testing-library/react';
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

    const featuredIds = new Set(['patron', 'co-patrons', 'convenors', 'co-convenors']);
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
      ['patron', 'co-patrons', 'convenors', 'co-convenors'].includes(s.id),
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

  test('omits Read Message pill button while keeping compact sizing and morph synopsis reveal', () => {
    const patron = leadershipSections.find((s) => s.id === 'patron').members[0];
    render(
      <LeaderMorphCard
        member={patron}
        roleTitle="Patron"
        noticeAttribution={noticeAttribution}
      />,
    );

    expect(screen.queryByRole('button', { name: /Read Message/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/Read Message/i)).not.toBeInTheDocument();

    const card = screen.getByRole('group', { name: new RegExp(patron.name, 'i') });
    expect(card).toHaveStyle({ width: 'min(340px, 100%)', height: '400px' });
    fireEvent.pointerEnter(card, { pointerType: 'mouse' });
    expect(card).toHaveAttribute('data-open', 'true');
    expect(screen.getAllByText(patron.caption).length).toBeGreaterThan(0);
  });
});
