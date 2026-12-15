import React from 'react';
import '@testing-library/jest-dom';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import * as AuthContext from '../context/AuthContext';
import * as supabaseClientModule from '../lib/supabaseClient';
import Admin from './Admin';

jest.mock('../lib/supabaseClient', () => {
  const actual = jest.requireActual('../lib/supabaseClient');
  let mockClient = {
    auth: {},
    storage: { from: () => ({ uploadToSignedUrl: async () => ({ error: null }) }) },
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

const adminAuth = {
  configured: true,
  loading: false,
  session: { access_token: 'tok', user: { id: 'admin-1', email: 'admin@bce.edu' } },
  user: { id: 'admin-1', email: 'admin@bce.edu' },
  profile: { id: 'admin-1', role: 'super_admin', email: 'admin@bce.edu', full_name: 'Super Admin', is_active: true },
  profileLoadError: false,
  mfaLoadError: false,
  aal: { currentLevel: 'aal2', nextLevel: 'aal2' },
  mfaFactors: [{ id: 'f-1', factor_type: 'totp', status: 'verified' }],
  needsMfaChallenge: false,
  clearPasswordRecovery: jest.fn(),
  refreshProfile: jest.fn(),
  refreshMfaStatus: jest.fn(),
  signOut: jest.fn(),
};

describe('Phase 2(b): Admin pending pagination, legacy fallback, orphan upload retry & batch toggle', () => {
  beforeEach(() => {
    jest.spyOn(AuthContext, 'useAuth').mockReturnValue({ ...adminAuth });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('separate Payment Verification section paginates status=PENDING_VERIFICATION and legacy leaderAccomPayments paginates past 50 & surfaces errors', async () => {
    const callSpy = jest.spyOn(supabaseClientModule, 'callEdgeFunction').mockImplementation(async (fn, opts = {}) => {
      if (fn === 'get-admin-registrations') {
        const q = opts.query || {};
        if (q.status === 'PENDING_VERIFICATION') {
          if (Number(q.page) === 2) {
            return {
              registrations: [
                {
                  id: 'p-2',
                  pass_code: 'TR27-PEND002',
                  full_name: 'Neha Page Two',
                  primary_arena_id: 'hackathon',
                  computed_total_inr: 250,
                  status: 'PENDING_VERIFICATION',
                  payments: [{ id: 'pay-2', utr_number: '222233334444', status: 'PENDING_VERIFICATION' }],
                },
              ],
              leader_accommodation_payments: [],
              member_payments: [],
              pagination: { page: 2, limit: 20, total: 21, total_pages: 2 },
              summary: { pending_verification: 21 },
            };
          }
          // Page 1 omits leader_accommodation_payments to exercise legacy fallback pagination (> 1 page)
          return {
            registrations: [
              {
                id: 'p-1',
                pass_code: 'TR27-PEND001',
                full_name: 'Aman Page One',
                primary_arena_id: 'hackathon',
                computed_total_inr: 250,
                status: 'PENDING_VERIFICATION',
                payments: [{ id: 'pay-1', utr_number: '111122223333', status: 'PENDING_VERIFICATION' }],
              },
            ],
            member_payments: [],
            pagination: { page: 1, limit: 20, total: 21, total_pages: 2 },
            summary: { pending_verification: 21 },
          };
        }
        // Legacy fallback call with status: '' & limit: 50
        if (q.status === '' && Number(q.limit) === 50) {
          if (Number(q.page) === 1) {
            return {
              registrations: [],
              pagination: { page: 1, limit: 50, total: 60, total_pages: 2 },
            };
          }
          return {
            registrations: [
              {
                id: 'legacy-accom-55',
                pass_code: 'TR27-ACCOM55',
                full_name: 'Late Stay Leader',
                roll_number: '2410055',
                accommodation_payment_mode: 'individual',
                leader_accommodation_payment_status: 'submitted',
                leader_wants_stay: true,
                leader_wants_mess: false,
                leader_accommodation_fee_inr: 50,
                leader_accommodation_utr_number: '998877665544',
                profile: { email: 'stay55@bce.edu' },
              },
            ],
            pagination: { page: 2, limit: 50, total: 60, total_pages: 2 },
          };
        }
        return {
          registrations: [],
          member_payments: [],
          leader_accommodation_payments: [],
          pagination: { page: 1, limit: 20, total: 0, total_pages: 1 },
          summary: { pending_verification: 21 },
          analytics: { timezone: 'Asia/Kolkata', kpis: {}, trends: [], competitions_overview: [] },
          audit_logs: [],
        };
      }
      if (fn === 'manage-competitions') {
        return { competitions: [], accommodation_plans: [], pricing_settings: {} };
      }
      return {};
    });

    render(
      <MemoryRouter>
        <Admin />
      </MemoryRouter>,
    );

    const pendingNav = await screen.findByRole('button', { name: /Payment Verification/i });
    fireEvent.click(pendingNav);

    expect(await screen.findByText('TR27-PEND001')).toBeInTheDocument();
    // Row 55 from legacy page 2 must be fetched & visible in Stay & Mess Payments!
    expect(await screen.findByText('TR27-ACCOM55')).toBeInTheDocument();
    // Should not show misleading All Statuses dropdown on dedicated pending section
    expect(screen.queryByLabelText(/Filter by registration status/i)).not.toBeInTheDocument();

    // Also verify legacy leaderAccomPayments fallback error surfaces cleanly instead of silently returning []
    const nextPendingBtn = screen.getByRole('button', { name: /Next/i });
    fireEvent.click(nextPendingBtn);

    expect(await screen.findByText('TR27-PEND002')).toBeInTheDocument();
    expect(callSpy).toHaveBeenCalledWith(
      'get-admin-registrations',
      expect.objectContaining({
        query: expect.objectContaining({ status: 'PENDING_VERIFICATION', page: 2 }),
      }),
    );

    callSpy.mockImplementationOnce(async () => ({
      registrations: [
        {
          id: 'p-3',
          pass_code: 'TR27-PEND003',
          full_name: 'Legacy Error Case',
          primary_arena_id: 'hackathon',
          computed_total_inr: 250,
          status: 'PENDING_VERIFICATION',
        },
      ],
      member_payments: [],
      pagination: { page: 1, limit: 20, total: 1, total_pages: 1 },
    })).mockRejectedValueOnce(new Error('Legacy accom fallback failed'));

    fireEvent.click(screen.getByRole('button', { name: /^Prev$/i }));
    await waitFor(() => {
      expect(screen.getByText(/Legacy accom fallback failed/i)).toBeInTheDocument();
    });
  });

  test('handlePublishDocument reuses uploaded file on create_document retry without orphan re-upload', async () => {
    const uploadMock = jest.fn().mockResolvedValue({ error: null });
    supabaseClientModule.__setMockSupabase({
      auth: {},
      storage: { from: () => ({ uploadToSignedUrl: uploadMock }) },
    });

    let createAttempts = 0;
    const callSpy = jest.spyOn(supabaseClientModule, 'callEdgeFunction').mockImplementation(async (fn, opts = {}) => {
      if (fn === 'get-admin-registrations') {
        return { registrations: [], pagination: { page: 1, total: 0, total_pages: 1 }, summary: {}, audit_logs: [] };
      }
      if (fn === 'manage-competitions') {
        return { competitions: [], accommodation_plans: [], pricing_settings: {} };
      }
      if (fn === 'manage-documents') {
        if (opts.method === 'GET') return { documents: [] };
        if (opts.body?.action === 'prepare_upload') {
          return { path: 'notices/rulebook.pdf', token: 'tok-upload' };
        }
        if (opts.body?.action === 'create_document') {
          createAttempts += 1;
          if (createAttempts === 1) throw new Error('DB insert timed out');
          return { document: { id: 'doc-1' } };
        }
      }
      return {};
    });

    render(
      <MemoryRouter>
        <Admin />
      </MemoryRouter>,
    );

    fireEvent.click(await screen.findByRole('button', { name: /Notices & Downloads/i }));

    fireEvent.change(await screen.findByLabelText(/Title \/ Headline/i), { target: { value: 'Schedule Circular' } });
    const file = new File(['pdf-bytes'], 'schedule.pdf', { type: 'application/pdf' });
    fireEvent.change(screen.getByLabelText(/Attachment File/i), { target: { files: [file] } });

    fireEvent.click(screen.getByRole('button', { name: /Publish Notice \/ File/i }));

    await waitFor(() => {
      expect(screen.getByText(/DB insert timed out/i)).toBeInTheDocument();
    });
    expect(uploadMock).toHaveBeenCalledTimes(1);

    // Retry submit without changing file -> must reuse uploaded storageMeta and NOT re-upload!
    fireEvent.click(screen.getByRole('button', { name: /^Retry Publish$/i }));

    await waitFor(() => {
      expect(screen.getByText(/Published "Schedule Circular"/i)).toBeInTheDocument();
    });
    expect(uploadMock).toHaveBeenCalledTimes(1);
    expect(callSpy.mock.calls.filter(([f, o]) => f === 'manage-documents' && o?.body?.action === 'prepare_upload')).toHaveLength(1);
  });

  test('batch category toggle uses Promise.allSettled, refreshes state, and names failed events', async () => {
    const callSpy = jest.spyOn(supabaseClientModule, 'callEdgeFunction').mockImplementation(async (fn, opts = {}) => {
      if (fn === 'get-admin-registrations') {
        return { registrations: [], pagination: { page: 1, total: 0, total_pages: 1 }, summary: {}, audit_logs: [] };
      }
      if (fn === 'manage-competitions') {
        if (opts.method === 'PATCH') {
          if (opts.body?.id === 'ev-fail') throw new Error('Quota locked');
          return { competition: { id: opts.body?.id, is_active: opts.body?.is_active } };
        }
        return {
          competitions: [
            { id: 'ev-ok', num_id: 1, title: 'Event OK', category_id: 'coding', category: 'Coding', is_active: true },
            { id: 'ev-fail', num_id: 2, title: 'Event Failing', category_id: 'coding', category: 'Coding', is_active: true },
          ],
          accommodation_plans: [],
          pricing_settings: { registration_open: true, signup_open: true, signin_open: true },
        };
      }
      return {};
    });

    render(
      <MemoryRouter>
        <Admin />
      </MemoryRouter>,
    );

    fireEvent.click(await screen.findByRole('button', { name: /^Settings$/i }));
    const pauseAllBtn = await screen.findByRole('button', { name: /Pause Category|Pause All/i });
    fireEvent.click(pauseAllBtn);

    await waitFor(() => {
      expect(screen.getByText(/Failed for: Event Failing/i)).toBeInTheDocument();
      expect(screen.getByText(/Partially updated/i)).toBeInTheDocument();
    });
    // Must refresh catalog + registrations even on partial failure!
    const getCatalogCount = callSpy.mock.calls.filter(([f, o]) => f === 'manage-competitions' && o?.method === 'GET').length;
    expect(getCatalogCount).toBeGreaterThanOrEqual(2);
  });
});
