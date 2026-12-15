import React from 'react';
import '@testing-library/jest-dom';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import * as AuthContext from '../context/AuthContext';
import * as supabaseClientModule from '../lib/supabaseClient';
import { competitionsList } from '../content/events';
import Register from './Register';

jest.mock('../lib/supabaseClient', () => {
  const actual = jest.requireActual('../lib/supabaseClient');
  const createChain = (resolved) => {
    const chain = {
      select: jest.fn(() => chain),
      eq: jest.fn(() => chain),
      order: jest.fn(() => chain),
      maybeSingle: jest.fn(() => Promise.resolve(resolved)),
      update: jest.fn(() => chain),
      then: (onFulfilled, onRejected) => Promise.resolve(resolved).then(onFulfilled, onRejected),
    };
    return chain;
  };
  let mockClient = {
    auth: {},
    from: jest.fn(() => createChain({ data: [], error: null })),
  };
  let mockConfigured = true;
  return {
    __esModule: true,
    ...actual,
    get isSupabaseConfigured() {
      return mockConfigured;
    },
    get supabase() {
      return mockClient;
    },
    __setMockSupabase: (next) => {
      mockClient = next;
      mockConfigured = Boolean(next);
    },
  };
});

jest.mock('framer-motion', () => {
  const mockReact = require('react');
  const stripMotionProps = ({ initial, animate, exit, transition, variants, ...rest }) => rest;
  const cache = {};
  return {
    __esModule: true,
    AnimatePresence: ({ children }) => mockReact.createElement(mockReact.Fragment, null, children),
    motion: new Proxy(
      {},
      {
        get: (_, tag) => {
          if (!cache[tag]) {
            cache[tag] = ({ children, ...props }) =>
              mockReact.createElement(tag, stripMotionProps(props), children);
          }
          return cache[tag];
        },
      },
    ),
  };
});

jest.mock('../components/ui/themed-gravity-stars', () => ({
  ThemedGravityStars: ({ children }) => <div>{children}</div>,
}));

jest.mock('../components/Title_Jumbotron', () => () => <div />);
jest.mock('../components/RulebookPdfModal', () => () => null);
jest.mock('../components/ui/PaymentScreenshotField', () => {
  return {
    __esModule: true,
    default: function MockPaymentScreenshotField({ onCompressingChange }) {
      return (
        <div>
          <button type="button" onClick={() => onCompressingChange?.(true)}>
            Start Compress
          </button>
          <button type="button" onClick={() => onCompressingChange?.(false)}>
            End Compress
          </button>
        </div>
      );
    },
    uploadPaymentScreenshot: jest.fn(),
  };
});

const completeProfile = {
  id: 'user-1',
  email: 'student@example.com',
  full_name: 'Sujal Kumar',
  roll_number: '24103123001',
  phone: '9876543210',
  college: 'Bhagalpur College of Engineering (BCE), Bhagalpur',
  branch: 'CSE',
  year_of_study: '3rd Year',
  tshirt_size: 'L',
  is_active: true,
  has_paid_first_pass: false,
  role: 'participant',
};

describe('Phase 2(c): Register data correctness & error recovery', () => {
  beforeEach(() => {
    const createChain = (resolved) => {
      const chain = {
        select: () => chain,
        eq: () => chain,
        order: () => chain,
        maybeSingle: () => Promise.resolve(resolved),
        update: () => chain,
        then: (onFulfilled, onRejected) => Promise.resolve(resolved).then(onFulfilled, onRejected),
      };
      return chain;
    };
    supabaseClientModule.__setMockSupabase({
      auth: {},
      from: () => createChain({ data: [], error: null }),
    });
    jest.spyOn(supabaseClientModule, 'fetchPublicCompetitionsCatalog').mockResolvedValue({ data: [], error: null });
  });

  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  test('get-my-registrations failure shows Retry and reloads pass/draft state on success', async () => {
    jest.spyOn(AuthContext, 'useAuth').mockReturnValue({
      configured: true,
      session: { user: { id: 'user-1', email: 'student@example.com' } },
      profile: completeProfile,
      refreshProfile: jest.fn().mockResolvedValue(completeProfile),
      registrationOpen: true,
      signupOpen: true,
      signinOpen: true,
      registrationStatusLoading: false,
      registrationStatusError: null,
    });

    const callSpy = jest
      .spyOn(supabaseClientModule, 'callEdgeFunction')
      .mockRejectedValueOnce(new Error('Could not load existing passes'))
      .mockResolvedValueOnce({
        registrations: [],
        joined_registrations: [],
        payment_details: { configured: true, bank_name: 'SBI', account_number: '123', ifsc_code: 'SBIN0001' },
      });

    render(
      <MemoryRouter>
        <Register />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/Could not load existing passes|existing passes/i);
    });
    const retryBtn = screen.getByRole('button', { name: /Retry/i });
    fireEvent.click(retryBtn);

    await waitFor(() => {
      expect(screen.queryByText(/Could not load existing passes/i)).not.toBeInTheDocument();
    });
    expect(callSpy).toHaveBeenCalledTimes(2);
  });

  test('profile refresh failure after save surfaces error + Retry without clearing setup step', async () => {
    const refreshMock = jest
      .fn()
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(completeProfile);

    jest.spyOn(AuthContext, 'useAuth').mockReturnValue({
      configured: true,
      session: { user: { id: 'user-1', email: 'student@example.com' } },
      profile: { ...completeProfile, full_name: '' },
      refreshProfile: refreshMock,
      registrationOpen: true,
      signupOpen: true,
      signinOpen: true,
      registrationStatusLoading: false,
      registrationStatusError: null,
    });

    const profileChain = {
      select: () => profileChain,
      eq: () => profileChain,
      update: () => profileChain,
      maybeSingle: () => Promise.resolve({ data: null, error: null }),
      then: (cb, eb) => Promise.resolve({ data: null, error: null }).then(cb, eb),
    };
    const defaultChain = {
      select: () => defaultChain,
      eq: () => defaultChain,
      order: () => defaultChain,
      maybeSingle: () => Promise.resolve({ data: null, error: null }),
      then: (cb) => Promise.resolve({ data: [], error: null }).then(cb),
    };
    supabaseClientModule.__setMockSupabase({
      auth: {},
      from: (table) => (table === 'profiles' ? profileChain : defaultChain),
    });

    jest.spyOn(supabaseClientModule, 'callEdgeFunction').mockResolvedValue({
      registrations: [],
      joined_registrations: [],
      payment_details: null,
    });

    render(
      <MemoryRouter>
        <Register />
      </MemoryRouter>,
    );

    fireEvent.change(screen.getByLabelText(/Full Name \*/i), { target: { value: 'Sujal Kumar' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Profile & Continue/i }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/reload|refresh/i);
    });
    expect(screen.getByRole('button', { name: /Retry/i })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Retry/i }));

    await waitFor(() => {
      expect(refreshMock).toHaveBeenCalledTimes(2);
    });
  });

  test('team name check error blocks Step 2 advance, provides Retry, and UTR compression disables Submit UTR', async () => {
    jest.spyOn(AuthContext, 'useAuth').mockReturnValue({
      configured: true,
      session: { user: { id: 'user-1', email: 'student@example.com' } },
      profile: completeProfile,
      refreshProfile: jest.fn().mockResolvedValue(completeProfile),
      registrationOpen: true,
      signupOpen: true,
      signinOpen: true,
      registrationStatusLoading: false,
      registrationStatusError: null,
    });

    jest.spyOn(supabaseClientModule, 'callEdgeFunction').mockImplementation(async (fn) => {
      if (fn === 'get-my-registrations') {
        return {
          registrations: [],
          joined_registrations: [],
          payment_details: { configured: true, bank_name: 'SBI', account_number: '123456', ifsc_code: 'SBIN0000123' },
        };
      }
      if (fn === 'create-registration') {
        return {
          registration: { id: 'reg-1', pass_code: 'TR27-TEST', team_name: 'Byte Squad', status: 'PENDING_PAYMENT', computed_total_inr: 250 },
          payment_details: { configured: true, bank_name: 'SBI', account_number: '123456', ifsc_code: 'SBIN0000123' },
        };
      }
      return {};
    });

    const nameCheckSpy = jest
      .spyOn(supabaseClientModule, 'checkTeamNameAvailability')
      .mockRejectedValueOnce(new Error('Name check network failure'))
      .mockResolvedValue({ available: true, conflicting_competition_ids: [] });

    const arenaId = competitionsList[0]?.id || 'the-limited-ai-hackathon';
    render(
      <MemoryRouter initialEntries={[`/register?arena=${arenaId}`]}>
        <Register />
      </MemoryRouter>,
    );

    // Step 0 -> Step 1
    const nextBtnStep0 = await screen.findByRole('button', { name: /Next/i });
    fireEvent.click(nextBtnStep0);

    // Enter team name in Step 2 (primary arena already selected via URL param)
    const teamInput = await screen.findByLabelText(/Team Name \*/i);
    fireEvent.change(teamInput, { target: { value: 'Byte Squad' } });

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/Unable to verify|Name check|Retry/i);
    });
    expect(nameCheckSpy).toHaveBeenCalledTimes(1);

    const nextBtnStep1 = screen.getByRole('button', { name: /Next/i });
    expect(nextBtnStep1).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: /Retry/i }));
    await waitFor(() => {
      expect(screen.getByText(/Available in/i)).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: /Next/i })).toBeEnabled();

    // Advance Step 1 -> Step 2 (Stay) -> Step 3 (Review) -> Payment Modal
    fireEvent.click(screen.getByRole('button', { name: /Next/i }));
    fireEvent.click(await screen.findByRole('button', { name: /Next/i }));
    fireEvent.click(await screen.findByRole('button', { name: /Proceed to Payment Gateway/i }));

    const submitUtrBtn = await screen.findByRole('button', { name: /Submit UTR for Verification/i });
    expect(submitUtrBtn).toBeEnabled();

    fireEvent.click(screen.getByRole('button', { name: /Start Compress/i }));
    expect(screen.getByRole('button', { name: /Compressing Screenshot|Submit UTR for Verification/i })).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: /End Compress/i }));
    expect(screen.getByRole('button', { name: /Submit UTR for Verification/i })).toBeEnabled();
  });
});
