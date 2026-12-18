import React from 'react';
import '@testing-library/jest-dom';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import * as AuthContext from '../context/AuthContext';
import * as supabaseClientModule from '../lib/supabaseClient';
import Dashboard from './Dashboard';

jest.mock('../lib/supabaseClient', () => {
  const actual = jest.requireActual('../lib/supabaseClient');
  let mockClient = { auth: {}, from: () => ({}) };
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
jest.mock('../components/EntryPassPrintModal', () => () => null);
jest.mock('../components/RegistrationDetailsPanel', () => ({
  __esModule: true,
  default: () => null,
  buildPassDisplayData: () => ({}),
}));
jest.mock('../components/ui/PaymentScreenshotField', () => ({
  __esModule: true,
  default: function MockPaymentScreenshotField({ onCompressingChange }) {
    return (
      <div>
        <button type="button" onClick={() => onCompressingChange?.(true)}>
          Start Dash Compress
        </button>
        <button type="button" onClick={() => onCompressingChange?.(false)}>
          End Dash Compress
        </button>
      </div>
    );
  },
  uploadPaymentScreenshot: jest.fn(),
  validateScreenshotFile: jest.fn(),
}));

const activeAuth = {
  configured: true,
  loading: false,
  session: { user: { id: 'user-1', email: 'student@example.com' } },
  profile: {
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
  },
  profileLoadError: false,
  mfaLoadError: false,
  hasPassword: true,
  registrationOpen: true,
  registrationStatusLoading: false,
  registrationStatusError: null,
  refreshPasswordStatus: jest.fn(),
  refreshProfile: jest.fn(),
  refreshRegistrationStatus: jest.fn(),
  signOut: jest.fn(),
};

describe('Phase 2(d): Dashboard offline vs empty & edit/join error recovery', () => {
  beforeEach(() => {
    const createChain = (resolved) => {
      const chain = {
        select: () => chain,
        eq: () => chain,
        order: () => chain,
        maybeSingle: () => Promise.resolve(resolved),
        then: (onFulfilled, onRejected) => Promise.resolve(resolved).then(onFulfilled, onRejected),
      };
      return chain;
    };
    supabaseClientModule.__setMockSupabase({
      auth: {},
      from: () => createChain({ data: [], error: null }),
    });
    jest.spyOn(supabaseClientModule, 'fetchPublicCompetitionsCatalog').mockResolvedValue({ data: [], error: null });
    jest.spyOn(AuthContext, 'useAuth').mockReturnValue({ ...activeAuth });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('Dashboard offline error suppresses false "not registered" empty state and Retry reloads registrations', async () => {
    const callSpy = jest
      .spyOn(supabaseClientModule, 'callEdgeFunction')
      .mockRejectedValueOnce(new Error('Network offline'))
      .mockResolvedValueOnce({
        registrations: [],
        joined_registrations: [],
        payment_details: null,
      });

    render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <Dashboard />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getAllByText(/Network offline/i).length).toBeGreaterThan(0);
    });
    expect(screen.queryByText(/You have not registered for any arenas yet/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Register Now/i })).not.toBeInTheDocument();

    const retryButtons = screen.getAllByRole('button', { name: /Retry/i });
    fireEvent.click(retryButtons[0]);

    await waitFor(() => {
      expect(screen.getByText(/You have not registered for any arenas yet/i)).toBeInTheDocument();
    });
    expect(callSpy).toHaveBeenCalledTimes(2);
  });

  test('isEditPage separates load error (with Retry) from true Registration Not Found', async () => {
    const callSpy = jest
      .spyOn(supabaseClientModule, 'callEdgeFunction')
      .mockRejectedValueOnce(new Error('Server timed out'))
      .mockResolvedValueOnce({
        registrations: [],
        joined_registrations: [],
        payment_details: null,
      });

    render(
      <MemoryRouter initialEntries={['/dashboard/edit/reg-missing']}>
        <Routes>
          <Route path="/dashboard/edit/:id" element={<Dashboard />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText(/Unable to Load Registration/i)).toBeInTheDocument();
    });
    expect(screen.queryByText(/Registration Not Found/i)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Retry/i }));
    await waitFor(() => {
      expect(screen.getByText(/Registration Not Found/i)).toBeInTheDocument();
    });
    expect(callSpy).toHaveBeenCalledTimes(2);
  });

  test('joinPreview error never renders misleading fallback "Code ready" CTA and supports Retry', async () => {
    let previewCalls = 0;
    jest.spyOn(supabaseClientModule, 'callEdgeFunction').mockImplementation(async (fn, opts) => {
      if (fn === 'get-my-registrations') {
        return { registrations: [], joined_registrations: [], payment_details: null };
      }
      if (fn === 'join-registration' && opts?.body?.action === 'preview') {
        previewCalls += 1;
        if (previewCalls === 1) {
          throw new Error('Preview lookup failed');
        }
        return {
          matches: [
            {
              registration_id: 'reg-join-1',
              pass_code: 'TR27-JOIN999',
              team_name: 'Found Team',
              competition_id: 'hackathon',
              team_size: 4,
              seats_filled: 1,
              seats_left: 3,
              fee_inr: 250,
            },
          ],
        };
      }
      return {};
    });

    render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <Dashboard />
      </MemoryRouter>,
    );

    const codeInput = await screen.findByLabelText(/Team invite code/i);
    fireEvent.change(codeInput, { target: { value: 'TR27-JOIN999' } });

    await waitFor(() => {
      expect(screen.getByText(/Preview lookup failed/i)).toBeInTheDocument();
    });
    expect(screen.queryByText(/Code ready:/i)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Retry/i }));
    await waitFor(() => {
      expect(screen.getByText(/Found Team/i)).toBeInTheDocument();
    });
  });

  test('edit page blocks Save Changes on name-check error with Retry, and UTR modal disables Submit while compressing', async () => {
    const sampleReg = {
      id: 'reg-1',
      pass_code: 'TR27-EDIT1',
      status: 'PENDING_PAYMENT',
      full_name: 'Sujal Kumar',
      roll_number: '24103123001',
      phone: '9876543210',
      college: 'Bhagalpur College of Engineering (BCE), Bhagalpur',
      branch: 'CSE',
      year_of_study: '3rd Year',
      team_name: 'Alpha Squad',
      primary_arena_id: 'the-limited-ai-hackathon',
      team_size: 4,
      additional_arena_ids: [],
      accommodation_id: 'none',
      accommodation_days: 1,
      computed_total_inr: 250,
      payments: [],
    };

    jest.spyOn(supabaseClientModule, 'callEdgeFunction').mockResolvedValue({
      registrations: [sampleReg],
      joined_registrations: [],
      payment_details: { configured: true, bank_name: 'SBI', account_number: '123456', ifsc_code: 'SBIN0000123' },
    });

    jest
      .spyOn(supabaseClientModule, 'checkTeamNameAvailability')
      .mockRejectedValueOnce(new Error('Name verification timed out'))
      .mockResolvedValue({ available: true, conflicting_competition_ids: [] });

    const { unmount } = render(
      <MemoryRouter initialEntries={['/dashboard/edit/reg-1']}>
        <Routes>
          <Route path="/dashboard/edit/:id" element={<Dashboard />} />
        </Routes>
      </MemoryRouter>,
    );

    const teamNameInput = await screen.findByDisplayValue('Alpha Squad');
    fireEvent.change(teamNameInput, { target: { value: 'Beta Squad' } });

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/Name verification timed out/i);
    });
    expect(screen.getByRole('button', { name: /Save Changes/i })).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: /Retry/i }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Save Changes/i })).toBeEnabled();
    });
    unmount();

    // Now check UTR compression lock on Dashboard UTR modal
    render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <Dashboard />
      </MemoryRouter>,
    );

    const payBtn = await screen.findByRole('button', { name: /Pay & Submit UTR|Submit UTR/i });
    fireEvent.click(payBtn);

    const submitUtrBtn = await screen.findByRole('button', { name: /Submit UTR for Verification/i });
    expect(submitUtrBtn).toBeEnabled();

    fireEvent.click(screen.getByRole('button', { name: /Start Dash Compress/i }));
    expect(screen.getByRole('button', { name: /Compressing Screenshot|Submit UTR for Verification/i })).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: /End Dash Compress/i }));
    expect(screen.getByRole('button', { name: /Submit UTR for Verification/i })).toBeEnabled();
  });
});
