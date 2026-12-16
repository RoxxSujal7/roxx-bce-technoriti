import React from 'react';
import '@testing-library/jest-dom';
import { act, render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import fs from 'fs';
import path from 'path';
import Register from './screens/Register';
import Dashboard from './screens/Dashboard';
import Admin from './screens/Admin';
import AdminLogin from './screens/AdminLogin';
import Footer from './components/Footer';
import Auth from './screens/Auth';
import NavigationBar from './components/Navbar';
import TitleJumbotron from './components/Title_Jumbotron';
import OneFaqQuestionHome from './components/One_faq_question_home';
import OneFaqQuestion from './components/One_faq_question';
import Downloads from './screens/Downloads';
import Events from './screens/Events';
import DevelopersHub from './screens/DevelopersHub';
import DeveloperAashutosh from './screens/DeveloperAashutosh';
import { AuthUI } from './components/ui/auth-fuse';
import { normalizeStaffIdentifier } from './components/ui/neural-access-login';
import { HaloReel } from './components/HaloReel';
import * as AuthContext from './context/AuthContext';
import * as supabaseClientModule from './lib/supabaseClient';

jest.mock('./lib/supabaseClient', () => {
  const actual = jest.requireActual('./lib/supabaseClient');
  let mockClient = actual.supabase;
  let mockConfigured = actual.isSupabaseConfigured;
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
    __resetMockSupabase: () => {
      mockClient = actual.supabase;
      mockConfigured = actual.isSupabaseConfigured;
    },
  };
});

jest.mock('qr-scanner', () => {
  const actual = jest.requireActual('qr-scanner').default || jest.requireActual('qr-scanner');
  let customFactory = null;
  function QrScannerProxy(...args) {
    if (customFactory) return customFactory(...args);
    return new actual(...args);
  }
  QrScannerProxy.NO_QR_CODE_FOUND = actual.NO_QR_CODE_FOUND || 'No QR code found';
  QrScannerProxy.__setMockFactory = (fn) => {
    customFactory = fn;
  };
  return {
    __esModule: true,
    default: QrScannerProxy,
  };
});

jest.mock('./components/ui/asteroid-belt-planet', () => {
  const mockReact = require('react');
  return {
    __esModule: true,
    BELT_PLANET_DEFAULTS: {
      ink: '#f2f0ea',
      background: '#000000',
      lightAngle: 140,
      stars: 1,
    },
    default: function AsteroidBeltPlanetStub({ onReady }) {
      mockReact.useEffect(() => {
        onReady?.();
      }, [onReady]);
      return <div data-testid="asteroid-belt-planet-stub" />;
    },
  };
});

jest.mock('three', () => ({
  WebGLRenderer: class MockWebGLRenderer {
    constructor() {
      throw new Error('No WebGL in jsdom');
    }
  },
}));

jest.mock('./features/water-404/renderer/LostAtSeaScene', () => ({
  LostAtSeaScene: class MockLostAtSeaScene {
    constructor() {
      throw new Error('No WebGL in jsdom');
    }
  },
}));

jest.mock('framer-motion', () => {
  const mockReact = require('react');
  const actual = jest.requireActual('framer-motion');
  const stripMotionProps = ({ initial, animate, exit, transition, variants, whileHover, whileTap, layout, custom, ...rest }) => rest;
  const motionCache = {};
  return {
    __esModule: true,
    ...actual,
    AnimatePresence: ({ children }) => mockReact.createElement(mockReact.Fragment, null, children),
    motion: new Proxy({}, {
      get: (_, tag) => {
        if (!motionCache[tag]) {
          motionCache[tag] = ({ children, ...props }) => mockReact.createElement(tag, stripMotionProps(props), children);
        }
        return motionCache[tag];
      },
    }),
  };
});

beforeEach(() => {
  if (typeof window !== 'undefined') {
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: (query) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: () => { },
        removeListener: () => { },
        addEventListener: () => { },
        removeEventListener: () => { },
        dispatchEvent: () => false,
      }),
    });
  }
});

beforeAll(() => {
  if (typeof HTMLCanvasElement !== 'undefined') {
    HTMLCanvasElement.prototype.getContext = jest.fn(() => null);
  }
  if (typeof window.ResizeObserver === 'undefined') {
    window.ResizeObserver = class {
      observe() { }
      unobserve() { }
      disconnect() { }
    };
  }
  if (typeof window.IntersectionObserver === 'undefined') {
    window.IntersectionObserver = class {
      observe() { }
      unobserve() { }
      disconnect() { }
    };
  }
});

describe('ROXX TECHNORITI Security & Backend Integration Regression Suite', () => {
  const fillDelegateStepAndAdvance = async ({
    fullName = 'Test User',
    rollNumber = '24103123001',
    yearOfStudy = '2nd Year',
    teamName = 'Team Phoenix',
  } = {}) => {
    fireEvent.change(screen.getByPlaceholderText(/Sujal Kumar/i), { target: { value: fullName } });
    fireEvent.change(screen.getByPlaceholderText(/24103123001/i), { target: { value: rollNumber } });
    fireEvent.change(screen.getByPlaceholderText(/9876543210/i), { target: { value: '9876543210' } });
    fireEvent.change(screen.getByLabelText(/College \/ University Name/i), { target: { value: 'Bhagalpur College of Engineering, Bhagalpur' } });
    fireEvent.change(screen.getByPlaceholderText(/Electronics & Communication/i), { target: { value: 'CSE' } });
    fireEvent.change(screen.getByLabelText(/Year of Study \*/i), { target: { value: yearOfStudy } });
    fireEvent.click(screen.getByRole('button', { name: /Next/i }));
    await screen.findByText(/02 \/\/ Arena Selection/i);
    if (teamName !== '') {
      fireEvent.change(screen.getByLabelText(/Team Name \*/i), { target: { value: teamName } });
    }
  };

  const prevRegOpen = process.env.REACT_APP_REGISTRATION_OPEN;

  beforeEach(() => {
    process.env.REACT_APP_REGISTRATION_OPEN = 'true';
  });

  afterEach(() => {
    if (prevRegOpen === undefined) {
      delete process.env.REACT_APP_REGISTRATION_OPEN;
    } else {
      process.env.REACT_APP_REGISTRATION_OPEN = prevRegOpen;
    }
    supabaseClientModule.__resetMockSupabase?.();
    sessionStorage.clear();
    jest.restoreAllMocks();
  });

  test('Register refuses offline submission when backend is not configured (never fakes verification)', async () => {
    const callEdgeSpy = jest.spyOn(supabaseClientModule, 'callEdgeFunction');
    jest.spyOn(AuthContext, 'useAuth').mockReturnValue({
      configured: false,
      loading: false,
      session: null,
      user: null,
      profile: null,
      isPasswordRecovery: false,
      clearPasswordRecovery: jest.fn(),
      refreshProfile: jest.fn(),
      signOut: jest.fn(),
    });

    render(
      <MemoryRouter>
        <Register />
      </MemoryRouter>
    );

    await fillDelegateStepAndAdvance();
    fireEvent.change(screen.getByLabelText(/Primary Competition \*/i), { target: { value: 'hackathon' } });
    fireEvent.click(screen.getByRole('button', { name: /Next/i }));
    await screen.findByText(/03 \/\/ Campus Accommodation/i);
    fireEvent.click(screen.getByRole('button', { name: /Next/i }));
    const submitBtn = await screen.findByRole('button', { name: /PROCEED TO PAYMENT GATEWAY/i });
    fireEvent.click(submitBtn);

    expect(screen.getByRole('alert')).toHaveTextContent(/Backend service is not configured/i);
    expect(screen.queryByAltText('UPI Payment QR Code')).not.toBeInTheDocument();
    expect(callEdgeSpy).not.toHaveBeenCalled();
  });

  test('Register sends no client price/role fields, generates offline QR without external QR API, enforces 12-digit UTR, and sets PENDING VERIFICATION', async () => {
    jest.spyOn(AuthContext, 'useAuth').mockReturnValue({
      configured: true,
      loading: false,
      session: { access_token: 'fake-jwt', user: { id: 'u1', email: 'u1@example.com' } },
      user: { id: 'u1', email: 'u1@example.com' },
      profile: {
        id: 'u1',
        role: 'participant',
        email: 'u1@example.com',
        full_name: 'Test User',
        roll_number: '24103123001',
        phone: '9876543210',
        college: 'Bhagalpur College of Engineering, Bhagalpur',
        branch: 'CSE',
        year_of_study: '2nd Year',
        tshirt_size: 'L',
        is_active: true,
      },
      isPasswordRecovery: false,
      clearPasswordRecovery: jest.fn(),
      refreshProfile: jest.fn().mockResolvedValue(null),
      signOut: jest.fn(),
    });

    const callEdgeSpy = jest.spyOn(supabaseClientModule, 'callEdgeFunction').mockImplementation(async (fnName) => {
      if (fnName === 'create-registration') {
        return {
          registration: {
            id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
            pass_code: 'TR26-SERVER99',
            full_name: 'Test User',
            computed_total_inr: 225,
            status: 'PENDING_PAYMENT',
          },
          payment_details: {
            configured: true,
            bank_name: 'State Bank of India',
            account_number: '123456789012',
            ifsc_code: 'SBIN0000037',
            account_holder: 'Technoriti BCE',
          },
        };
      }
      if (fnName === 'submit-utr') {
        return {
          payment: {
            id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
            utr_number: '432109876543',
            status: 'PENDING_VERIFICATION',
          },
        };
      }
      return {};
    });

    render(
      <MemoryRouter>
        <Register />
      </MemoryRouter>
    );

    await fillDelegateStepAndAdvance();

    // Dynamic team size range respects Nukkad Natak (10-22) rules
    fireEvent.change(screen.getByLabelText(/Primary Competition \*/i), { target: { value: 'nukkad' } });
    const teamSelect = screen.getByDisplayValue(/10 Members/i);
    expect(teamSelect).toBeInTheDocument();

    // Switch back to Hackathon & advance to Step 3 -> Step 4
    fireEvent.change(screen.getByLabelText(/Primary Competition \*/i), { target: { value: 'hackathon' } });
    fireEvent.click(screen.getByRole('button', { name: /Next/i }));
    await screen.findByText(/03 \/\/ Campus Accommodation/i);
    fireEvent.click(screen.getByRole('button', { name: /Next/i }));

    const submitBtn = await screen.findByRole('button', { name: /PROCEED TO PAYMENT GATEWAY/i });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(screen.getByText('TR26-SERVER99')).toBeInTheDocument();
    });

    // Verify zero client price / role tampering fields sent in create-registration
    const regCall = callEdgeSpy.mock.calls.find(([name]) => name === 'create-registration');
    expect(regCall).toBeDefined();
    expect(regCall[1].body.team_name).toBe('Team Phoenix');
    expect(regCall[1].body.year_of_study).toBe('2nd Year');
    expect(regCall[1].body).not.toHaveProperty('totalPayable');
    expect(regCall[1].body).not.toHaveProperty('computed_total_inr');
    expect(regCall[1].body).not.toHaveProperty('role');
    expect(regCall[1].body).not.toHaveProperty('status');

    // Official bank-transfer details and PaymentScreenshotField render cleanly
    expect(await screen.findByText('State Bank of India')).toBeInTheDocument();
    expect(screen.getByText('123456789012')).toBeInTheDocument();
    expect(screen.getByText('SBIN0000037')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Upload Screenshot/i })).toBeInTheDocument();
    expect(screen.queryByAltText('UPI Payment QR Code')).not.toBeInTheDocument();

    // Invalid short UTR rejected locally before network call
    const utrInput = screen.getByPlaceholderText(/432109876543/i);
    fireEvent.change(utrInput, { target: { value: '1234abc5678' } });
    expect(utrInput.value).toBe('12345678');
    fireEvent.click(screen.getByRole('button', { name: /SUBMIT UTR FOR VERIFICATION/i }));
    expect(screen.getByRole('alert')).toHaveTextContent(/valid 12-digit numeric/i);

    // Valid 12-digit numeric UTR creates PENDING_VERIFICATION state (never client VERIFIED)
    fireEvent.change(utrInput, { target: { value: '432109876543' } });
    fireEvent.click(screen.getByRole('button', { name: /SUBMIT UTR FOR VERIFICATION/i }));

    await waitFor(() => {
      expect(screen.getByText(/UTR Submitted — Pending Verification/i)).toBeInTheDocument();
    });
    expect(screen.getByText(/Status: PENDING VERIFICATION/i)).toBeInTheDocument();
  });

  test('Register shows clear unavailable alert without crashing when payment_details is missing', async () => {
    jest.spyOn(AuthContext, 'useAuth').mockReturnValue({
      configured: true,
      loading: false,
      session: { access_token: 'fake-jwt', user: { id: 'u1', email: 'u1@example.com' } },
      user: { id: 'u1', email: 'u1@example.com' },
      profile: {
        id: 'u1',
        role: 'participant',
        email: 'u1@example.com',
        full_name: 'Test User',
        roll_number: '24103123999',
        phone: '9876543210',
        college: 'Bhagalpur College of Engineering, Bhagalpur',
        branch: 'CSE',
        year_of_study: '2nd Year',
        tshirt_size: 'L',
        is_active: true,
      },
      isPasswordRecovery: false,
      clearPasswordRecovery: jest.fn(),
      refreshProfile: jest.fn().mockResolvedValue(null),
      signOut: jest.fn(),
    });
    jest.spyOn(supabaseClientModule, 'callEdgeFunction').mockImplementation(async (fnName) => {
      if (fnName === 'create-registration') {
        return {
          registration: {
            id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
            pass_code: 'TR26-NOPAY1',
            full_name: 'Test User',
            computed_total_inr: 250,
            status: 'PENDING_PAYMENT',
          },
          payment_details: null,
        };
      }
      return {};
    });

    render(
      <MemoryRouter>
        <Register />
      </MemoryRouter>
    );

    await fillDelegateStepAndAdvance();
    fireEvent.change(screen.getByLabelText(/Primary Competition \*/i), { target: { value: 'hackathon' } });
    fireEvent.click(screen.getByRole('button', { name: /Next/i }));
    await screen.findByText(/03 \/\/ Campus Accommodation/i);
    fireEvent.click(screen.getByRole('button', { name: /Next/i }));
    fireEvent.click(await screen.findByRole('button', { name: /PROCEED TO PAYMENT GATEWAY/i }));

    await waitFor(() => {
      expect(screen.getByText('TR26-NOPAY1')).toBeInTheDocument();
    });
    expect(screen.getByRole('alert')).toHaveTextContent(
      /Official institutional bank account details are not configured by the admin yet/i,
    );
    expect(screen.getByRole('button', { name: /Submit UTR for Verification/i })).toBeDisabled();
  });

  test('Admin route denies participant accounts in UI', () => {
    jest.spyOn(AuthContext, 'useAuth').mockReturnValue({
      configured: true,
      loading: false,
      session: { access_token: 'fake-jwt', user: { id: 'u1', email: 'u1@example.com' } },
      user: { id: 'u1', email: 'u1@example.com' },
      profile: {
        id: 'u1',
        role: 'participant',
        email: 'u1@example.com',
        full_name: 'Deep Link Delegate',
        roll_number: '24103123999',
        phone: '9876543210',
        college: 'Bhagalpur College of Engineering, Bhagalpur',
        branch: 'CSE',
        is_active: true,
      },
      isPasswordRecovery: false,
      clearPasswordRecovery: jest.fn(),
      refreshProfile: jest.fn(),
      signOut: jest.fn(),
    });

    render(
      <MemoryRouter>
        <Admin />
      </MemoryRouter>
    );

    expect(screen.getByText(/Administrator Access Required/i)).toBeInTheDocument();
  });

  test('Dashboard loads authenticated participant registrations via get-my-registrations', async () => {
    jest.spyOn(AuthContext, 'useAuth').mockReturnValue({
      configured: true,
      loading: false,
      session: { access_token: 'fake-jwt', user: { id: 'u1', email: 'u1@example.com' } },
      user: { id: 'u1', email: 'u1@example.com' },
      profile: { id: 'u1', role: 'participant', email: 'u1@example.com', full_name: 'Sujal', is_active: true },
      isPasswordRecovery: false,
      clearPasswordRecovery: jest.fn(),
      refreshProfile: jest.fn(),
      signOut: jest.fn(),
    });

    jest.spyOn(supabaseClientModule, 'callEdgeFunction').mockResolvedValue({
      registrations: [
        {
          id: 'reg-1',
          pass_code: 'TR26-PASS001',
          primary_arena_id: 'robowar',
          primary_competition: { title: 'RoboWar' },
          team_size: 2,
          accommodation_id: 'both',
          computed_total_inr: 450,
          status: 'VERIFIED',
          payments: [{ id: 'pay-1', utr_number: '111122223333', status: 'VERIFIED' }],
        },
      ],
      upi_config: { vpa: 'bcebhagalpur@upi', payee_name: 'Technoriti 2026 BCE' },
    });

    render(
      <MemoryRouter>
        <Dashboard />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getAllByText('TR26-PASS001').length).toBeGreaterThanOrEqual(1);
    });
    expect(screen.getByText(/Official Entry Pass Confirmed/i)).toBeInTheDocument();
  });

  test('AuthUI does not log form submissions to console', () => {
    const logSpy = jest.spyOn(console, 'log').mockImplementation(() => { });

    render(<AuthUI />);

    fireEvent.click(screen.getByRole('button', { name: /Continue with Google/i }));
    fireEvent.change(screen.getByLabelText(/Email/i), { target: { value: 'test@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: /^Continue$/i }));
    fireEvent.change(screen.getByPlaceholderText('Password'), { target: { value: 'TestPass123!' } });
    fireEvent.click(screen.getByRole('button', { name: /Sign In/i }));

    expect(logSpy).not.toHaveBeenCalled();
  });

  test('Security headers, Vercel config, .env.example, and absence of service_role secrets in frontend src/', () => {
    const indexHtml = fs.readFileSync(path.join(process.cwd(), 'public', 'index.html'), 'utf8');
    expect(indexHtml).toContain('http-equiv="X-Content-Type-Options" content="nosniff"');
    expect(indexHtml).toContain('http-equiv="Referrer-Policy" content="strict-origin-when-cross-origin"');
    expect(indexHtml).not.toMatch(/<meta[^>]*http-equiv=["']Content-Security-Policy["'][^>]*frame-ancestors/i);

    const gitignore = fs.readFileSync(path.join(process.cwd(), '.gitignore'), 'utf8');
    expect(gitignore).toMatch(/^\.env$/m);
    expect(gitignore).toMatch(/^\.env\.\*$/m);
    expect(gitignore).toMatch(/^!\.env\.example$/m);

    const pkgJson = fs.readFileSync(path.join(process.cwd(), 'package.json'), 'utf8');
    expect(pkgJson).toContain("GENERATE_SOURCEMAP='false'");
    expect(pkgJson).toContain("INLINE_RUNTIME_CHUNK='false'");

    const vercelCfg = fs.readFileSync(path.join(process.cwd(), 'vercel.json'), 'utf8');
    expect(vercelCfg).toContain('X-Frame-Options');
    expect(vercelCfg).toContain('Strict-Transport-Security');
    expect(vercelCfg).toContain('Content-Security-Policy');
    expect(vercelCfg).toContain("frame-ancestors 'none'");
    expect(vercelCfg).toContain('/index.html');

    const indexSrc = fs.readFileSync(path.join(process.cwd(), 'src', 'index.js'), 'utf8');
    expect(indexSrc).toContain('BrowserRouter');
    expect(indexSrc).not.toContain('HashRouter');

    const htaccess = fs.readFileSync(path.join(process.cwd(), 'public', '.htaccess'), 'utf8');
    expect(htaccess).toContain('RewriteEngine On');
    expect(htaccess).toContain('HTTPS');
    expect(htaccess).toContain('X-Frame-Options');
    expect(htaccess).toContain('Strict-Transport-Security');
    expect(htaccess).toContain("frame-ancestors 'none'");
    expect(htaccess).toContain('Content-Security-Policy');
    expect(htaccess).toContain('Cache-Control');
    expect(htaccess).toContain('official-documents');
    expect(htaccess).toContain('RewriteRule ^ /index.html [L]');

    const supabaseClientSrc = fs.readFileSync(path.join(process.cwd(), 'src', 'lib', 'supabaseClient.js'), 'utf8');
    expect(supabaseClientSrc).not.toContain('SERVICE_ROLE');
  });

  test('App-1 Admin dashboard renders real event analytics, verification rate, competitions overview, activity, search & notifications, and avatar fallback', async () => {
    jest.spyOn(AuthContext, 'useAuth').mockReturnValue({
      configured: true,
      loading: false,
      session: { access_token: 'fake-jwt', user: { id: 'admin-1', email: 'accounts@bce.edu' } },
      user: { id: 'admin-1', email: 'accounts@bce.edu' },
      profile: { id: 'admin-1', role: 'admin', email: 'accounts@bce.edu', full_name: 'Riya Sharma', is_active: true },
      isPasswordRecovery: false,
      clearPasswordRecovery: jest.fn(),
      refreshProfile: jest.fn(),
      signOut: jest.fn(),
    });

    jest.spyOn(supabaseClientModule, 'callEdgeFunction').mockImplementation(async (fnName) => {
      if (fnName === 'get-admin-registrations') {
        return {
          registrations: [],
          pagination: { page: 1, limit: 20, total: 0, total_pages: 1 },
          summary: {
            total_registrations: 8,
            pending_payment: 3,
            pending_verification: 1,
            verified: 3,
            rejected: 1,
            verified_revenue_inr: 675,
          },
          analytics: {
            timezone: 'Asia/Kolkata',
            kpis: {
              total_registrations: 8,
              pending_payment: 3,
              pending_verification_registrations: 1,
              verified_registrations: 3,
              rejected_registrations: 1,
              confirmed_participants: 9,
              pending_verifications_count: 1,
              verified_payments_count: 3,
              rejected_payments_count: 1,
              verified_collections_inr: 675,
              pending_verification_amount_inr: 225,
              unpaid_registrations_amount_inr: 450,
              last_7d_registrations: 4,
              last_7d_verified_payments: 2,
            },
            trends: [
              { week_start: '2026-11-16', week: '16 Nov', registrations: 4, payments_verified: 1 },
              { week_start: '2026-11-23', week: '23 Nov', registrations: 4, payments_verified: 2 },
            ],
            competitions_overview: [
              {
                id: 'robowar',
                num_id: 1,
                title: 'RoboWar',
                category: 'Robotics',
                is_active: true,
                event_date: '6 Jan 2027',
                venue: 'Main Arena',
                registration_count: 5,
                verified_count: 3,
                participant_count: 9,
              },
            ],
          },
          audit_logs: [
            {
              id: 101,
              actor_id: 'admin-1',
              actor_role: 'admin',
              actor_name: 'Riya Sharma',
              action: 'PAYMENT_VERIFIED',
              target_table: 'payments',
              target_id: 'pay-1',
              details: { pass_code: 'TR26-PASS001', amount_inr: 225 },
              created_at: new Date().toISOString(),
            },
          ],
        };
      }
      if (fnName === 'manage-competitions') {
        return {
          competitions: [
            { id: 'robowar', num_id: 1, title: 'RoboWar', fee_type: 'per_member', fee_inr: 50, min_team_size: 1, max_team_size: 4, is_active: true },
          ],
          accommodation_plans: [],
        };
      }
      return {};
    });

    render(
      <MemoryRouter>
        <Admin />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('60%')).toBeInTheDocument();
    });
    expect(screen.getByText(/Welcome back, Riya/i)).toBeInTheDocument();

    // Real converted metrics (3 verified / (3 + 1 pending + 1 rejected) = 60%, NOT 4/5)
    expect(screen.getByText(/3 of 5 submitted UTRs verified/i)).toBeInTheDocument();
    expect(screen.getByText('₹675')).toBeInTheDocument();
    expect(screen.getByText('₹225')).toBeInTheDocument();
    expect(screen.getByText(/Registration and payment verification trends/i)).toBeInTheDocument();
    expect(screen.getByText(/Competitions overview/i)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'RoboWar' })).toBeInTheDocument();
    expect(screen.getByText(/3\/5 verified/i)).toBeInTheDocument();
    expect(screen.getByText(/verified payment \(TR26-PASS001, ₹225\)/i)).toBeInTheDocument();
    // Initials fallback when Google avatar_url absent
    expect(screen.getAllByText('RS').length).toBeGreaterThanOrEqual(1);
    // Coordinator restricted notice NOT rendered for admin
    expect(screen.queryByText(/Financial & Global Admin Data Hidden/i)).not.toBeInTheDocument();
    // Admins & Coordinators nav strictly hidden for ordinary admin
    expect(screen.queryByRole('button', { name: /Admins & Coordinators/i })).not.toBeInTheDocument();

    // Notifications button opens real notifications sheet
    fireEvent.click(screen.getByRole('button', { name: /Notifications/i }));
    await waitFor(() => {
      expect(screen.getByText(/Operational Notifications/i)).toBeInTheDocument();
    });
    expect(screen.getByText(/1 payment UTR pending review/i)).toBeInTheDocument();
  });

  test('App-1 handles empty trend records and API errors truthfully without synthetic data, and blocks coordinator financial access', async () => {
    jest.spyOn(AuthContext, 'useAuth').mockReturnValue({
      configured: true,
      loading: false,
      session: { access_token: 'fake-jwt', user: { id: 'admin-2', email: 'ad@bce.edu' } },
      user: { id: 'admin-2', email: 'ad@bce.edu' },
      profile: { id: 'admin-2', role: 'admin', email: 'ad@bce.edu', full_name: 'Admin Empty', is_active: true },
      isPasswordRecovery: false,
      clearPasswordRecovery: jest.fn(),
      refreshProfile: jest.fn(),
      signOut: jest.fn(),
    });

    jest.spyOn(supabaseClientModule, 'callEdgeFunction').mockImplementation(async (fnName) => {
      if (fnName === 'get-admin-registrations') {
        return {
          registrations: [],
          pagination: { page: 1, limit: 20, total: 0, total_pages: 1 },
          summary: { total_registrations: 0, pending_verification: 0, verified: 0, verified_revenue_inr: 0 },
          analytics: { timezone: 'Asia/Kolkata', kpis: {}, trends: [], competitions_overview: [] },
          audit_logs: [],
        };
      }
      return { competitions: [], accommodation_plans: [] };
    });

    const { rerender } = render(
      <MemoryRouter>
        <Admin />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText(/No registration or payment verification records yet/i)).toBeInTheDocument();
    });
    expect(screen.getByText(/No audit activity recorded yet/i)).toBeInTheDocument();

    // Coordinator must never see financial KPIs or global Admin activity
    AuthContext.useAuth.mockReturnValue({
      configured: true,
      loading: false,
      session: { access_token: 'fake-jwt', user: { id: 'coord-9', email: 'coord9@bce.edu' } },
      user: { id: 'coord-9', email: 'coord9@bce.edu' },
      profile: { id: 'coord-9', role: 'coordinator', email: 'coord9@bce.edu', full_name: 'Coord Alpha', is_active: true },
      isPasswordRecovery: false,
      clearPasswordRecovery: jest.fn(),
      refreshProfile: jest.fn(),
      signOut: jest.fn(),
    });
    supabaseClientModule.callEdgeFunction.mockImplementation(async (fnName) => {
      if (fnName === 'get-coordinator-registrations') {
        return {
          assigned_competitions: ['hackathon'],
          registrations: [],
          analytics: {
            timezone: 'Asia/Kolkata',
            kpis: { total_registrations: 2, verified_registrations: 1, confirmed_participants: 3, pending_registrations: 1, assigned_competitions_count: 1 },
            trends: [],
            competitions_overview: [],
          },
          pagination: { page: 1, total_pages: 1, total: 0 },
        };
      }
      return {};
    });

    rerender(
      <MemoryRouter>
        <Admin />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText(/Financial & Global Admin Data Hidden/i)).toBeInTheDocument();
    });
    expect(screen.queryByText(/Total verified collections/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Pending payment amount/i)).not.toBeInTheDocument();
  });

  test('AuthUI enforces 12-char strong password + confirmation and renders MFA challenge when needsMfaChallenge is true', () => {
    localStorage.removeItem('technoriti_admin_theme');
    jest.spyOn(AuthContext, 'useAuth').mockReturnValue({
      configured: true,
      loading: false,
      session: null,
      user: null,
      profile: null,
      authError: null,
      isPasswordRecovery: false,
      needsMfaChallenge: false,
      mfaFactors: [],
      clearAuthError: jest.fn(),
      clearPasswordRecovery: jest.fn(),
      refreshProfile: jest.fn(),
      refreshMfaStatus: jest.fn(),
      signOut: jest.fn(),
    });

    const { rerender } = render(<AuthUI initialIsSignIn={false} />);

    fireEvent.change(screen.getByLabelText(/^Email$/i), { target: { value: 'delegate@bce.edu' } });
    fireEvent.click(screen.getByRole('button', { name: /^Continue$/i }));
    fireEvent.change(screen.getByLabelText(/Full Name/i), { target: { value: 'Delegate One' } });
    fireEvent.change(screen.getByPlaceholderText('Minimum 12 characters'), { target: { value: 'short123!' } });
    fireEvent.change(screen.getByPlaceholderText('Re-enter your password'), { target: { value: 'short123!' } });
    fireEvent.click(screen.getByRole('button', { name: /Sign Up/i }));
    expect(screen.getByRole('alert')).toHaveTextContent(/at least 12 characters/i);

    fireEvent.change(screen.getByPlaceholderText('Minimum 12 characters'), { target: { value: 'ValidPass123!@#' } });
    fireEvent.change(screen.getByPlaceholderText('Re-enter your password'), { target: { value: 'DifferentPass123!@#' } });
    fireEvent.click(screen.getByRole('button', { name: /Sign Up/i }));
    expect(screen.getByRole('alert')).toHaveTextContent(/Passwords do not match/i);

    // MFA challenge gate takes precedence over password recovery so enrolled admins reach AAL2 before updateUser
    AuthContext.useAuth.mockReturnValue({
      configured: true,
      loading: false,
      session: { access_token: 'aal1-rec-jwt', user: { id: 'sa-1', email: 'sa@bce.edu' } },
      user: { id: 'sa-1', email: 'sa@bce.edu' },
      profile: { id: 'sa-1', role: 'super_admin', email: 'sa@bce.edu', is_active: true },
      authError: null,
      isPasswordRecovery: true,
      needsMfaChallenge: true,
      mfaFactors: [{ id: 'factor-1', factor_type: 'totp', status: 'verified' }],
      clearAuthError: jest.fn(),
      clearPasswordRecovery: jest.fn(),
      refreshProfile: jest.fn(),
      refreshMfaStatus: jest.fn(),
      signOut: jest.fn(),
    });
    rerender(<AuthUI />);
    expect(screen.getByRole('heading', { name: /Two-factor verification/i })).toBeInTheDocument();

    // Password recovery form enforces 12-char strong password + confirmation once AAL2 is satisfied
    AuthContext.useAuth.mockReturnValue({
      configured: true,
      loading: false,
      session: { access_token: 'rec-jwt', user: { id: 'u1', email: 'u1@bce.edu' } },
      user: { id: 'u1', email: 'u1@bce.edu' },
      profile: null,
      authError: null,
      isPasswordRecovery: true,
      needsMfaChallenge: false,
      mfaFactors: [],
      clearAuthError: jest.fn(),
      clearPasswordRecovery: jest.fn(),
      refreshProfile: jest.fn(),
      refreshMfaStatus: jest.fn(),
      signOut: jest.fn(),
    });
    rerender(<AuthUI />);
    expect(screen.getByRole('heading', { name: /Set new password/i })).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText('Minimum 12 characters'), { target: { value: 'weakpass' } });
    fireEvent.change(screen.getByPlaceholderText('Re-enter new password'), { target: { value: 'weakpass' } });
    fireEvent.click(screen.getByRole('button', { name: /Update Password/i }));
    expect(screen.getByRole('alert')).toHaveTextContent(/at least 12 characters/i);

    // MFA challenge gate rendered before leaving signin when AAL2 step is pending
    AuthContext.useAuth.mockReturnValue({
      configured: true,
      loading: false,
      session: { access_token: 'aal1-jwt', user: { id: 'sa-1', email: 'sa@bce.edu' } },
      user: { id: 'sa-1', email: 'sa@bce.edu' },
      profile: { id: 'sa-1', role: 'super_admin', email: 'sa@bce.edu', is_active: true },
      authError: null,
      isPasswordRecovery: false,
      needsMfaChallenge: true,
      mfaFactors: [{ id: 'factor-1', factor_type: 'totp', status: 'verified' }],
      clearAuthError: jest.fn(),
      clearPasswordRecovery: jest.fn(),
      refreshProfile: jest.fn(),
      refreshMfaStatus: jest.fn(),
      signOut: jest.fn(),
    });
    rerender(<AuthUI />);
    expect(screen.getByRole('heading', { name: /Two-factor verification/i })).toBeInTheDocument();
  });

  test('Admin enforces MFA gate when needsMfaChallenge is true, unifies design tokens across sections & light/dark theme toggle, and cleans up root light class on unmount', async () => {
    localStorage.removeItem('technoriti_admin_theme');
    document.documentElement.classList.remove('admin-theme-light');

    jest.spyOn(AuthContext, 'useAuth').mockReturnValue({
      configured: true,
      loading: false,
      session: { access_token: 'aal1-jwt', user: { id: 'sa-1', email: 'sa@bce.edu' } },
      user: { id: 'sa-1', email: 'sa@bce.edu' },
      profile: { id: 'sa-1', role: 'super_admin', email: 'sa@bce.edu', full_name: 'Sujal Sah', is_active: true },
      aal: { currentLevel: 'aal1', nextLevel: 'aal2' },
      mfaFactors: [{ id: 'totp-1', factor_type: 'totp', status: 'verified' }],
      needsMfaChallenge: true,
      clearPasswordRecovery: jest.fn(),
      refreshProfile: jest.fn(),
      refreshMfaStatus: jest.fn(),
      signOut: jest.fn(),
    });

    const { rerender, unmount } = render(
      <MemoryRouter>
        <Admin />
      </MemoryRouter>
    );

    expect(screen.getByText(/Two-Factor Verification/i)).toBeInTheDocument();
    expect(screen.queryByText(/Registrations & UTR Verification/i)).not.toBeInTheDocument();

    // Now unlock session at AAL2 and verify unified design system + theme switching across all sections
    AuthContext.useAuth.mockReturnValue({
      configured: true,
      loading: false,
      session: { access_token: 'aal2-jwt', user: { id: 'sa-1', email: 'sa@bce.edu' } },
      user: { id: 'sa-1', email: 'sa@bce.edu' },
      profile: { id: 'sa-1', role: 'super_admin', email: 'sa@bce.edu', full_name: 'Sujal Sah', is_active: true },
      aal: { currentLevel: 'aal2', nextLevel: 'aal2' },
      mfaFactors: [{ id: 'totp-1', factor_type: 'totp', status: 'verified', friendly_name: 'Admin Key' }],
      needsMfaChallenge: false,
      clearPasswordRecovery: jest.fn(),
      refreshProfile: jest.fn(),
      refreshMfaStatus: jest.fn(),
      signOut: jest.fn(),
    });

    jest.spyOn(supabaseClientModule, 'callEdgeFunction').mockImplementation(async (fnName) => {
      if (fnName === 'get-admin-registrations') {
        return {
          registrations: [
            {
              id: 'reg-1',
              pass_code: 'TR26-UNIFIED',
              full_name: 'Ananya Verma',
              roll_number: '2410101',
              phone: '9876500001',
              college: 'BCE Bhagalpur',
              branch: 'CSE',
              primary_arena_id: 'robowar',
              primary_competition: { title: 'RoboWar' },
              computed_total_inr: 675,
              status: 'PENDING_VERIFICATION',
              payments: [{ id: 'pay-1', utr_number: '432109876543', amount_inr: 675, status: 'PENDING_VERIFICATION' }],
            },
          ],
          pagination: { page: 1, limit: 20, total: 1, total_pages: 1 },
          summary: { total_registrations: 1, pending_verification: 1, verified: 0, verified_revenue_inr: 0 },
          analytics: { timezone: 'Asia/Kolkata', kpis: {}, trends: [], competitions_overview: [] },
          audit_logs: [{ id: 1, actor_role: 'super_admin', action: 'ROLE_UPDATED', target_table: 'profiles', details: {}, created_at: new Date().toISOString() }],
        };
      }
      if (fnName === 'manage-competitions') {
        return {
          competitions: [{ id: 'robowar', num_id: 1, title: 'RoboWar', fee_type: 'per_member', fee_inr: 50, min_team_size: 1, max_team_size: 4, is_active: true }],
          accommodation_plans: [{ id: 'both', name: 'Complete Stay (Lodging + Mess)', price_per_person_inr: 175, is_active: true }],
        };
      }
      if (fnName === 'manage-admins') {
        return { staff: [], assignments: [] };
      }
      return {};
    });

    rerender(
      <MemoryRouter>
        <Admin />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('TR26-UNIFIED')).toBeInTheDocument();
    });

    // Zero legacy dark Bootstrap cards/tables remain in Admin.jsx source or rendered table
    const adminSrc = fs.readFileSync(path.join(process.cwd(), 'src', 'screens', 'Admin.jsx'), 'utf8');
    expect(adminSrc).not.toContain('registration-card');
    expect(adminSrc).not.toContain('react-bootstrap');
    expect(screen.getByRole('table')).not.toHaveClass('table-dark');

    // Switch to light theme -> updates documentElement (portals) & persists to localStorage
    fireEvent.click(screen.getByRole('button', { name: /Switch to light theme/i }));
    expect(document.documentElement.classList.contains('admin-theme-light')).toBe(true);
    expect(localStorage.getItem('technoriti_admin_theme')).toBe('light');

    // Open reconciliation Sheet drawer in light mode and close it again
    fireEvent.click(screen.getByRole('button', { name: /Inspect TR26-UNIFIED/i }));
    await waitFor(() => {
      expect(screen.getByText(/Reconcile Registration/i)).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: /Close panel/i }));

    // Navigate to Security & MFA, verify AAL2 status renders, and verify sole TOTP factor cannot be unenrolled without backup
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Security & MFA/i })).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: /Security & MFA/i }));
    await waitFor(() => {
      expect(screen.getByText(/Security & Multi-Factor Authentication/i)).toBeInTheDocument();
    });
    expect(screen.getByText('Admin Key')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Remove Admin Key/i }));
    expect(screen.getByRole('alert')).toHaveTextContent(/Enroll a backup authenticator before removing your sole TOTP factor/i);

    // Verify zero .admin-theme-light leakage onto public routes on unmount
    unmount();
    expect(document.documentElement.classList.contains('admin-theme-light')).toBe(false);
    localStorage.removeItem('technoriti_admin_theme');
  });

  test('HaloReel invokes onActiveItemChange with next arena when rotated via keyboard navigation', async () => {
    const items = [
      { id: 'robowar', title: 'RoboWar', subtitle: 'Robotics' },
      { id: 'robosoccer', title: 'RoboSoccer', subtitle: 'Robotics' },
      { id: 'hackathon', title: 'Hackathon', subtitle: 'Coding' },
    ];
    const onActiveItemChange = jest.fn();

    render(
      <HaloReel
        items={items}
        autoPlay={false}
        onActiveItemChange={onActiveItemChange}
      />
    );

    const carousel = screen.getByRole('region', { name: /Image carousel/i });
    expect(onActiveItemChange).toHaveBeenCalledWith(items[0], 0);

    fireEvent.keyDown(carousel, { key: 'ArrowRight' });
    await waitFor(() => {
      expect(onActiveItemChange).toHaveBeenCalledWith(items[1], 1);
    });
  });

  test('AdminLogin renders Admin Portal controls, reuses Supabase password/Google OAuth/recovery/MFA flows, and hides credentials from logs', async () => {
    const signInWithPassword = jest.fn().mockResolvedValue({ data: { user: { id: 'sa-1' } }, error: null });
    const signInWithOAuth = jest.fn().mockResolvedValue({ data: {}, error: null });
    const resetPasswordForEmail = jest.fn().mockResolvedValue({ data: {}, error: null });
    const updateUser = jest.fn().mockResolvedValue({ data: {}, error: null });
    const challengeAndVerify = jest.fn().mockResolvedValue({ data: {}, error: null });
    const refreshMfaStatus = jest.fn().mockResolvedValue({ currentLevel: 'aal2', nextLevel: 'aal2', factors: [] });
    const signOut = jest.fn().mockResolvedValue({});
    const logSpy = jest.spyOn(console, 'log').mockImplementation(() => { });

    supabaseClientModule.__setMockSupabase({
      auth: {
        signInWithPassword,
        signInWithOAuth,
        resetPasswordForEmail,
        updateUser,
        mfa: { challengeAndVerify },
      },
    });

    const baseAuth = {
      configured: true,
      loading: false,
      session: null,
      user: null,
      profile: null,
      profileLoadError: false,
      authError: null,
      isPasswordRecovery: false,
      needsMfaChallenge: false,
      aal: { currentLevel: null, nextLevel: null },
      mfaFactors: [],
      clearAuthError: jest.fn(),
      clearPasswordRecovery: jest.fn(),
      refreshProfile: jest.fn(),
      refreshMfaStatus,
      signOut,
    };

    jest.spyOn(AuthContext, 'useAuth').mockReturnValue(baseAuth);

    const { rerender } = render(
      <MemoryRouter initialEntries={['/admin-login']}>
        <Routes>
          <Route path="/admin-login" element={<AdminLogin />} />
          <Route path="/admin" element={<div>ADMIN DASHBOARD TARGET</div>} />
          <Route path="/dashboard" element={<div>PARTICIPANT DASHBOARD TARGET</div>} />
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByRole('heading', { name: /NEURAL\s*ACCESS/i })).toBeInTheDocument();
    expect(screen.getByText('System Node: 0x992')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Back to Website/i })).toHaveAttribute('href', '/');
    expect(screen.queryByText(/NEW ARCHIVE/i)).not.toBeInTheDocument();
    expect(screen.getAllByTestId('mercury-blob')).toHaveLength(6);
    expect(screen.getByTestId('mercury-gooey-filter')).toBeInTheDocument();

    // Password visibility toggle works
    const passwordInput = screen.getByLabelText(/Sequence Key/i);
    expect(passwordInput).toHaveAttribute('type', 'password');
    fireEvent.click(screen.getByRole('button', { name: /Show password/i }));
    expect(passwordInput).toHaveAttribute('type', 'text');

    // Email + Password uses Supabase signInWithPassword with normalized email and never logs credentials
    fireEvent.change(screen.getByLabelText(/User Identity/i), { target: { value: '  STAFF@BCE.EDU ' } });
    fireEvent.change(passwordInput, { target: { value: 'AdminSecret123!' } });
    fireEvent.click(screen.getByRole('button', { name: /Initialize Stream/i }));

    await waitFor(() => {
      expect(signInWithPassword).toHaveBeenCalledWith({
        email: 'staff@bce.edu',
        password: 'AdminSecret123!',
      });
    });
    expect(logSpy).not.toHaveBeenCalled();
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Continue with Google/i })).toBeEnabled();
    });

    // Google Sign-in uses existing Supabase OAuth flow and preserves admin origin/redirect state
    fireEvent.click(screen.getByRole('button', { name: /Continue with Google/i }));
    await waitFor(() => {
      expect(signInWithOAuth).toHaveBeenCalledWith({
        provider: 'google',
        options: { redirectTo: `${window.location.origin}/` },
      });
    });
    expect(sessionStorage.getItem(AuthContext.POST_AUTH_REDIRECT_KEY)).toBe('/admin');
    expect(sessionStorage.getItem(AuthContext.POST_AUTH_ORIGIN_KEY)).toBe('/admin-login');

    // Forgot Password sends non-enumerating recovery request via resetPasswordForEmail
    fireEvent.click(screen.getByRole('button', { name: /ENCRYPTED RECOVERY/i }));
    expect(screen.getByRole('heading', { name: /Encrypted Recovery/i })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Administrator Email/i), { target: { value: '  admin@bce.edu ' } });
    fireEvent.click(screen.getByRole('button', { name: /Send Recovery Link/i }));
    await waitFor(() => {
      expect(resetPasswordForEmail).toHaveBeenCalledWith('admin@bce.edu', {
        redirectTo: `${window.location.origin}/`,
      });
    });
    expect(await screen.findByRole('status')).toHaveTextContent(/If an account exists for that email/i);
    expect(sessionStorage.getItem(AuthContext.PASSWORD_RECOVERY_ORIGIN_KEY)).toBe('/admin-login');
    fireEvent.click(screen.getByRole('button', { name: /Back to Sign In/i }));
    expect(screen.getByLabelText(/User Identity/i)).toBeInTheDocument();

    // Recovery session enforces 12-char password policy and calls updateUser
    AuthContext.useAuth.mockReturnValue({
      ...baseAuth,
      session: { access_token: 'rec-jwt', user: { id: 'sa-1', email: 'sa@bce.edu' } },
      user: { id: 'sa-1', email: 'sa@bce.edu' },
      profile: { id: 'sa-1', role: 'super_admin', is_active: true },
      isPasswordRecovery: true,
    });
    rerender(
      <MemoryRouter initialEntries={['/admin-login']}>
        <Routes>
          <Route path="/admin-login" element={<AdminLogin />} />
          <Route path="/admin" element={<div>ADMIN DASHBOARD TARGET</div>} />
        </Routes>
      </MemoryRouter>
    );
    expect(screen.getByRole('heading', { name: /Set new password/i })).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText('Minimum 12 characters'), { target: { value: 'StrongAdminPass123!' } });
    fireEvent.change(screen.getByPlaceholderText('Re-enter new password'), { target: { value: 'StrongAdminPass123!' } });
    fireEvent.click(screen.getByRole('button', { name: /Update Password/i }));
    await waitFor(() => {
      expect(updateUser).toHaveBeenCalledWith({ password: 'StrongAdminPass123!' });
    });

    // Callback error is surfaced safely on AdminLogin
    AuthContext.useAuth.mockReturnValue({
      ...baseAuth,
      authError: 'Authentication could not be completed. Please try signing in again.',
    });
    rerender(
      <MemoryRouter initialEntries={['/admin-login']}>
        <Routes>
          <Route path="/admin-login" element={<AdminLogin />} />
        </Routes>
      </MemoryRouter>
    );
    expect(screen.getByRole('alert')).toHaveTextContent(/Authentication could not be completed/i);

    // Enrolled MFA admin at AAL1 is gated cleanly by TOTP challenge before reaching /admin
    AuthContext.useAuth.mockReturnValue({
      ...baseAuth,
      session: { access_token: 'aal1-jwt', user: { id: 'sa-1', email: 'sa@bce.edu' } },
      user: { id: 'sa-1', email: 'sa@bce.edu' },
      profile: { id: 'sa-1', role: 'super_admin', is_active: true },
      aal: { currentLevel: 'aal1', nextLevel: 'aal2' },
      mfaFactors: [{ id: 'totp-1', factor_type: 'totp', status: 'verified' }],
      needsMfaChallenge: true,
    });
    rerender(
      <MemoryRouter initialEntries={['/admin-login']}>
        <Routes>
          <Route path="/admin-login" element={<AdminLogin />} />
          <Route path="/admin" element={<div>ADMIN DASHBOARD TARGET</div>} />
        </Routes>
      </MemoryRouter>
    );
    expect(screen.getByRole('heading', { name: /Two-factor verification/i })).toBeInTheDocument();
    expect(screen.queryByText('ADMIN DASHBOARD TARGET')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Sign out and use another account/i }));
    expect(signOut).toHaveBeenCalled();

    // If refreshMfaStatus still reports AAL1, AdminLogin refuses to navigate to /admin
    refreshMfaStatus.mockResolvedValueOnce({ currentLevel: 'aal1', nextLevel: 'aal2', factors: [] });
    fireEvent.change(screen.getByLabelText(/Authenticator Code/i), { target: { value: '654321' } });
    fireEvent.click(screen.getByRole('button', { name: /Verify & Continue/i }));
    await waitFor(() => {
      expect(challengeAndVerify).toHaveBeenCalledWith({ factorId: 'totp-1', code: '654321' });
    });
    expect(screen.queryByText('ADMIN DASHBOARD TARGET')).not.toBeInTheDocument();

    // Once AAL2 is verified & session reaches AAL2, authorized staff navigates to /admin
    AuthContext.useAuth.mockReturnValue({
      ...baseAuth,
      session: { access_token: 'aal2-jwt', user: { id: 'sa-1', email: 'sa@bce.edu' } },
      user: { id: 'sa-1', email: 'sa@bce.edu' },
      profile: { id: 'sa-1', role: 'super_admin', is_active: true },
      aal: { currentLevel: 'aal2', nextLevel: 'aal2' },
      mfaFactors: [{ id: 'totp-1', factor_type: 'totp', status: 'verified' }],
      needsMfaChallenge: false,
    });
    rerender(
      <MemoryRouter initialEntries={['/admin-login']}>
        <Routes>
          <Route path="/admin-login" element={<AdminLogin />} />
          <Route path="/admin" element={<div>ADMIN DASHBOARD TARGET</div>} />
        </Routes>
      </MemoryRouter>
    );
    await waitFor(() => {
      expect(screen.getByText('ADMIN DASHBOARD TARGET')).toBeInTheDocument();
    });
  });

  test('AdminLogin and Admin enforce strict server-profile RBAC fail-closed rules and entry points route to /admin-login', async () => {
    const baseAuth = {
      configured: true,
      loading: false,
      session: null,
      user: null,
      profile: null,
      profileLoadError: false,
      authError: null,
      isPasswordRecovery: false,
      needsMfaChallenge: false,
      aal: { currentLevel: 'aal2', nextLevel: 'aal2' },
      mfaFactors: [],
      clearAuthError: jest.fn(),
      clearPasswordRecovery: jest.fn(),
      refreshProfile: jest.fn(),
      refreshMfaStatus: jest.fn(),
      signOut: jest.fn(),
    };

    // 1. Unauthenticated direct navigation to /admin redirects to /admin-login
    jest.spyOn(AuthContext, 'useAuth').mockReturnValue(baseAuth);
    const { rerender } = render(
      <MemoryRouter initialEntries={['/admin']}>
        <Routes>
          <Route path="/admin" element={<Admin />} />
          <Route path="/admin-login" element={<AdminLogin />} />
          <Route path="/dashboard" element={<div>PARTICIPANT DASHBOARD TARGET</div>} />
        </Routes>
      </MemoryRouter>
    );
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /NEURAL\s*ACCESS/i })).toBeInTheDocument();
    });

    // 2. Participant with spoofed user_metadata.role='super_admin' is denied and shown safe link to /dashboard
    AuthContext.useAuth.mockReturnValue({
      ...baseAuth,
      session: {
        access_token: 'part-jwt',
        user: { id: 'p-1', email: 'part@bce.edu', user_metadata: { role: 'super_admin' } },
      },
      user: { id: 'p-1', email: 'part@bce.edu', user_metadata: { role: 'super_admin' } },
      profile: { id: 'p-1', role: 'participant', is_active: true, roll_number: '2410101', phone: '9876500001' },
    });
    rerender(
      <MemoryRouter initialEntries={['/admin-login']}>
        <Routes>
          <Route path="/admin-login" element={<AdminLogin />} />
          <Route path="/admin" element={<div>ADMIN PORTAL GRANTED</div>} />
          <Route path="/dashboard" element={<div>PARTICIPANT DASHBOARD TARGET</div>} />
        </Routes>
      </MemoryRouter>
    );
    expect(screen.getByRole('alert')).toHaveTextContent('You do not have permission to access the Admin Portal.');
    expect(screen.getByRole('link', { name: /Go to Participant Dashboard/i })).toHaveAttribute('href', '/dashboard');
    expect(screen.queryByText('ADMIN PORTAL GRANTED')).not.toBeInTheDocument();
    expect(screen.queryByText('2410101')).not.toBeInTheDocument();

    // 3. Deactivated admin fails closed
    AuthContext.useAuth.mockReturnValue({
      ...baseAuth,
      session: { access_token: 'off-jwt', user: { id: 'off-1', email: 'off@bce.edu' } },
      user: { id: 'off-1', email: 'off@bce.edu' },
      profile: { id: 'off-1', role: 'admin', is_active: false },
    });
    rerender(
      <MemoryRouter initialEntries={['/admin-login']}>
        <Routes>
          <Route path="/admin-login" element={<AdminLogin />} />
          <Route path="/admin" element={<div>ADMIN PORTAL GRANTED</div>} />
        </Routes>
      </MemoryRouter>
    );
    expect(screen.getByRole('alert')).toHaveTextContent(/deactivated/i);
    expect(screen.queryByText('ADMIN PORTAL GRANTED')).not.toBeInTheDocument();

    // 4. Missing profile / profileLoadError fails closed
    AuthContext.useAuth.mockReturnValue({
      ...baseAuth,
      session: { access_token: 'nop-jwt', user: { id: 'nop-1', email: 'nop@bce.edu' } },
      user: { id: 'nop-1', email: 'nop@bce.edu' },
      profile: null,
      profileLoadError: true,
    });
    rerender(
      <MemoryRouter initialEntries={['/admin-login']}>
        <Routes>
          <Route path="/admin-login" element={<AdminLogin />} />
          <Route path="/admin" element={<div>ADMIN PORTAL GRANTED</div>} />
        </Routes>
      </MemoryRouter>
    );
    expect(screen.getByRole('alert')).toHaveTextContent('You do not have permission to access the Admin Portal.');
    expect(screen.getByRole('button', { name: /Sign Out/i })).toBeInTheDocument();

    // 5. Authorized admin and coordinator enter cleanly
    for (const allowedRole of ['admin', 'coordinator']) {
      AuthContext.useAuth.mockReturnValue({
        ...baseAuth,
        session: { access_token: `${allowedRole}-jwt`, user: { id: `${allowedRole}-1`, email: `${allowedRole}@bce.edu` } },
        user: { id: `${allowedRole}-1`, email: `${allowedRole}@bce.edu` },
        profile: { id: `${allowedRole}-1`, role: allowedRole, is_active: true },
      });
      rerender(
        <MemoryRouter initialEntries={['/admin-login']}>
          <Routes>
            <Route path="/admin-login" element={<AdminLogin />} />
            <Route path="/admin" element={<div>ADMIN PORTAL GRANTED {allowedRole}</div>} />
          </Routes>
        </MemoryRouter>
      );
      await waitFor(() => {
        expect(screen.getByText(`ADMIN PORTAL GRANTED ${allowedRole}`)).toBeInTheDocument();
      });
    }

    // 6. Entry points exist in Footer and /signin (Navbar Admin Login link was removed in commit a91e4b3)
    AuthContext.useAuth.mockReturnValue(baseAuth);
    rerender(
      <MemoryRouter>
        <NavigationBar />
        <AuthUI initialIsSignIn />
        <Footer />
      </MemoryRouter>
    );
    const adminLoginLinks = screen.getAllByRole('link', { name: /Admin Login/i });
    expect(adminLoginLinks).toHaveLength(1);
    expect(adminLoginLinks[0]).toHaveAttribute('href', '/admin-login');
    expect(screen.getAllByRole('link', { name: /^Admin Panel$/i })).toHaveLength(1);
    expect(screen.getByRole('link', { name: /^Admin Panel$/i })).toHaveAttribute('href', '/admin-login?redirect=/admin');
    expect(screen.getAllByRole('link', { name: /^Staff Attendance$/i })).toHaveLength(1);
    expect(screen.getByRole('link', { name: /^Staff Attendance$/i })).toHaveAttribute('href', '/staff');
    expect(screen.queryByRole('link', { name: /Admin Desk/i })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /^Events$/i })).toHaveAttribute('href', '/events');
    expect(screen.getAllByRole('link', { name: /^Sponsors$/i })[0]).toHaveAttribute('href', '/sponsors');
    expect(screen.getByRole('link', { name: /^Developers$/i })).toHaveAttribute('href', '/developers');
    expect(screen.queryByRole('link', { name: /^Register$/i })).not.toBeInTheDocument();
  });

  test('AuthProvider resolves missing profile fail-closed as profileLoadError without infinite spinner, and Admin blocks sole-factor removal in UI', async () => {
    jest.restoreAllMocks();
    const { AuthProvider, useAuth } = AuthContext;

    supabaseClientModule.__setMockSupabase({
      auth: {
        onAuthStateChange: jest.fn(() => ({ data: { subscription: { unsubscribe: jest.fn() } } })),
        getSession: jest.fn().mockResolvedValue({
          data: { session: { access_token: 'missing-prof-jwt', user: { id: 'orphan-1', email: 'orphan@bce.edu' } } },
          error: null,
        }),
        mfa: {
          getAuthenticatorAssuranceLevel: jest.fn().mockResolvedValue({ data: { currentLevel: 'aal1', nextLevel: 'aal1' } }),
          listFactors: jest.fn().mockResolvedValue({ data: { totp: [] } }),
        },
        signOut: jest.fn().mockResolvedValue({}),
      },
      from: jest.fn(() => ({
        select: jest.fn(() => ({
          eq: jest.fn(() => ({
            maybeSingle: jest.fn().mockResolvedValue({ data: null, error: null }),
          })),
        })),
      })),
    });

    function Probe() {
      const a = useAuth();
      return (
        <div>
          <span data-testid="probe-loading">{String(a.loading)}</span>
          <span data-testid="probe-err">{String(a.profileLoadError)}</span>
        </div>
      );
    }

    render(
      <MemoryRouter>
        <AuthProvider>
          <Probe />
        </AuthProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByTestId('probe-loading')).toHaveTextContent('false');
    });
    expect(screen.getByTestId('probe-err')).toHaveTextContent('true');

    // Note: verifying Admin sole-factor UI guard while documenting client-vs-server boundary cleanly
    jest.spyOn(AuthContext, 'useAuth').mockReturnValue({
      configured: true,
      loading: false,
      session: { access_token: 'aal2-jwt', user: { id: 'sa-1', email: 'sa@bce.edu' } },
      user: { id: 'sa-1', email: 'sa@bce.edu' },
      profile: { id: 'sa-1', full_name: 'Super', role: 'super_admin', is_active: true },
      profileLoadError: false,
      authError: null,
      isPasswordRecovery: false,
      needsMfaChallenge: false,
      aal: { currentLevel: 'aal2', nextLevel: 'aal2' },
      mfaFactors: [{ id: 'totp-only', friendly_name: 'Authenticator', factor_type: 'totp', status: 'verified' }],
      clearAuthError: jest.fn(),
      clearPasswordRecovery: jest.fn(),
      refreshProfile: jest.fn(),
      refreshMfaStatus: jest.fn(),
      signOut: jest.fn(),
    });
    jest.spyOn(supabaseClientModule, 'callEdgeFunction').mockResolvedValue({
      registrations: [],
      pagination: { page: 1, limit: 20, total: 0, total_pages: 1 },
      summary: {},
      audit_logs: [],
      competitions: [],
      accommodation_plans: [],
      staff: [],
      assignments: [],
    });

    render(
      <MemoryRouter initialEntries={['/admin']}>
        <Routes>
          <Route path="/admin" element={<Admin />} />
        </Routes>
      </MemoryRouter>
    );

    fireEvent.click(await screen.findByRole('button', { name: /Security & MFA/i }));
    fireEvent.click(await screen.findByRole('button', { name: /Remove Authenticator/i }));
    expect(await screen.findByText(/Enroll a backup authenticator before removing your sole TOTP factor/i)).toBeInTheDocument();
  });

  test('Admin exposes competition/accommodation editors, audit pagination/filtering, and multi-factor AAL2 selector', async () => {
    const challengeAndVerify = jest.fn().mockResolvedValue({ data: { id: 'ok' }, error: null });
    supabaseClientModule.__setMockSupabase({
      auth: {
        mfa: { challengeAndVerify },
      },
    });

    const refreshMfaStatus = jest.fn().mockResolvedValue(undefined);
    jest.spyOn(AuthContext, 'useAuth').mockReturnValue({
      configured: true,
      loading: false,
      session: { access_token: 'aal1-jwt', user: { id: 'sa-1', email: 'sa@bce.edu' } },
      user: { id: 'sa-1', email: 'sa@bce.edu' },
      profile: { id: 'sa-1', full_name: 'Super Admin', role: 'super_admin', is_active: true },
      profileLoadError: false,
      authError: null,
      isPasswordRecovery: false,
      needsMfaChallenge: true,
      aal: { currentLevel: 'aal1', nextLevel: 'aal2' },
      mfaFactors: [
        { id: 'factor-1', friendly_name: 'Primary Phone', factor_type: 'totp', status: 'verified' },
        { id: 'factor-2', friendly_name: 'Backup Key', factor_type: 'totp', status: 'verified' },
      ],
      clearAuthError: jest.fn(),
      clearPasswordRecovery: jest.fn(),
      refreshProfile: jest.fn(),
      refreshMfaStatus,
      signOut: jest.fn(),
    });

    const { rerender } = render(
      <MemoryRouter>
        <Admin />
      </MemoryRouter>
    );

    const factorSelect = await screen.findByLabelText(/Authenticator Device/i);
    fireEvent.change(factorSelect, { target: { value: 'factor-2' } });
    fireEvent.change(screen.getByLabelText(/Authenticator 6-Digit Code/i), { target: { value: '654321' } });
    fireEvent.click(screen.getByRole('button', { name: /Verify & Unlock Portal/i }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Verify & Unlock Portal/i })).not.toBeDisabled();
    });
    expect(challengeAndVerify).toHaveBeenCalledWith({ factorId: 'factor-2', code: '654321' });
    expect(refreshMfaStatus).toHaveBeenCalled();

    jest.spyOn(AuthContext, 'useAuth').mockReturnValue({
      configured: true,
      loading: false,
      session: { access_token: 'aal2-jwt', user: { id: 'sa-1', email: 'sa@bce.edu' } },
      user: { id: 'sa-1', email: 'sa@bce.edu' },
      profile: { id: 'sa-1', full_name: 'Super Admin', role: 'super_admin', is_active: true },
      profileLoadError: false,
      authError: null,
      isPasswordRecovery: false,
      needsMfaChallenge: false,
      aal: { currentLevel: 'aal2', nextLevel: 'aal2' },
      mfaFactors: [
        { id: 'factor-1', friendly_name: 'Primary Phone', factor_type: 'totp', status: 'verified' },
        { id: 'factor-2', friendly_name: 'Backup Key', factor_type: 'totp', status: 'verified' },
      ],
      clearAuthError: jest.fn(),
      clearPasswordRecovery: jest.fn(),
      refreshProfile: jest.fn(),
      refreshMfaStatus,
      signOut: jest.fn(),
    });

    const edgeSpy = jest.spyOn(supabaseClientModule, 'callEdgeFunction').mockImplementation(async (fnName, opts) => {
      if (fnName === 'get-admin-registrations') {
        return {
          registrations: [],
          pagination: { page: 1, limit: 20, total: 0, total_pages: 1 },
          summary: { total_registrations: 0 },
          analytics: { timezone: 'Asia/Kolkata', kpis: {}, trends: [], competitions_overview: [] },
          audit_logs: [
            {
              id: 1,
              actor_role: 'super_admin',
              action: 'COMPETITION_UPDATED',
              target_table: 'competitions',
              details: { venue: 'Main Hall' },
              created_at: new Date().toISOString(),
            },
          ],
          audit_pagination: { page: Number(opts?.query?.audit_page || 1), limit: 30, total: 45, total_pages: 2 },
        };
      }
      if (fnName === 'manage-competitions') {
        if (opts?.method === 'PATCH') return { ok: true };
        return {
          competitions: [
            {
              id: 'robowar',
              num_id: 1,
              title: 'RoboWar',
              fee_type: 'per_member',
              fee_inr: 50,
              min_team_size: 1,
              max_team_size: 4,
              venue: 'Robotics Arena',
              event_date: 'December 2026',
              event_time: '10:00 AM',
              is_active: true,
            },
          ],
          accommodation_plans: [
            { id: 'both', name: 'Complete Stay', price_per_person_inr: 175, is_active: true },
          ],
        };
      }
      if (fnName === 'manage-admins') {
        return { staff: [], assignments: [] };
      }
      return {};
    });

    rerender(
      <MemoryRouter>
        <Admin />
      </MemoryRouter>
    );

    fireEvent.click(await screen.findByRole('button', { name: /Competitions & Tariffs/i }));

    // Global Registration & Team Pass Pricing editor (Super Admin)
    fireEvent.change(await screen.findByLabelText(/First Pass Fee \(INR\)/i), { target: { value: '300' } });
    fireEvent.change(screen.getByLabelText(/Repeat Pass Fee \(INR\)/i), { target: { value: '120' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Pass Pricing/i }));

    expect(await screen.findByText(/Updated global pass pricing \(1st Pass: ₹300, Repeat Pass: ₹120\)/i)).toBeInTheDocument();
    expect(edgeSpy).toHaveBeenCalledWith('manage-competitions', {
      method: 'PATCH',
      body: {
        target: 'pricing_settings',
        first_team_fee_inr: 300,
        repeat_team_fee_inr: 120,
      },
    });

    // Competition editor sends only changed fields and omits per-competition fee inputs
    fireEvent.click(await screen.findByRole('button', { name: /Edit RoboWar/i }));

    fireEvent.change(await screen.findByLabelText(/^Venue$/i), { target: { value: 'Central Ground' } });
    expect(screen.queryByLabelText(/^Fee \(INR\)$/i)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Save Competition/i }));

    expect(await screen.findByText(/Saved details for RoboWar/i)).toBeInTheDocument();
    expect(edgeSpy).toHaveBeenCalledWith('manage-competitions', {
      method: 'PATCH',
      body: {
        id: 'robowar',
        venue: 'Central Ground',
      },
    });
    expect(screen.queryByRole('button', { name: /Save Competition/i })).not.toBeInTheDocument();

    fireEvent.click(await screen.findByRole('button', { name: /Edit Complete Stay/i }));
    fireEvent.change(await screen.findByLabelText(/Tariff \/ Person \(INR\)/i), { target: { value: '200' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Tariff/i }));

    expect(await screen.findByText(/Updated tariff for Complete Stay/i)).toBeInTheDocument();
    expect(edgeSpy).toHaveBeenCalledWith('manage-competitions', {
      method: 'PATCH',
      body: { target: 'accommodation', id: 'both', price_per_person_inr: 200 },
    });
    expect(screen.queryByRole('button', { name: /Save Tariff/i })).not.toBeInTheDocument();

    fireEvent.click(await screen.findByRole('button', { name: /Audit Logs/i }));
    fireEvent.change(await screen.findByLabelText(/Filter audit logs by action/i), { target: { value: 'COMPETITION_UPDATED' } });
    await waitFor(() => {
      expect(edgeSpy).toHaveBeenCalledWith(
        'get-admin-registrations',
        expect.objectContaining({
          query: expect.objectContaining({ audit_action: 'COMPETITION_UPDATED', audit_page: 1 }),
        }),
      );
    });
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /^Next$/i })).not.toBeDisabled();
    });

    fireEvent.click(screen.getByRole('button', { name: /^Next$/i }));
    expect(await screen.findByText(/Page 2 of 2/i)).toBeInTheDocument();
    expect(edgeSpy).toHaveBeenCalledWith(
      'get-admin-registrations',
      expect.objectContaining({
        query: expect.objectContaining({ audit_action: 'COMPETITION_UPDATED', audit_page: 2 }),
      }),
    );
  }, 15000);

  test('Admin fails closed when mfaLoadError is true even if staff profile is active', () => {
    jest.spyOn(AuthContext, 'useAuth').mockReturnValue({
      configured: true,
      loading: false,
      session: { access_token: 'fake-jwt', user: { id: 'admin-1', email: 'admin@example.com' } },
      user: { id: 'admin-1', email: 'admin@example.com' },
      profile: { id: 'admin-1', role: 'super_admin', email: 'admin@example.com', is_active: true },
      profileLoadError: false,
      mfaLoadError: true,
      isPasswordRecovery: false,
      needsMfaChallenge: false,
      aal: { currentLevel: null, nextLevel: null },
      mfaFactors: [],
      clearPasswordRecovery: jest.fn(),
      refreshProfile: jest.fn(),
      refreshMfaStatus: jest.fn(),
      signOut: jest.fn(),
    });

    render(
      <MemoryRouter>
        <Admin />
      </MemoryRouter>
    );

    expect(screen.getByText(/Unable to Verify Account Role/i)).toBeInTheDocument();
  });

  test('Register honors ?arena and ?plan deep links and blocks UPI checkout when server upi_payment.configured=false', async () => {
    jest.spyOn(AuthContext, 'useAuth').mockReturnValue({
      configured: true,
      loading: false,
      session: { access_token: 'fake-jwt', user: { id: 'u1', email: 'u1@example.com' } },
      user: { id: 'u1', email: 'u1@example.com' },
      profile: {
        id: 'u1',
        role: 'participant',
        email: 'u1@example.com',
        full_name: 'Deep Link Delegate',
        roll_number: '24103123999',
        phone: '9876543210',
        college: 'Bhagalpur College of Engineering, Bhagalpur',
        branch: 'CSE',
        year_of_study: '3rd Year',
        tshirt_size: 'L',
        is_active: true,
      },
      isPasswordRecovery: false,
      clearPasswordRecovery: jest.fn(),
      refreshProfile: jest.fn().mockResolvedValue({ id: 'u1' }),
      signOut: jest.fn(),
    });

    jest.spyOn(supabaseClientModule, 'callEdgeFunction').mockResolvedValue({
      registration: {
        id: 'reg-unconf-1',
        pass_code: 'TR26-UNCONF01',
        full_name: 'Deep Link Delegate',
        primary_arena_id: 'hackathon',
        team_size: 1,
        accommodation_id: 'both',
        computed_total_inr: 225,
        status: 'PENDING_PAYMENT',
      },
      upi_payment: {
        configured: false,
        vpa: null,
        payee_name: 'Technoriti 2026 BCE',
      },
    });

    render(
      <MemoryRouter initialEntries={['/register?arena=hackathon&plan=both']}>
        <Register />
      </MemoryRouter>
    );

    // Step 1 -> Step 2: verify ?arena=hackathon pre-selection
    await fillDelegateStepAndAdvance({ fullName: 'Deep Link Delegate', rollNumber: '24103123999' });
    expect(screen.getByDisplayValue(/Hackathon/i)).toBeInTheDocument();

    // Step 2 -> Step 3: verify ?plan=both pre-selection, select 1 Day, then Step 4 and submit
    fireEvent.click(screen.getByRole('button', { name: /Next/i }));
    await screen.findByText(/03 \/\/ Campus Accommodation/i);
    const bothRadio = document.querySelector('input[name="accommodation"][value="both"]');
    expect(bothRadio?.checked).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: /^1 Day$/i }));

    fireEvent.click(screen.getByRole('button', { name: /Next/i }));
    const submitBtn = await screen.findByRole('button', { name: /PROCEED TO PAYMENT GATEWAY/i });
    fireEvent.click(submitBtn);

    expect(await screen.findByText('TR26-UNCONF01')).toBeInTheDocument();
    expect(screen.queryByAltText('UPI Payment QR Code')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /SUBMIT UTR FOR VERIFICATION/i })).toBeDisabled();
  });

  test('Admin (non-super_admin) can edit all event fields including prizes, team limits, coordinators, and FAQs', async () => {
    jest.spyOn(AuthContext, 'useAuth').mockReturnValue({
      configured: true,
      loading: false,
      session: { access_token: 'admin-jwt', user: { id: 'admin-1', email: 'admin@bce.ac.in' } },
      user: { id: 'admin-1', email: 'admin@bce.ac.in' },
      profile: { id: 'admin-1', role: 'admin', email: 'admin@bce.ac.in', full_name: 'Event Admin', is_active: true },
      authError: null,
      isPasswordRecovery: false,
      needsMfaChallenge: false,
      aal: { currentLevel: 'aal2', nextLevel: 'aal2' },
      mfaFactors: [{ id: 'factor-1', friendly_name: 'Authenticator', factor_type: 'totp', status: 'verified' }],
      clearAuthError: jest.fn(),
      clearPasswordRecovery: jest.fn(),
      refreshProfile: jest.fn(),
      refreshMfaStatus: jest.fn(),
      signOut: jest.fn(),
    });

    const edgeSpy = jest.spyOn(supabaseClientModule, 'callEdgeFunction').mockImplementation(async (fnName, opts) => {
      if (fnName === 'get-admin-registrations') {
        return {
          registrations: [],
          pagination: { page: 1, limit: 20, total: 0, total_pages: 1 },
          summary: { total_registrations: 0 },
          analytics: { timezone: 'Asia/Kolkata', kpis: {}, trends: [], competitions_overview: [] },
          audit_logs: [],
          audit_pagination: { page: 1, limit: 30, total: 0, total_pages: 1 },
        };
      }
      if (fnName === 'manage-competitions') {
        if (opts?.method === 'PATCH') return { ok: true };
        return {
          competitions: [
            {
              id: 'hurdlemania',
              num_id: 7,
              title: 'Hurdle-Mania',
              category: 'Robotics & Hardware',
              category_id: 'robotics',
              description: 'Original rover obstacle description.',
              min_team_size: 2,
              max_team_size: 4,
              prize_pool: '₹5,000',
              first_prize: '₹3,000',
              second_prize: '₹2,000',
              third_prize: 'Certificate of Excellence',
              venue: 'Central Courtyard Track, BCE Bhagalpur',
              event_date: 'January 2027',
              event_time: '12:00 PM',
              coordinator: 'Ashish Kumar / Suraj Kumar',
              coordinator_phone: '7903456789 / 9876543210',
              cover_img: 'https://example.com/hurdle.jpg',
              faq_questions: ['Old Question?'],
              faq_answers: ['Old Answer.'],
              is_active: true,
            },
          ],
          accommodation_plans: [],
          pricing_settings: { id: 'default', first_team_fee_inr: 250, repeat_team_fee_inr: 100 },
        };
      }
      return {};
    });

    render(
      <MemoryRouter>
        <Admin />
      </MemoryRouter>
    );

    fireEvent.click(await screen.findByRole('button', { name: /Competitions & Tariffs/i }));
    fireEvent.click(await screen.findByRole('button', { name: /Edit Hurdle-Mania/i }));

    fireEvent.change(await screen.findByLabelText(/^Title$/i), { target: { value: 'Hurdle-Mania Pro' } });
    fireEvent.change(screen.getByLabelText(/^Description$/i), { target: { value: 'Updated obstacle challenge rules and terrain specs.' } });
    fireEvent.change(screen.getByLabelText(/^Total Prize Pool$/i), { target: { value: '₹10,000' } });
    fireEvent.change(screen.getByLabelText(/^1st Prize$/i), { target: { value: '₹6,000' } });
    fireEvent.change(screen.getByLabelText(/^2nd Prize$/i), { target: { value: '₹3,000' } });
    fireEvent.change(screen.getByLabelText(/^3rd Prize \/ Recognition$/i), { target: { value: '₹1,000' } });
    fireEvent.change(screen.getByLabelText(/^Min Team Size$/i), { target: { value: '1' } });
    fireEvent.change(screen.getByLabelText(/^Max Team Size$/i), { target: { value: '5' } });
    fireEvent.change(screen.getByLabelText(/^Coordinator Name\(s\)$/i), { target: { value: 'Ravi Kumar' } });
    fireEvent.change(screen.getByLabelText(/^Coordinator Phone\(s\)$/i), { target: { value: '9876501234' } });
    fireEvent.change(screen.getByLabelText(/^Question$/i), { target: { value: 'What is the weight cap?' } });
    fireEvent.change(screen.getByLabelText(/^Answer \/ Rule Details$/i), { target: { value: 'Maximum 4 kg weight.' } });

    expect(screen.queryByLabelText(/^Fee \(INR\)$/i)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Save Competition/i }));

    expect(await screen.findByText(/Saved details for Hurdle-Mania Pro/i)).toBeInTheDocument();
    expect(edgeSpy).toHaveBeenCalledWith('manage-competitions', {
      method: 'PATCH',
      body: {
        id: 'hurdlemania',
        title: 'Hurdle-Mania Pro',
        description: 'Updated obstacle challenge rules and terrain specs.',
        min_team_size: 1,
        max_team_size: 5,
        prize_pool: '₹10,000',
        first_prize: '₹6,000',
        second_prize: '₹3,000',
        third_prize: '₹1,000',
        coordinator: 'Ravi Kumar',
        coordinator_phone: '9876501234',
        faq_questions: ['What is the weight cap?'],
        faq_answers: ['Maximum 4 kg weight.'],
      },
    });
  });

  test('Events catalog exposes all 26 official 2K27 Technoriti competitions across the 5 categories with PDF metadata', () => {
    const { competitionsList, getLensSlides, getHaloReelItems, getCinematicItems } = require('./content/events');
    expect(competitionsList).toHaveLength(26);
    const titles = new Set(competitionsList.map((c) => c.title));
    [
      'The Limited-AI Hackathon',
      'Code Chaos',
      'The Coding Quiz Challenge',
      'Cybersecurity Capture The Flag (CTF)',
      'The Open Innovation Challenge',
      'The Maze Solver',
      'Hurdle-Mania: A Robotics Challenge',
      'Line Follower Robo-Race',
      'Circuit Innovators Challenge',
      'MATLAB Challenge',
      'RoboSoccer - Robotics Football',
      'Robo Sumo Tournament - Heavy Robotics / Combat',
      'Robo-War',
      'BRIDGE IT - Load Bearing Challenge',
      'BUILD IT - Tower Challenge',
      'SEISMIC SURVIVOR - Earthquake-Proof Building',
      'RC Thrust Challenge - Aerospace / Propulsion',
      'SolidWorks Design Challenge - CAD / Mechanical Design',
      'Quiz Competition',
      'PaintBall and Fun Event',
      'Nukkad Natak',
      'Singing (Solo / Group)',
      'Dance (Solo / Group)',
      'FreeFire E-Sports',
      'BGMI E-Sports',
      'Chess.com E-Sports',
    ].forEach((expectedTitle) => {
      expect(titles.has(expectedTitle)).toBe(true);
    });
    for (const forbidden of ['Singing - Solo', 'Singing - Group', 'Dance - Solo', 'Dance - Group', 'The RC Plane Challenge', 'GEO-STRUCT: Disaster & Plate Dynamics', 'Debate Competition']) {
      expect(titles.has(forbidden)).toBe(false);
    }
    for (const c of competitionsList) {
      expect(c.duration).toBeTruthy();
      expect(c.department).toBeTruthy();
      expect(c.team_size).toBeTruthy();
      expect(c.event_date).toMatch(/^Day [123]\s*·/i);
      expect(c.event_time).toMatch(/(AM|PM)/);
      expect(c.venue).toBeTruthy();
    }
    const { timelineEvents } = require('./content/event_timeline');
    const faqs = require('./content/faq').default;
    const sliderText = require('./content/slider_texts').default;
    expect(timelineEvents).toHaveLength(26);
    for (const item of timelineEvents) {
      expect(item.badge).toMatch(/Day [123]/i);
      expect(['The RC Plane Challenge', 'GEO-STRUCT: Disaster & Plate Dynamics', 'Debate Competition']).not.toContain(item.title);
    }
    expect(faqs.find((f) => f.category === 'COMPETITIONS')?.answer).not.toMatch(/RC Plane|GEO-STRUCT|Debate/i);
    expect(sliderText.join(' ')).not.toMatch(/RC PLANE|GEO-STRUCT|DEBATE/i);
    expect(getLensSlides(competitionsList)).toHaveLength(26);
    expect(getHaloReelItems(competitionsList)).toHaveLength(26);
    expect(getCinematicItems(competitionsList)).toHaveLength(26);
    const ffHalo = getHaloReelItems(competitionsList).find((item) => item.id === 'freefire');
    const ffCinematic = getCinematicItems(competitionsList).find((item) => item.rawId === 'freefire');
    expect(ffHalo?.videoSrc).toMatch(/\/videos\/freefire-showcase\.mp4$/);
    expect(ffHalo?.src).toMatch(/\/videos\/freefire-poster\.webp$/);
    expect(ffCinematic?.videoSrc).toMatch(/\/videos\/freefire-showcase\.mp4$/);
    const bgmiHalo = getHaloReelItems(competitionsList).find((item) => item.id === 'bgmi');
    const bgmiCinematic = getCinematicItems(competitionsList).find((item) => item.rawId === 'bgmi');
    expect(bgmiHalo?.videoSrc).toMatch(/\/videos\/bgmi-showcase\.mp4$/);
    expect(bgmiHalo?.src).toMatch(/\/videos\/bgmi-poster\.webp$/);
    expect(bgmiCinematic?.videoSrc).toMatch(/\/videos\/bgmi-showcase\.mp4$/);
    const chessHalo = getHaloReelItems(competitionsList).find((item) => item.id === 'chesscom');
    const chessCinematic = getCinematicItems(competitionsList).find((item) => item.rawId === 'chesscom');
    expect(chessHalo?.videoSrc).toMatch(/\/videos\/chess-showcase\.mp4$/);
    expect(chessHalo?.src).toMatch(/\/videos\/chess-poster\.webp$/);
    expect(chessCinematic?.videoSrc).toMatch(/\/videos\/chess-showcase\.mp4$/);
    const danceHalo = getHaloReelItems(competitionsList).find((item) => item.id === 'dancing');
    const danceCinematic = getCinematicItems(competitionsList).find((item) => item.rawId === 'dancing');
    expect(danceHalo?.videoSrc).toMatch(/\/videos\/dance-showcase\.mp4$/);
    expect(danceHalo?.src).toMatch(/\/videos\/dance-poster\.webp$/);
    expect(danceCinematic?.videoSrc).toMatch(/\/videos\/dance-showcase\.mp4$/);
    const codeHalo = getHaloReelItems(competitionsList).find((item) => item.id === 'codechaos');
    const codeCinematic = getCinematicItems(competitionsList).find((item) => item.rawId === 'codechaos');
    expect(codeHalo?.videoSrc).toMatch(/\/videos\/codechaos-showcase\.mp4$/);
    expect(codeHalo?.src).toMatch(/\/videos\/codechaos-poster\.webp$/);
    expect(codeCinematic?.videoSrc).toMatch(/\/videos\/codechaos-showcase\.mp4$/);

    const ctfHalo = getHaloReelItems(competitionsList).find((item) => item.id === 'cyberctf');
    const ctfCinematic = getCinematicItems(competitionsList).find((item) => item.rawId === 'cyberctf');
    expect(ctfHalo?.videoSrc).toMatch(/\/videos\/cyberctf-showcase\.mp4$/);
    expect(ctfHalo?.src).toMatch(/\/videos\/cyberctf-poster\.webp$/);
    expect(ctfCinematic?.videoSrc).toMatch(/\/videos\/cyberctf-showcase\.mp4$/);

    const hackHalo = getHaloReelItems(competitionsList).find((item) => item.id === 'hackathon');
    const hackCinematic = getCinematicItems(competitionsList).find((item) => item.rawId === 'hackathon');
    expect(hackHalo?.videoSrc).toMatch(/\/videos\/hackathon-showcase\.mp4$/);
    expect(hackHalo?.src).toMatch(/\/videos\/hackathon-poster\.webp$/);
    expect(hackCinematic?.videoSrc).toMatch(/\/videos\/hackathon-showcase\.mp4$/);

    const quizHalo = getHaloReelItems(competitionsList).find((item) => item.id === 'codingquiz');
    const quizCinematic = getCinematicItems(competitionsList).find((item) => item.rawId === 'codingquiz');
    expect(quizHalo?.videoSrc).toMatch(/\/videos\/codingquiz-showcase\.mp4$/);
    expect(quizHalo?.src).toMatch(/\/videos\/codingquiz-poster\.webp$/);
    expect(quizCinematic?.videoSrc).toMatch(/\/videos\/codingquiz-showcase\.mp4$/);

    // Standard 250/100 pricing_settings applies uniformly to all events including openinnovation & paintball
    const computeFee = (count, hasPaidFirst = false) =>
      count <= 0 ? 0 : (hasPaidFirst ? 100 : 250) + Math.max(0, count - 1) * 100;
    expect(computeFee(1)).toBe(250);
    expect(computeFee(2)).toBe(350);
    expect(computeFee(3)).toBe(450);
    expect(competitionsList.find((c) => c.id === 'openinnovation')?.fee_inr).toBe(0);
    expect(competitionsList.find((c) => c.id === 'paintball')?.fee_inr).toBe(0);
  });

  test('Events page visibly renders all 5 category pills and category section headers', () => {
    const Events = require('./screens/Events').default;
    render(
      <MemoryRouter>
        <Events />
      </MemoryRouter>
    );

    expect(screen.getByRole('button', { name: /All Competitions \(26\)/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /01 · CODING & CYBERSECURITY \(4\)/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /02 · ROBOTICS & HARDWARE \(9\)/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /03 · DESIGN, CIVIL & MECHANICAL \(5\)/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /04 · CULTURAL & LITERARY ARENA \(5\)/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /05 · ESPORTS & GAMING \(3\)/i })).toBeInTheDocument();

    expect(screen.getByRole('heading', { name: /Coding & Cybersecurity/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Robotics & Hardware/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Design, Civil & Mechanical/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Cultural & Literary Arena/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Esports & Gaming/i })).toBeInTheDocument();
  });

  test('Dashboard Edit Registration checks unique team name per event and shows Not Available when already taken', async () => {
    jest.spyOn(AuthContext, 'useAuth').mockReturnValue({
      configured: true,
      loading: false,
      session: { access_token: 'fake-jwt', user: { id: 'u-team-1', email: 'leader@bce.ac.in' } },
      user: { id: 'u-team-1', email: 'leader@bce.ac.in' },
      profile: {
        id: 'u-team-1',
        role: 'participant',
        email: 'leader@bce.ac.in',
        full_name: 'Team Leader',
        roll_number: '24103123010',
        phone: '9876543210',
        college: 'Bhagalpur College of Engineering, Bhagalpur',
        branch: 'CSE',
        year_of_study: '3rd Year',
        tshirt_size: 'L',
      },
      isPasswordRecovery: false,
      clearPasswordRecovery: jest.fn(),
      refreshProfile: jest.fn(),
      signOut: jest.fn(),
    });

    jest.spyOn(supabaseClientModule, 'checkTeamNameAvailability').mockImplementation(async (name) => {
      if (String(name).toLowerCase() === 'existing squad') {
        return { available: false, conflicting_competition_ids: ['hackathon'] };
      }
      return { available: true, conflicting_competition_ids: [] };
    });

    jest.spyOn(supabaseClientModule, 'callEdgeFunction').mockResolvedValue({
      registrations: [
        {
          id: 'reg-team-1',
          pass_code: 'TR27-TEAM0001',
          full_name: 'Team Leader',
          roll_number: '24103123010',
          phone: '9876543210',
          college: 'Bhagalpur College of Engineering, Bhagalpur',
          branch: 'CSE',
          year_of_study: '3rd Year',
          team_name: 'Alpha Squad',
          primary_arena_id: 'hackathon',
          primary_competition: { title: 'The Limited-AI Hackathon' },
          team_size: 2,
          accommodation_id: 'none',
          computed_total_inr: 250,
          status: 'PENDING_PAYMENT',
          arenas: [{ competition_id: 'hackathon', is_primary: true }],
          payments: [],
        },
      ],
      upi_config: { vpa: 'bcebhagalpur@upi', payee_name: 'Technoriti 2027 BCE' },
    });

    render(
      <MemoryRouter>
        <Dashboard />
      </MemoryRouter>
    );

    expect(await screen.findByText(/Team: Alpha Squad/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Edit Registration/i }));

    const teamInput = await screen.findByLabelText(/Team Name \*/i);
    expect(teamInput).toHaveValue('Alpha Squad');

    fireEvent.change(teamInput, { target: { value: 'Existing Squad' } });

    await waitFor(() => {
      expect(screen.getByText(/Not Available — already taken in The Limited-AI Hackathon/i)).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: /Save Changes/i })).toBeDisabled();

    fireEvent.change(teamInput, { target: { value: 'Fresh Phoenix' } });
    await waitFor(() => {
      expect(screen.getByText(/Available in The Limited-AI Hackathon/i)).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: /Save Changes/i })).toBeEnabled();
  });

  test('Registration gate defaults open for DB-controlled pricing_settings, and closing registration shows "Registrations open soon" and blocks sign-up, register, join, and payment', async () => {
    delete process.env.REACT_APP_REGISTRATION_OPEN;
    expect(supabaseClientModule.isRegistrationOpen()).toBe(true);

    process.env.REACT_APP_REGISTRATION_OPEN = 'false';
    expect(supabaseClientModule.isRegistrationOpen()).toBe(false);

    // 1. AuthUI Sign Up blocked, Sign In still allowed when DB registrationOpen is false
    jest.spyOn(AuthContext, 'useAuth').mockReturnValue({
      configured: true,
      loading: false,
      session: null,
      user: null,
      profile: null,
      authError: null,
      isPasswordRecovery: false,
      needsMfaChallenge: false,
      mfaFactors: [],
      clearAuthError: jest.fn(),
      clearPasswordRecovery: jest.fn(),
      refreshProfile: jest.fn(),
      refreshMfaStatus: jest.fn(),
      signOut: jest.fn(),
    });
    const { unmount: unmountAuth } = render(<AuthUI initialIsSignIn={false} />);
    expect(screen.getByText(/Registrations open soon/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Continue$/i })).toBeDisabled();
    unmountAuth();

    const { unmount: unmountSignIn } = render(<AuthUI initialIsSignIn={true} />);
    expect(screen.getByText(/Registrations open soon/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Continue$/i })).toBeEnabled();
    unmountSignIn();

    // 2. Register page shows "Registrations open soon" and blocks registration
    const callEdgeSpy = jest.spyOn(supabaseClientModule, 'callEdgeFunction').mockResolvedValue({
      registrations: [
        {
          id: 'reg-closed-1',
          pass_code: 'TR27-CLOSED01',
          full_name: 'Closed Tester',
          primary_arena_id: 'hackathon',
          primary_competition: { title: 'The Limited-AI Hackathon' },
          team_size: 1,
          computed_total_inr: 250,
          status: 'PENDING_PAYMENT',
          arenas: [{ competition_id: 'hackathon', is_primary: true }],
          payments: [],
        },
      ],
      upi_config: { configured: true, vpa: 'bcebhagalpur@upi', payee_name: 'Technoriti 2027 BCE' },
    });
    AuthContext.useAuth.mockReturnValue({
      configured: true,
      loading: false,
      session: { access_token: 'tok-user', user: { id: 'u-closed', email: 'u@bce.edu' } },
      user: { id: 'u-closed', email: 'u@bce.edu' },
      profile: {
        id: 'u-closed',
        role: 'participant',
        email: 'u@bce.edu',
        full_name: 'Closed Tester',
        roll_number: '24103123998',
        phone: '9876543210',
        college: 'Bhagalpur College of Engineering, Bhagalpur',
        branch: 'CSE',
        year_of_study: '1st Year',
        tshirt_size: 'M',
        is_active: true,
      },
      isPasswordRecovery: false,
      clearPasswordRecovery: jest.fn(),
      refreshProfile: jest.fn(),
      signOut: jest.fn(),
    });
    const { unmount: unmountReg } = render(
      <MemoryRouter>
        <Register />
      </MemoryRouter>,
    );
    expect(screen.getAllByText(/Registrations open soon/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByRole('button', { name: /Next/i })).toBeDisabled();
    unmountReg();

    // 3. Dashboard blocks Join Team and Payment when registration is closed
    render(
      <MemoryRouter>
        <Dashboard />
      </MemoryRouter>,
    );
    expect(await screen.findByText(/TR27-CLOSED01/i)).toBeInTheDocument();
    expect(screen.getAllByText(/Registrations open soon/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByRole('button', { name: /Join Team/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /Pay .*Submit/i })).toBeDisabled();
    expect(callEdgeSpy).not.toHaveBeenCalledWith('join-registration', expect.anything());
    expect(callEdgeSpy).not.toHaveBeenCalledWith('submit-utr', expect.anything());
  });

  test('FAQ accordions toggle state, ButtonWithIcon wraps on mobile, Downloads reports real errors, and Events warns on fallback', async () => {
    // 1. FAQ accordions toggle via React state (no Bootstrap JS required)
    const { container: faqHomeContainer } = render(
      <OneFaqQuestionHome id="test-home" heading="Home FAQ?" body="Home Answer" />,
    );
    const homeBtn = screen.getByRole('button', { name: /Home FAQ\?/i });
    expect(homeBtn).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(homeBtn);
    expect(homeBtn).toHaveAttribute('aria-expanded', 'true');
    expect(faqHomeContainer.querySelector('.accordion-collapse.show')).toBeInTheDocument();

    const { container: faqEventContainer } = render(
      <OneFaqQuestion id="test-ev" heading="Event FAQ?" body="Event Answer" />,
    );
    const evBtn = screen.getByRole('button', { name: /Event FAQ\?/i });
    expect(evBtn).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(evBtn);
    expect(evBtn).toHaveAttribute('aria-expanded', 'true');
    expect(faqEventContainer.querySelector('.accordion-collapse.show')).toBeInTheDocument();

    // 2. ButtonWithIcon allows wrapping on narrow mobile cards
    const btnScss = fs.readFileSync(path.join(process.cwd(), 'src', 'components', 'ui', 'ButtonWithIcon.scss'), 'utf8');
    expect(btnScss).not.toContain('white-space: nowrap');
    expect(btnScss).toContain('max-width: 100%');

    // 3. Downloads: shows error instead of "Downloads Coming Soon" when fetch fails, and never fakes "Downloaded"
    supabaseClientModule.__setMockSupabase({ auth: {} });
    jest.spyOn(supabaseClientModule, 'fetchPublicOfficialDocuments').mockResolvedValueOnce({
      data: [],
      error: new Error('network down'),
    });
    const { unmount: unmountDl1 } = render(
      <MemoryRouter>
        <Downloads />
      </MemoryRouter>,
    );
    expect(await screen.findByRole('alert')).toHaveTextContent(/Unable to load official documents/i);
    expect(screen.queryByText(/Downloads Coming Soon/i)).not.toBeInTheDocument();
    unmountDl1();

    jest.spyOn(supabaseClientModule, 'fetchPublicOfficialDocuments').mockResolvedValueOnce({
      data: [
        {
          id: 'doc-1',
          title: 'Official Circular',
          category: 'Notice',
          storage_path: 'circular.docx',
          file_name: 'circular.docx',
          format_label: 'DOCX',
        },
      ],
      error: null,
    });
    const origFetch = global.fetch;
    global.fetch = jest.fn().mockResolvedValueOnce({ ok: false, status: 404, headers: { get: () => 'text/html' } });
    try {
      const { unmount: unmountDl2 } = render(
        <MemoryRouter>
          <Downloads />
        </MemoryRouter>,
      );
      await screen.findByRole('heading', { name: 'Official Circular' });
      const dlButtons = screen.getAllByRole('button', { name: /^Download Official Circular$/i });
      fireEvent.click(dlButtons[0]);
      expect(await screen.findByRole('alert')).toHaveTextContent(/Could not download/i);
      expect(screen.queryByText(/^Downloaded$/i)).not.toBeInTheDocument();
      unmountDl2();
    } finally {
      global.fetch = origFetch;
    }

    // 4. Events warns visibly when live catalog fetch fails (when configured)
    jest.spyOn(supabaseClientModule, 'fetchPublicCompetitionsCatalog').mockResolvedValueOnce({
      data: [],
      error: new Error('catalog offline'),
    });
    const { unmount: unmountEvErr } = render(
      <MemoryRouter>
        <Events />
      </MemoryRouter>,
    );
    expect(await screen.findByText(/Live competition catalog could not be refreshed/i)).toBeInTheDocument();
    unmountEvErr();

    // 5. Info-only mode (no Supabase configured): Downloads & Events show calm coming-soon / schedule-may-change copy, not errors
    supabaseClientModule.__setMockSupabase(null);
    const { unmount: unmountDlInfo } = render(
      <MemoryRouter>
        <Downloads />
      </MemoryRouter>,
    );
    expect(await screen.findByText(/The Limited-AI Hackathon — Rulebook/i)).toBeInTheDocument();
    expect(screen.queryByText(/Unable to Load Official Documents/i)).not.toBeInTheDocument();
    unmountDlInfo();

    render(
      <MemoryRouter>
        <Events />
      </MemoryRouter>,
    );
    expect(await screen.findByText(/Schedule and fees may change/i)).toBeInTheDocument();
  }, 15000);

  test('Accommodation discounts, developer placeholder image, and .htaccess local-file guard', () => {
    const pricingSrc = fs.readFileSync(path.join(process.cwd(), 'src', 'components', 'ui', 'pricing-02.tsx'), 'utf8');
    expect(pricingSrc).not.toContain('₹150 off');
    expect(pricingSrc).not.toContain('₹250 off');

    const faqSrc = fs.readFileSync(path.join(process.cwd(), 'src', 'content', 'faq.jsx'), 'utf8');
    expect(faqSrc).not.toContain('group discounts');

    const devSrc = fs.readFileSync(path.join(process.cwd(), 'src', 'screens', 'Developers.tsx'), 'utf8');
    expect(devSrc).not.toContain('work-5.webp');

    const htaccess = fs.readFileSync(path.join(process.cwd(), 'public', '.htaccess'), 'utf8');
    expect(htaccess).toContain('RewriteCond %{REQUEST_FILENAME} !-f');
    expect(htaccess).toContain('RewriteCond %{REQUEST_FILENAME} !-d');
  });

  test('Stale UPI defaults, 2026/old-event copy, and dummy coordinator phone numbers are removed', () => {
    expect(supabaseClientModule.UPI_CONFIG.vpa).toBe('');
    expect(supabaseClientModule.UPI_CONFIG.payeeName).not.toContain('2026');

    const sponsorsSrc = fs.readFileSync(path.join(process.cwd(), 'src', 'screens', 'Sponsors.jsx'), 'utf8');
    expect(sponsorsSrc).not.toContain('Forensic Hackathon');
    expect(sponsorsSrc).not.toContain('RoboWar');

    const footerSrc = fs.readFileSync(path.join(process.cwd(), 'src', 'components', 'Footer.jsx'), 'utf8');
    expect(footerSrc).not.toContain('© 2026');

    const adminSrc = fs.readFileSync(path.join(process.cwd(), 'src', 'screens', 'Admin.jsx'), 'utf8');
    expect(adminSrc).not.toContain("TECHNORITI '26");
    expect(adminSrc).not.toContain('RoboWar');
    expect(adminSrc).not.toContain('technoriti26-');

    const { competitionsList } = require('./content/events');
    const dummyNums = [
      '9876543210',
      '7890123456',
      '8901234567',
      '9123456789',
      '8765432109',
      '9334567812',
      '8210987654',
      '9876123450',
      '7890564321',
      '7654321098',
      '8901234578',
      '8210987644',
      '9431234590',
      '9123456711',
      '8210987611',
      '9431234568',
      '8765432101',
      '9876543212',
      '8901234599',
      '7856341290',
      '9431876523',
      '7903456789',
    ];
    for (const comp of competitionsList) {
      for (const bad of dummyNums) {
        expect(comp.coordinator_phone || '').not.toContain(bad);
      }
    }
  });

  test('Hero renders only active theme video, campus-stay-video stays compressed, 236653.mp4 & IntroOverlay SVG animation', () => {
    const { container } = render(
      <TitleJumbotron bigHeader="TEST" bigHeaderCaps="HERO" subtitle="Sub" />,
    );
    expect(container.querySelectorAll('video').length).toBe(1);

    const campusStayBytes = fs.statSync(path.join(process.cwd(), 'public', 'campus-stay-video.mp4')).size;
    const lightHeroBytes = fs.statSync(path.join(process.cwd(), 'public', '236653.mp4')).size;
    expect(campusStayBytes).toBeLessThanOrEqual(4 * 1024 * 1024);
    expect(lightHeroBytes).toBe(4847845);

    const introSrc = fs.readFileSync(path.join(process.cwd(), 'src', 'components', 'IntroOverlay.jsx'), 'utf8');
    const durationMatch = introSrc.match(/const INTRO_DURATION_MS\s*=\s*(\d+)/);
    const fallbackMatch = introSrc.match(/const FALLBACK_TIMEOUT_MS\s*=\s*(\d+)/);
    expect(durationMatch).not.toBeNull();
    expect(Number(durationMatch[1])).toBeGreaterThanOrEqual(3500);
    expect(fallbackMatch).not.toBeNull();
    expect(Number(fallbackMatch[1])).toBeGreaterThanOrEqual(Number(durationMatch[1]));
    expect(Number(fallbackMatch[1])).toBeLessThanOrEqual(10000);
    expect(introSrc).toContain('technoriti-intro-logo');
    expect(introSrc).toContain('WORDMARK_GLYPHS');
  });

  test('IntroOverlay renders animated emblem and restores body overflow on Escape, Skip, or fallback timer', () => {
    const { IntroOverlay } = require('./components/IntroOverlay');
    const { MotionProvider } = require('./context/MotionContext');
    const { ThemeProvider } = require('./context/ThemeContext');

    jest.useFakeTimers();
    try {
      const { unmount: uDisabled } = render(
        <ThemeProvider>
          <MotionProvider>
            <IntroOverlay disabled />
          </MotionProvider>
        </ThemeProvider>,
      );
      expect(screen.queryByRole('button', { name: /Skip intro/i })).not.toBeInTheDocument();
      expect(document.body.style.overflow).toBe('');
      uDisabled();

      const { container: escContainer, unmount: uEsc } = render(
        <ThemeProvider>
          <MotionProvider>
            <IntroOverlay />
          </MotionProvider>
        </ThemeProvider>,
      );
      expect(document.body.style.overflow).toBe('hidden');
      const introRoot = escContainer.querySelector('#technoriti-intro');
      expect(introRoot).toHaveClass('is-dark');
      expect(introRoot).not.toHaveClass('is-light');
      expect(escContainer.querySelector('#ti-tMainGrad stop')?.getAttribute('stop-color')).toBe('#FFFFFF');

      const themeBtn = screen.getByRole('button', { name: /Switch to light mode/i });
      fireEvent.click(themeBtn);
      expect(introRoot).toHaveClass('is-light');
      expect(escContainer.querySelector('#ti-tMainGrad stop')?.getAttribute('stop-color')).toBe('#1E1B4B');

      fireEvent.click(screen.getByRole('button', { name: /Switch to dark mode/i }));
      expect(introRoot).toHaveClass('is-dark');
      expect(escContainer.querySelector('#ti-tMainGrad stop')?.getAttribute('stop-color')).toBe('#FFFFFF');

      expect(escContainer.querySelectorAll('.glyph-item').length).toBe(13);
      expect(screen.getByText(/EST\. 1960/i)).toBeInTheDocument();
      expect(screen.getByText(/Annual Technical Festival/i)).toBeInTheDocument();
      fireEvent.keyDown(window, { key: 'Escape' });
      act(() => {
        jest.advanceTimersByTime(700);
      });
      expect(document.body.style.overflow).toBe('');
      expect(screen.queryByRole('button', { name: /Skip intro/i })).not.toBeInTheDocument();
      uEsc();

      const { unmount: uTimer } = render(
        <ThemeProvider>
          <MotionProvider>
            <IntroOverlay />
          </MotionProvider>
        </ThemeProvider>,
      );
      expect(document.body.style.overflow).toBe('hidden');
      act(() => {
        jest.advanceTimersByTime(6000);
      });
      expect(document.body.style.overflow).toBe('');
      expect(screen.queryByRole('button', { name: /Skip intro/i })).not.toBeInTheDocument();
      uTimer();
    } finally {
      jest.useRealTimers();
      window.localStorage.removeItem('technoriti_site_theme');
      document.documentElement.classList.remove('site-theme-light', 'site-theme-transitioning');
      document.body.style.overflow = '';
    }
  });

  test('ThemeProvider uses View Transitions API when available without fighting CSS transitions and cleans up fallback class', () => {
    const { ThemeProvider, useTheme } = require('./context/ThemeContext');
    const origStartVT = document.startViewTransition;

    function Probe() {
      const { theme, toggleTheme } = useTheme();
      return (
        <button type="button" onClick={toggleTheme}>
          Theme:{theme}
        </button>
      );
    }

    try {
      const vtMock = jest.fn((cb) => {
        cb();
        return { finished: Promise.resolve(), skipTransition: jest.fn() };
      });
      document.startViewTransition = vtMock;

      const { unmount } = render(
        <ThemeProvider>
          <Probe />
        </ThemeProvider>,
      );

      const btn = screen.getByRole('button', { name: /Theme:dark/i });
      fireEvent.click(btn);
      expect(vtMock).toHaveBeenCalledTimes(1);
      expect(screen.getByRole('button', { name: /Theme:light/i })).toBeInTheDocument();
      expect(document.documentElement).toHaveClass('site-theme-light');
      expect(document.documentElement).not.toHaveClass('site-theme-transitioning');

      fireEvent.click(screen.getByRole('button', { name: /Theme:light/i }));
      expect(vtMock).toHaveBeenCalledTimes(2);
      expect(document.documentElement).not.toHaveClass('site-theme-light');
      unmount();
    } finally {
      if (origStartVT === undefined) {
        delete document.startViewTransition;
      } else {
        document.startViewTransition = origStartVT;
      }
      window.localStorage.removeItem('technoriti_site_theme');
      document.documentElement.classList.remove('site-theme-light', 'site-theme-transitioning');
    }
  });

  test('TitleJumbotron switches active video node and plays on repeated theme toggles while respecting reduced-motion & save-data', () => {
    const ThemeContext = require('./context/ThemeContext');
    const useThemeSpy = jest.spyOn(ThemeContext, 'useTheme');
    const playSpy = jest.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    const pauseSpy = jest.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => { });

    try {
      useThemeSpy.mockReturnValue({ theme: 'dark', isLight: false, setTheme: jest.fn(), toggleTheme: jest.fn() });
      const { container, rerender } = render(
        <TitleJumbotron bigHeader="TEST" bigHeaderCaps="HERO" subtitle="Sub" />,
      );
      const darkVideo1 = container.querySelector('video');
      expect(container.querySelectorAll('video').length).toBe(1);
      expect(darkVideo1.querySelector('source').getAttribute('src')).toContain('140733-775596128_medium');

      // Toggle dark -> light
      useThemeSpy.mockReturnValue({ theme: 'light', isLight: true, setTheme: jest.fn(), toggleTheme: jest.fn() });
      rerender(<TitleJumbotron bigHeader="TEST" bigHeaderCaps="HERO" subtitle="Sub" />);
      const lightVideo1 = container.querySelector('video');
      expect(container.querySelectorAll('video').length).toBe(1);
      expect(lightVideo1).not.toBe(darkVideo1);
      expect(lightVideo1.querySelector('source').getAttribute('src')).toContain('236653.mp4');
      expect(playSpy).toHaveBeenCalled();

      // Toggle light -> dark
      playSpy.mockClear();
      useThemeSpy.mockReturnValue({ theme: 'dark', isLight: false, setTheme: jest.fn(), toggleTheme: jest.fn() });
      rerender(<TitleJumbotron bigHeader="TEST" bigHeaderCaps="HERO" subtitle="Sub" />);
      const darkVideo2 = container.querySelector('video');
      expect(darkVideo2).not.toBe(lightVideo1);
      expect(darkVideo2.querySelector('source').getAttribute('src')).toContain('140733-775596128_medium');
      expect(playSpy).toHaveBeenCalled();

      // Toggle dark -> light again
      playSpy.mockClear();
      useThemeSpy.mockReturnValue({ theme: 'light', isLight: true, setTheme: jest.fn(), toggleTheme: jest.fn() });
      rerender(<TitleJumbotron bigHeader="TEST" bigHeaderCaps="HERO" subtitle="Sub" />);
      const lightVideo2 = container.querySelector('video');
      expect(lightVideo2).not.toBe(darkVideo2);
      expect(lightVideo2.querySelector('source').getAttribute('src')).toContain('236653.mp4');
      expect(playSpy).toHaveBeenCalled();

      // Reduced motion skips play() and calls pause()
      playSpy.mockClear();
      pauseSpy.mockClear();
      const origMatchMedia = window.matchMedia;
      window.matchMedia = jest.fn().mockImplementation((q) => ({
        matches: q === '(prefers-reduced-motion: reduce)',
        media: q,
        addListener: jest.fn(),
        removeListener: jest.fn(),
        addEventListener: jest.fn(),
        removeEventListener: jest.fn(),
      }));
      try {
        useThemeSpy.mockReturnValue({ theme: 'dark', isLight: false, setTheme: jest.fn(), toggleTheme: jest.fn() });
        rerender(<TitleJumbotron bigHeader="TEST" bigHeaderCaps="HERO" subtitle="Sub" />);
        expect(playSpy).not.toHaveBeenCalled();
        expect(pauseSpy).toHaveBeenCalled();
      } finally {
        window.matchMedia = origMatchMedia;
      }

      const jumbotronSrc = fs.readFileSync(path.join(process.cwd(), 'src', 'components', 'Title_Jumbotron.jsx'), 'utf8');
      expect(jumbotronSrc).not.toContain('inactiveVideo');
    } finally {
      useThemeSpy.mockRestore();
      playSpy.mockRestore();
      pauseSpy.mockRestore();
    }
  });

  test('TitleJumbotron renders stacked TechnoritiWordmark SVGs with preserved heading text when useBrandWordmark is enabled', () => {
    const { container } = render(
      <TitleJumbotron
        bigHeader="TECHNORITI"
        bigHeaderCaps="'27"
        collegeLabel="Bhagalpur College Of Engineering"
        subtitle="Test subtitle"
        useBrandWordmark
      />,
    );

    const heading = screen.getByRole('heading', { level: 1 });
    expect(heading).toHaveTextContent("TECHNORITI '27 Bhagalpur College Of Engineering");

    const titleSvg = container.querySelector('svg.hero_brand_wordmark--title');
    const yearSvg = container.querySelector('svg.hero_brand_wordmark--year');
    expect(titleSvg).not.toBeNull();
    expect(yearSvg).not.toBeNull();
    expect(titleSvg.getAttribute('viewBox')).toBe('110 730 646 146');
    expect(yearSvg.getAttribute('viewBox')).toBe('746 730 186 146');
    expect(yearSvg.querySelector('g').querySelectorAll('path').length).toBe(3);
    expect(yearSvg.querySelector('circle')).not.toBeNull();
    expect(container.querySelector('.back_dot_text')).toBeNull();
  });

  test('ButtonWithIcon hover keeps 10px vertical padding, Events shows notice in Curved Lens, Developers count matches, and closed banner has light-mode contrast', async () => {
    const btnScss = fs.readFileSync(path.join(process.cwd(), 'src', 'components', 'ui', 'ButtonWithIcon.scss'), 'utf8');
    expect(btnScss).not.toMatch(/padding:\s*4px\s+24px\s+4px\s+56px/);
    expect(btnScss).toMatch(/padding:\s*10px\s+24px\s+10px\s+56px/);

    const devSrc = fs.readFileSync(path.join(process.cwd(), 'src', 'screens', 'Developers.tsx'), 'utf8');
    expect(devSrc).not.toContain('count="( 6 projects )"');

    const authFuseSrc = fs.readFileSync(path.join(process.cwd(), 'src', 'components', 'ui', 'auth-fuse.tsx'), 'utf8');
    expect(authFuseSrc).toContain('auth-closed-notice');
    const twCss = fs.readFileSync(path.join(process.cwd(), 'src', 'tailwind.css'), 'utf8');
    expect(twCss).toContain('html.site-theme-light .auth-closed-notice');

    // Events shows catalogNotice in Curved Lens view too
    supabaseClientModule.__setMockSupabase(null);
    render(
      <MemoryRouter>
        <Events />
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByText(/Schedule and fees may change/i)).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: /Curved Lens/i }));
    expect(screen.getByText(/Schedule and fees may change/i)).toBeInTheDocument();
  });

  test('CSP in vercel.json and public/.htaccess allows https://lh3.googleusercontent.com in img-src', () => {
    const vercelCfg = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'vercel.json'), 'utf8'));
    const allHeaders = vercelCfg.headers.flatMap((h) => h.headers || []);
    const vercelCsp = allHeaders.find((h) => h.key === 'Content-Security-Policy')?.value || '';
    expect(vercelCsp).toMatch(/img-src[^;]*https:\/\/lh3\.googleusercontent\.com/);

    const htaccess = fs.readFileSync(path.join(process.cwd(), 'public', '.htaccess'), 'utf8');
    const htaccessCspLine = htaccess.split(/\r?\n/).find((l) => l.includes('Content-Security-Policy')) || '';
    expect(htaccessCspLine).toMatch(/img-src[^;]*https:\/\/lh3\.googleusercontent\.com/);

    [vercelCsp, htaccessCspLine].forEach((csp) => {
      expect(csp).toMatch(/(?:^|;\s*)worker-src\s+[^;]*'self'/);
      expect(csp).toMatch(/(?:^|;\s*)worker-src\s+[^;]*blob:/);
      expect(csp).toMatch(/(?:^|;\s*)script-src\s+'self'(?:\s+'wasm-unsafe-eval')?(?:\s+https:\/\/challenges\.cloudflare\.com)?(?:\s*;|$)/);
      expect(csp).toMatch(/(?:^|;\s*)script-src\s+[^;]*'wasm-unsafe-eval'/);
      expect(csp).not.toMatch(/(?:^|;\s*)script-src\s+[^;]*'unsafe-eval'/);
      expect(csp).not.toMatch(/(?:^|;\s*)script-src\s+[^;]*blob:/);
      expect(csp).not.toMatch(/(?:^|;\s*)child-src\s+[^;]*blob:/);
      expect(csp).toMatch(/(?:^|;\s*)connect-src\s+[^;]*blob:/);
      expect(csp).toMatch(/(?:^|;\s*)connect-src\s+[^;]*https:\/\/cdn\.jsdelivr\.net/);
      expect(csp).toMatch(/(?:^|;\s*)frame-ancestors\s+'none'/);
    });
  });

  test('Dashboard hides /register links while registration is closed and blocks disabled accounts', async () => {
    jest.spyOn(supabaseClientModule, 'isRegistrationOpen').mockReturnValue(false);
    jest.spyOn(supabaseClientModule, 'callEdgeFunction').mockResolvedValue({
      registrations: [],
      joined_registrations: [],
      pricing_settings: { first_team_fee_inr: 250, repeat_team_fee_inr: 100 },
      user_team_count: 0,
    });

    // Active participant with closed registration: no links to /register
    const useAuthSpy = jest.spyOn(AuthContext, 'useAuth').mockReturnValue({
      configured: true,
      loading: false,
      session: { access_token: 'jwt', user: { id: 'u1', email: 'u1@example.com' } },
      user: { id: 'u1', email: 'u1@example.com' },
      profile: { id: 'u1', role: 'participant', email: 'u1@example.com', full_name: 'User One', is_active: true },
      profileLoadError: false,
      mfaLoadError: false,
      authError: null,
      isPasswordRecovery: false,
      aal: { currentLevel: 'aal1', nextLevel: 'aal1' },
      mfaFactors: [],
      needsMfaChallenge: false,
      clearAuthError: jest.fn(),
      clearPasswordRecovery: jest.fn(),
      refreshProfile: jest.fn().mockResolvedValue(null),
      refreshMfaStatus: jest.fn(),
      signOut: jest.fn(),
    });

    const { unmount } = render(
      <MemoryRouter>
        <Dashboard />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.queryByText(/Loading your registrations/i)).not.toBeInTheDocument();
    });
    expect(screen.queryByRole('link', { name: /New Registration/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Register Now/i })).not.toBeInTheDocument();
    unmount();

    // Disabled admin account: blocked with alert, Admin Desk link hidden, profile form hidden
    useAuthSpy.mockReturnValue({
      configured: true,
      loading: false,
      session: { access_token: 'jwt', user: { id: 'u2', email: 'disabled@example.com' } },
      user: { id: 'u2', email: 'disabled@example.com' },
      profile: { id: 'u2', role: 'admin', email: 'disabled@example.com', full_name: 'Disabled Staff', is_active: false },
      profileLoadError: false,
      mfaLoadError: false,
      authError: null,
      isPasswordRecovery: false,
      aal: { currentLevel: 'aal1', nextLevel: 'aal1' },
      mfaFactors: [],
      needsMfaChallenge: false,
      clearAuthError: jest.fn(),
      clearPasswordRecovery: jest.fn(),
      refreshProfile: jest.fn().mockResolvedValue(null),
      refreshMfaStatus: jest.fn(),
      signOut: jest.fn(),
    });

    render(
      <MemoryRouter>
        <Dashboard />
      </MemoryRouter>,
    );

    expect(screen.getByRole('alert')).toHaveTextContent(/deactivated|disabled/i);
    expect(screen.queryByRole('link', { name: /Open Staff \/ Admin Desk/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Update Profile/i })).not.toBeInTheDocument();
  });

  test('Dashboard profile update never reports "Profile saved." when 0 rows are updated', async () => {
    const maybeSingle = jest.fn().mockResolvedValue({ data: null, error: null });
    const select = jest.fn().mockReturnValue({ maybeSingle });
    const eq = jest.fn().mockReturnValue({ select });
    const update = jest.fn().mockReturnValue({ eq });
    supabaseClientModule.__setMockSupabase({
      from: (table) => {
        if (table === 'profiles') return { update };
        return {
          select: () => ({
            eq: () => ({
              order: () => Promise.resolve({ data: [], error: null }),
              then: (fn) => Promise.resolve({ data: [], error: null }).then(fn),
            }),
          }),
        };
      },
      auth: {
        getSession: jest.fn().mockResolvedValue({ data: { session: { access_token: 'jwt', user: { id: 'u1' } } }, error: null }),
      },
    });
    jest.spyOn(supabaseClientModule, 'callEdgeFunction').mockResolvedValue({
      registrations: [],
      joined_registrations: [],
      pricing_settings: { first_team_fee_inr: 250, repeat_team_fee_inr: 100 },
      user_team_count: 0,
    });
    jest.spyOn(AuthContext, 'useAuth').mockReturnValue({
      configured: true,
      loading: false,
      session: { access_token: 'jwt', user: { id: 'u1', email: 'u1@example.com' } },
      user: { id: 'u1', email: 'u1@example.com' },
      profile: {
        id: 'u1',
        role: 'participant',
        email: 'u1@example.com',
        full_name: 'User One',
        roll_number: '24103123997',
        phone: '9876543210',
        college: 'Bhagalpur College of Engineering, Bhagalpur',
        branch: 'CSE',
        year_of_study: '3rd Year',
        tshirt_size: 'L',
        is_active: true,
      },
      profileLoadError: false,
      mfaLoadError: false,
      authError: null,
      isPasswordRecovery: false,
      aal: { currentLevel: 'aal1', nextLevel: 'aal1' },
      mfaFactors: [],
      needsMfaChallenge: false,
      clearAuthError: jest.fn(),
      clearPasswordRecovery: jest.fn(),
      refreshProfile: jest.fn().mockResolvedValue({ id: 'u1', is_active: true }),
      refreshMfaStatus: jest.fn(),
      signOut: jest.fn(),
    });

    render(
      <MemoryRouter>
        <Dashboard />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Profile' }));
    fireEvent.click(screen.getByRole('button', { name: /Update Profile/i }));
    await waitFor(() => {
      expect(screen.getByRole('alert')).toBeInTheDocument();
    });
    expect(screen.queryByText(/Profile saved\./i)).not.toBeInTheDocument();
  });

  test('Password reset never shows success when resetPasswordForEmail fails (AuthUI & AdminLogin)', async () => {
    const resetPasswordForEmail = jest.fn().mockResolvedValue({
      data: null,
      error: { status: 400, message: 'Bad request' },
    });
    supabaseClientModule.__setMockSupabase({
      auth: {
        resetPasswordForEmail,
        getSession: jest.fn().mockResolvedValue({ data: { session: null }, error: null }),
      },
    });
    jest.spyOn(AuthContext, 'useAuth').mockReturnValue({
      configured: true,
      loading: false,
      session: null,
      user: null,
      profile: null,
      profileLoadError: false,
      mfaLoadError: false,
      authError: null,
      isPasswordRecovery: false,
      aal: { currentLevel: null, nextLevel: null },
      mfaFactors: [],
      needsMfaChallenge: false,
      clearAuthError: jest.fn(),
      clearPasswordRecovery: jest.fn(),
      refreshProfile: jest.fn(),
      refreshMfaStatus: jest.fn(),
      signOut: jest.fn(),
    });

    const { unmount } = render(
      <MemoryRouter>
        <AuthUI initialIsSignIn />
      </MemoryRouter>,
    );

    fireEvent.change(screen.getByLabelText(/^Email$/i), { target: { value: 'user@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: /^Continue$/i }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Forgot password/i })).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: /Forgot password/i }));
    fireEvent.change(screen.getByLabelText(/^Email$/i), { target: { value: 'user@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: /Send Recovery Link/i }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/could not initiate password recovery/i);
    });
    expect(screen.queryByText(/recovery link has been sent/i)).not.toBeInTheDocument();
    unmount();

    render(
      <MemoryRouter>
        <AdminLogin />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: /ENCRYPTED RECOVERY/i }));
    fireEvent.change(screen.getByLabelText(/Administrator Email/i), { target: { value: 'admin@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: /Send Recovery Link/i }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/could not initiate password recovery/i);
    });
    expect(screen.queryByText(/recovery link has been sent/i)).not.toBeInTheDocument();
  });

  test('Cancelled/OAuth errors and expired session notices render clearly on /signin and /admin-login', () => {
    jest.spyOn(AuthContext, 'useAuth').mockReturnValue({
      configured: true,
      loading: false,
      session: null,
      user: null,
      profile: null,
      profileLoadError: false,
      mfaLoadError: false,
      authError: 'Sign-in was cancelled. Please try again.',
      isPasswordRecovery: false,
      aal: { currentLevel: null, nextLevel: null },
      mfaFactors: [],
      needsMfaChallenge: false,
      clearAuthError: jest.fn(),
      clearPasswordRecovery: jest.fn(),
      refreshProfile: jest.fn(),
      refreshMfaStatus: jest.fn(),
      signOut: jest.fn(),
    });

    const { unmount: unmountSignin } = render(
      <MemoryRouter>
        <AuthUI initialIsSignIn />
      </MemoryRouter>,
    );
    expect(screen.getByRole('alert')).toHaveTextContent(/Sign-in was cancelled/i);
    unmountSignin();

    const { unmount: unmountSignup } = render(
      <MemoryRouter>
        <AuthUI initialIsSignIn={false} />
      </MemoryRouter>,
    );
    expect(screen.getByRole('alert')).toHaveTextContent(/Sign-in was cancelled/i);
    unmountSignup();

    render(
      <MemoryRouter>
        <AdminLogin />
      </MemoryRouter>,
    );
    expect(screen.getByRole('alert')).toHaveTextContent(/Sign-in was cancelled/i);
  });

  test('AuthProvider under StrictMode preserves /admin-login OAuth error redirect and still navigates if sessionStorage throws', async () => {
    const authSpy = {
      onAuthStateChange: jest.fn(() => ({ data: { subscription: { unsubscribe: jest.fn() } } })),
      getSession: jest.fn().mockResolvedValue({ data: { session: null }, error: null }),
      signOut: jest.fn().mockResolvedValue({ error: null }),
      mfa: {
        getAuthenticatorAssuranceLevel: jest.fn().mockResolvedValue({ data: { currentLevel: null, nextLevel: null }, error: null }),
        listFactors: jest.fn().mockResolvedValue({ data: { totp: [] }, error: null }),
      },
    };
    supabaseClientModule.__setMockSupabase({ auth: authSpy });

    function Probe() {
      const { authError } = AuthContext.useAuth();
      const loc = require('react-router-dom').useLocation();
      return (
        <div>
          <span data-testid="probe-path">{loc.pathname}</span>
          {authError && <div role="alert">{authError}</div>}
        </div>
      );
    }

    sessionStorage.setItem(AuthContext.POST_AUTH_ORIGIN_KEY, '/admin-login');
    window.history.replaceState({}, '', '/?error=access_denied&error_description=User+cancelled');

    const { unmount } = render(
      <React.StrictMode>
        <MemoryRouter initialEntries={['/']}>
          <AuthContext.AuthProvider>
            <Probe />
          </AuthContext.AuthProvider>
        </MemoryRouter>
      </React.StrictMode>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('probe-path')).toHaveTextContent('/admin-login');
    });
    expect(screen.getByRole('alert')).toHaveTextContent(/Sign-in was cancelled/i);
    unmount();

    // Even if sessionStorage throws, navigation to /signin must still happen
    const getItemSpy = jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('SecurityError');
    });
    window.history.replaceState({}, '', '/?error=access_denied');
    try {
      render(
        <React.StrictMode>
          <MemoryRouter initialEntries={['/']}>
            <AuthContext.AuthProvider>
              <Probe />
            </AuthContext.AuthProvider>
          </MemoryRouter>
        </React.StrictMode>,
      );
      await waitFor(() => {
        expect(screen.getByTestId('probe-path')).toHaveTextContent('/signin');
      });
      expect(screen.getByRole('alert')).toHaveTextContent(/Sign-in was cancelled/i);
    } finally {
      getItemSpy.mockRestore();
      window.history.replaceState({}, '', '/');
    }
  });

  test('callEdgeFunction uses scope: local on 401/missing session and AuthProvider surfaces session expiry only on unexpected SIGNED_OUT', async () => {
    const signOutMock = jest.fn().mockResolvedValue({ error: { message: 'network offline' } });
    const getSessionMock = jest.fn().mockResolvedValue({
      data: { session: { access_token: 'tok-1', user: { id: 'u1' } } },
      error: null,
    });
    let authCb = null;
    supabaseClientModule.__setMockSupabase({
      auth: {
        getSession: getSessionMock,
        signOut: signOutMock,
        onAuthStateChange: jest.fn((cb) => {
          authCb = cb;
          return { data: { subscription: { unsubscribe: jest.fn() } } };
        }),
        mfa: {
          getAuthenticatorAssuranceLevel: jest.fn().mockResolvedValue({ data: { currentLevel: null, nextLevel: null }, error: null }),
          listFactors: jest.fn().mockResolvedValue({ data: { totp: [] }, error: null }),
        },
      },
    });

    const origFetch = global.fetch;
    const origUrl = process.env.REACT_APP_SUPABASE_URL;
    const origKey = process.env.REACT_APP_SUPABASE_ANON_KEY;
    global.fetch = jest.fn().mockResolvedValue({
      status: 401,
      ok: false,
      json: async () => ({ error: { code: 'UNAUTHORIZED', message: 'Invalid or expired session.' } }),
    });

    try {
      let realCallEdgeFunction;
      jest.isolateModules(() => {
        process.env.REACT_APP_SUPABASE_URL = 'https://example.supabase.co';
        process.env.REACT_APP_SUPABASE_ANON_KEY = 'anon-key';
        jest.doMock('@supabase/supabase-js', () => ({
          createClient: () => ({
            auth: {
              getSession: getSessionMock,
              signOut: signOutMock,
            },
          }),
        }));
        realCallEdgeFunction = jest.requireActual('./lib/supabaseClient').callEdgeFunction;
      });

      // Missing session preflight -> scope: 'local'
      getSessionMock.mockResolvedValueOnce({ data: { session: null }, error: null });
      await expect(realCallEdgeFunction('get-my-registrations', { method: 'GET' })).rejects.toThrow(/session has expired/i);
      expect(signOutMock).toHaveBeenCalledWith({ scope: 'local' });

      // 401 response -> scope: 'local' + marks SESSION_EXPIRED_NOTICE_KEY
      signOutMock.mockClear();
      sessionStorage.removeItem(supabaseClientModule.SESSION_EXPIRED_NOTICE_KEY);
      await expect(realCallEdgeFunction('get-my-registrations', { method: 'GET' })).rejects.toThrow();
      expect(signOutMock).toHaveBeenCalledWith({ scope: 'local' });
      expect(sessionStorage.getItem(supabaseClientModule.SESSION_EXPIRED_NOTICE_KEY)).toBe('1');
    } finally {
      global.fetch = origFetch;
      if (origUrl === undefined) delete process.env.REACT_APP_SUPABASE_URL;
      else process.env.REACT_APP_SUPABASE_URL = origUrl;
      if (origKey === undefined) delete process.env.REACT_APP_SUPABASE_ANON_KEY;
      else process.env.REACT_APP_SUPABASE_ANON_KEY = origKey;
    }

    function ExpiryProbe() {
      const { authError, signOut } = AuthContext.useAuth();
      return (
        <div>
          {authError && <div role="alert">{authError}</div>}
          <button type="button" onClick={() => signOut()}>Manual Sign Out</button>
        </div>
      );
    }

    render(
      <MemoryRouter>
        <AuthContext.AuthProvider>
          <ExpiryProbe />
        </AuthContext.AuthProvider>
      </MemoryRouter>,
    );

    await waitFor(() => expect(authCb).toBeTruthy());
    sessionStorage.setItem(supabaseClientModule.SESSION_EXPIRED_NOTICE_KEY, '1');
    await act(async () => {
      authCb('SIGNED_OUT', null);
    });

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/Your session has expired\. Please sign in again\./i);
    });
    expect(sessionStorage.getItem(supabaseClientModule.SESSION_EXPIRED_NOTICE_KEY)).toBeNull();
  });

  test('Auth.jsx persists POST_AUTH_ORIGIN_KEY and Google button clears stale authError', async () => {
    const clearAuthError = jest.fn();
    const signInWithOAuth = jest.fn().mockResolvedValue({ data: {}, error: null });
    supabaseClientModule.__setMockSupabase({
      auth: {
        signInWithOAuth,
        getSession: jest.fn().mockResolvedValue({ data: { session: null }, error: null }),
      },
    });
    jest.spyOn(AuthContext, 'useAuth').mockReturnValue({
      configured: true,
      loading: false,
      session: null,
      user: null,
      profile: null,
      profileLoadError: false,
      mfaLoadError: false,
      authError: 'Old error',
      isPasswordRecovery: false,
      aal: { currentLevel: null, nextLevel: null },
      mfaFactors: [],
      needsMfaChallenge: false,
      clearAuthError,
      clearPasswordRecovery: jest.fn(),
      refreshProfile: jest.fn(),
      refreshMfaStatus: jest.fn(),
      signOut: jest.fn(),
    });

    sessionStorage.removeItem(AuthContext.POST_AUTH_ORIGIN_KEY);
    render(
      <MemoryRouter initialEntries={['/signin']}>
        <Routes>
          <Route path="/signin" element={<Auth />} />
        </Routes>
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: /Continue with Google/i }));
    await waitFor(() => expect(signInWithOAuth).toHaveBeenCalled());
    expect(sessionStorage.getItem(AuthContext.POST_AUTH_ORIGIN_KEY)).toBe('/signin');
    expect(clearAuthError).toHaveBeenCalled();
  });

  test('Dashboard skips get-my-registrations for disabled admin when open, disables Edit Registration when closed, and locks forms on profileLoadError', async () => {
    const callSpy = jest.spyOn(supabaseClientModule, 'callEdgeFunction').mockResolvedValue({
      registrations: [
        {
          id: 'reg-1',
          pass_code: 'TR27-ABC123',
          team_name: 'Alpha',
          status: 'PENDING_PAYMENT',
          computed_total_inr: 250,
          full_name: 'User One',
          roll_number: '101',
          phone: '9876543210',
          college: 'BCE Bhagalpur',
          branch: 'CSE',
          primary_competition: { id: 'robowar', title: 'RoboWar' },
          arenas: [{ competition_id: 'robowar', competition: { id: 'robowar', title: 'RoboWar' } }],
          members: [],
          payments: [],
        },
      ],
      joined_registrations: [],
      pricing_settings: { first_team_fee_inr: 250, repeat_team_fee_inr: 100 },
      user_team_count: 1,
    });

    // 1. Disabled admin with registration OPEN: no get-my-registrations call
    jest.spyOn(supabaseClientModule, 'isRegistrationOpen').mockReturnValue(true);
    const useAuthSpy = jest.spyOn(AuthContext, 'useAuth').mockReturnValue({
      configured: true,
      loading: false,
      session: { access_token: 'jwt', user: { id: 'u2', email: 'disabled@example.com' } },
      user: { id: 'u2', email: 'disabled@example.com' },
      profile: { id: 'u2', role: 'admin', email: 'disabled@example.com', full_name: 'Disabled Staff', is_active: false },
      profileLoadError: false,
      mfaLoadError: false,
      authError: null,
      isPasswordRecovery: false,
      aal: { currentLevel: 'aal1', nextLevel: 'aal1' },
      mfaFactors: [],
      needsMfaChallenge: false,
      clearAuthError: jest.fn(),
      clearPasswordRecovery: jest.fn(),
      refreshProfile: jest.fn(),
      refreshMfaStatus: jest.fn(),
      signOut: jest.fn(),
    });

    const { unmount: unmountDisabled } = render(
      <MemoryRouter>
        <Dashboard />
      </MemoryRouter>,
    );
    expect(callSpy).not.toHaveBeenCalled();
    expect(screen.queryByRole('link', { name: /New Registration/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Open Staff \/ Admin Desk/i })).not.toBeInTheDocument();
    unmountDisabled();

    // 2. Active user with registration CLOSED: Edit Registration is disabled
    jest.spyOn(supabaseClientModule, 'isRegistrationOpen').mockReturnValue(false);
    useAuthSpy.mockReturnValue({
      configured: true,
      loading: false,
      session: { access_token: 'jwt', user: { id: 'u1', email: 'u1@example.com' } },
      user: { id: 'u1', email: 'u1@example.com' },
      profile: { id: 'u1', role: 'participant', email: 'u1@example.com', full_name: 'User One', is_active: true },
      profileLoadError: false,
      mfaLoadError: false,
      authError: null,
      isPasswordRecovery: false,
      aal: { currentLevel: 'aal1', nextLevel: 'aal1' },
      mfaFactors: [],
      needsMfaChallenge: false,
      clearAuthError: jest.fn(),
      clearPasswordRecovery: jest.fn(),
      refreshProfile: jest.fn(),
      refreshMfaStatus: jest.fn(),
      signOut: jest.fn(),
    });

    const { unmount: unmountClosed } = render(
      <MemoryRouter>
        <Dashboard />
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Edit Registration/i })).toBeDisabled();
    });
    unmountClosed();

    // 3. profileLoadError: forms are locked/hidden even when registration is open, and no backend call is made
    jest.spyOn(supabaseClientModule, 'isRegistrationOpen').mockReturnValue(true);
    callSpy.mockClear();
    useAuthSpy.mockReturnValue({
      configured: true,
      loading: false,
      session: { access_token: 'jwt', user: { id: 'u1', email: 'u1@example.com' } },
      user: { id: 'u1', email: 'u1@example.com' },
      profile: null,
      profileLoadError: true,
      mfaLoadError: false,
      authError: null,
      isPasswordRecovery: false,
      aal: { currentLevel: 'aal1', nextLevel: 'aal1' },
      mfaFactors: [],
      needsMfaChallenge: false,
      clearAuthError: jest.fn(),
      clearPasswordRecovery: jest.fn(),
      refreshProfile: jest.fn(),
      refreshMfaStatus: jest.fn(),
      signOut: jest.fn(),
    });

    render(
      <MemoryRouter>
        <Dashboard />
      </MemoryRouter>,
    );
    expect(screen.getByRole('alert')).toHaveTextContent(/Unable to load your profile record/i);
    expect(screen.getByText(/Profile verification is required before accessing registrations\./i)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /New Registration/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Update Profile/i })).not.toBeInTheDocument();
    expect(callSpy).not.toHaveBeenCalled();

    // 4. authLoading: true renders loading card without flashing profile form
    useAuthSpy.mockReturnValue({
      configured: true,
      loading: true,
      session: null,
      user: null,
      profile: null,
      profileLoadError: false,
      mfaLoadError: false,
      authError: null,
      isPasswordRecovery: false,
      aal: { currentLevel: null, nextLevel: null },
      mfaFactors: [],
      needsMfaChallenge: false,
      clearAuthError: jest.fn(),
      clearPasswordRecovery: jest.fn(),
      refreshProfile: jest.fn(),
      refreshMfaStatus: jest.fn(),
      signOut: jest.fn(),
    });
    render(
      <MemoryRouter>
        <Dashboard />
      </MemoryRouter>,
    );
    expect(screen.getByText(/Loading your delegate dashboard\.\.\./i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Update Profile/i })).not.toBeInTheDocument();
  });

  test('Manual sign-out shows no expiry notice; URL hash OAuth errors are shown and cleaned; /signup error return; signInWithOAuth failure cleanup; getSession error', async () => {
    const origUrl = window.location.pathname + window.location.search + window.location.hash;
    const origSignIn = AuthContext.POST_AUTH_ORIGIN_KEY;
    const origRedir = AuthContext.POST_AUTH_REDIRECT_KEY;

    try {
      // 1. Manual sign-out shows no expiry notice
      let authCb = null;
      supabaseClientModule.__setMockSupabase({
        auth: {
          onAuthStateChange: jest.fn((cb) => {
            authCb = cb;
            return { data: { subscription: { unsubscribe: jest.fn() } } };
          }),
          getSession: jest.fn().mockResolvedValue({
            data: { session: { access_token: 'jwt', user: { id: 'u1', email: 'u1@example.com' } } },
            error: null,
          }),
          signOut: jest.fn().mockResolvedValue({ error: null }),
          mfa: {
            getAuthenticatorAssuranceLevel: jest.fn().mockResolvedValue({ data: { currentLevel: 'aal1', nextLevel: 'aal1' }, error: null }),
            listFactors: jest.fn().mockResolvedValue({ data: { totp: [] }, error: null }),
          },
        },
        from: jest.fn(() => ({
          select: jest.fn(() => ({
            eq: jest.fn(() => ({
              maybeSingle: jest.fn().mockResolvedValue({ data: { id: 'u1', role: 'participant', is_active: true }, error: null }),
            })),
          })),
        })),
      });

      function ManualSignOutProbe() {
        const { authError, signOut, loading, session } = AuthContext.useAuth();
        return (
          <div>
            <span>{loading ? 'loading' : 'ready'}</span>
            <span>{session ? 'signed-in' : 'signed-out'}</span>
            {authError && <div role="alert">{authError}</div>}
            <button type="button" onClick={() => signOut()}>Manual Sign Out</button>
          </div>
        );
      }

      const { unmount: u1 } = render(
        <MemoryRouter>
          <AuthContext.AuthProvider>
            <ManualSignOutProbe />
          </AuthContext.AuthProvider>
        </MemoryRouter>,
      );
      await screen.findByText('ready');
      expect(screen.getByText('signed-in')).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: /Manual Sign Out/i }));
      await waitFor(() => expect(authCb).toBeTruthy());
      await act(async () => {
        authCb('SIGNED_OUT', null);
      });
      await screen.findByText('signed-out');
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      u1();

      // 2. OAuth errors in URL hash are shown and URL hash is cleaned
      window.history.replaceState({}, '', '/#error=access_denied&error_description=User%20cancelled');
      supabaseClientModule.__setMockSupabase({
        auth: {
          onAuthStateChange: jest.fn(() => ({ data: { subscription: { unsubscribe: jest.fn() } } })),
          getSession: jest.fn().mockResolvedValue({ data: { session: null }, error: null }),
        },
      });
      const { unmount: u2 } = render(
        <MemoryRouter initialEntries={['/']}>
          <AuthContext.AuthProvider>
            <ManualSignOutProbe />
          </AuthContext.AuthProvider>
        </MemoryRouter>,
      );
      await waitFor(() => {
        expect(screen.getByRole('alert')).toHaveTextContent(/Sign-in was cancelled\. Please try again\./i);
      });
      await waitFor(() => expect(window.location.hash).toBe(''));
      u2();

      // 3. /signup error return under StrictMode
      function SignupErrorProbe() {
        const { authError } = AuthContext.useAuth();
        return (
          <div>
            <div>Signup Route</div>
            {authError && <div role="alert">{authError}</div>}
          </div>
        );
      }
      sessionStorage.setItem(origSignIn, '/signup');
      window.history.replaceState({}, '', '/?error=server_error');
      const { unmount: u3 } = render(
        <React.StrictMode>
          <MemoryRouter initialEntries={['/']}>
            <AuthContext.AuthProvider>
              <Routes>
                <Route path="/signup" element={<SignupErrorProbe />} />
                <Route path="/signin" element={<div>Signin Route</div>} />
                <Route path="/" element={<div>Root</div>} />
              </Routes>
            </AuthContext.AuthProvider>
          </MemoryRouter>
        </React.StrictMode>,
      );
      await screen.findByText('Signup Route');
      expect(screen.getByRole('alert')).toHaveTextContent(/Authentication could not be completed\. Please try signing in again\./i);
      u3();

      // 4. getSession error finishes loading and surfaces restore error
      window.history.replaceState({}, '', '/');
      supabaseClientModule.__setMockSupabase({
        auth: {
          onAuthStateChange: jest.fn(() => ({ data: { subscription: { unsubscribe: jest.fn() } } })),
          getSession: jest.fn().mockResolvedValue({ data: { session: null }, error: { message: 'Session check failed' } }),
        },
      });
      const { unmount: u4 } = render(
        <MemoryRouter>
          <AuthContext.AuthProvider>
            <ManualSignOutProbe />
          </AuthContext.AuthProvider>
        </MemoryRouter>,
      );
      await screen.findByText('ready');
      expect(screen.getByRole('alert')).toHaveTextContent(/Unable to restore your session\. Please sign in again\./i);
      u4();

      // 5. signInWithOAuth failure cleans up POST_AUTH_ORIGIN_KEY & POST_AUTH_REDIRECT_KEY
      let originWhenCalled = null;
      const signInWithOAuth = jest.fn().mockImplementation(async () => {
        originWhenCalled = sessionStorage.getItem(origSignIn);
        return { data: {}, error: { message: 'OAuth start failed' } };
      });
      supabaseClientModule.__setMockSupabase({
        auth: {
          signInWithOAuth,
          getSession: jest.fn().mockResolvedValue({ data: { session: null }, error: null }),
        },
      });
      const authSpy = jest.spyOn(AuthContext, 'useAuth').mockReturnValue({
        configured: true,
        loading: false,
        session: null,
        user: null,
        profile: null,
        profileLoadError: false,
        mfaLoadError: false,
        authError: null,
        isPasswordRecovery: false,
        aal: { currentLevel: null, nextLevel: null },
        mfaFactors: [],
        needsMfaChallenge: false,
        clearAuthError: jest.fn(),
        clearPasswordRecovery: jest.fn(),
        refreshProfile: jest.fn(),
        refreshMfaStatus: jest.fn(),
        signOut: jest.fn(),
      });
      const { unmount: u5 } = render(
        <MemoryRouter initialEntries={['/signin']}>
          <Routes>
            <Route path="/signin" element={<Auth />} />
          </Routes>
        </MemoryRouter>,
      );
      const googleBtn = screen.getByRole('button', { name: /Continue with Google/i });
      fireEvent.click(googleBtn);
      await waitFor(() => expect(signInWithOAuth).toHaveBeenCalled());
      expect(originWhenCalled).toBe('/signin');
      await waitFor(() => expect(sessionStorage.getItem(origSignIn)).toBeNull());
      expect(sessionStorage.getItem(origRedir)).toBeNull();
      expect(await screen.findByRole('alert')).toBeInTheDocument();
      expect(googleBtn).not.toBeDisabled();
      u5();

      // 6. Unmounting while signInWithOAuth rejects still cleans up OAuth sessionStorage keys
      let rejectOAuth;
      const pendingRejectOAuth = jest.fn(() => new Promise((_res, rej) => { rejectOAuth = rej; }));
      supabaseClientModule.__setMockSupabase({
        auth: {
          signInWithOAuth: pendingRejectOAuth,
          getSession: jest.fn().mockResolvedValue({ data: { session: null }, error: null }),
        },
      });
      const { unmount: u6 } = render(
        <MemoryRouter initialEntries={['/signin']}>
          <Routes>
            <Route path="/signin" element={<Auth />} />
          </Routes>
        </MemoryRouter>,
      );
      fireEvent.click(screen.getByRole('button', { name: /Continue with Google/i }));
      await waitFor(() => expect(pendingRejectOAuth).toHaveBeenCalled());
      expect(sessionStorage.getItem(origSignIn)).toBe('/signin');
      expect(sessionStorage.getItem(origRedir)).toBe('/dashboard');
      u6();
      await act(async () => {
        rejectOAuth(new Error('network fail'));
      });
      expect(sessionStorage.getItem(origSignIn)).toBeNull();
      expect(sessionStorage.getItem(origRedir)).toBeNull();
      authSpy.mockRestore();

      // 7. Recovery link combined with urlError does NOT enter recovery mode
      function RecoveryConflictProbe() {
        const { authError, isPasswordRecovery } = AuthContext.useAuth();
        return (
          <div>
            <span>{isPasswordRecovery ? 'recovery-on' : 'recovery-off'}</span>
            {authError && <div role="alert">{authError}</div>}
          </div>
        );
      }
      window.history.replaceState({}, '', '/?type=recovery&error=access_denied');
      supabaseClientModule.__setMockSupabase({
        auth: {
          onAuthStateChange: jest.fn(() => ({ data: { subscription: { unsubscribe: jest.fn() } } })),
          getSession: jest.fn().mockResolvedValue({ data: { session: null }, error: null }),
        },
      });
      render(
        <MemoryRouter>
          <AuthContext.AuthProvider>
            <RecoveryConflictProbe />
          </AuthContext.AuthProvider>
        </MemoryRouter>,
      );
      await screen.findByText('recovery-off');
      expect(screen.getAllByRole('alert').some((el) => /Sign-in was cancelled/i.test(el.textContent || ''))).toBe(true);

      // 8. getSession error after INITIAL_SESSION (null) still surfaces error, and signOut falls back to scope: local
      let initCb = null;
      const signOutSpy = jest.fn()
        .mockResolvedValueOnce({ error: { message: 'offline' } })
        .mockResolvedValueOnce({ error: null });
      window.history.replaceState({}, '', '/');
      supabaseClientModule.__setMockSupabase({
        auth: {
          onAuthStateChange: jest.fn((cb) => {
            initCb = cb;
            return { data: { subscription: { unsubscribe: jest.fn() } } };
          }),
          getSession: jest.fn().mockImplementation(async () => {
            initCb?.('INITIAL_SESSION', null);
            return { data: { session: null }, error: { message: 'session read error' } };
          }),
          signOut: signOutSpy,
        },
      });
      const { unmount: u8 } = render(
        <MemoryRouter>
          <AuthContext.AuthProvider>
            <ManualSignOutProbe />
          </AuthContext.AuthProvider>
        </MemoryRouter>,
      );
      await screen.findByText('ready');
      await waitFor(() => expect(screen.getAllByRole('alert').some((el) => /Unable to restore your session/i.test(el.textContent || ''))).toBe(true));
      fireEvent.click(screen.getByRole('button', { name: /Manual Sign Out/i }));
      await waitFor(() => expect(signOutSpy).toHaveBeenCalledWith({ scope: 'local' }));
      u8();

      // 9. Failed ?code= PKCE callback clears POST_AUTH_* keys and redirects to /signin
      sessionStorage.setItem(origSignIn, '/signin');
      sessionStorage.setItem(origRedir, '/dashboard');
      window.history.replaceState({}, '', '/?code=bad_pkce_code');
      supabaseClientModule.__setMockSupabase({
        auth: {
          onAuthStateChange: jest.fn(() => ({ data: { subscription: { unsubscribe: jest.fn() } } })),
          getSession: jest.fn().mockResolvedValue({ data: { session: null }, error: { message: 'pkce fail' } }),
        },
      });
      render(
        <MemoryRouter initialEntries={['/']}>
          <AuthContext.AuthProvider>
            <Routes>
              <Route path="/signin" element={<SignupErrorProbe />} />
              <Route path="/" element={<div>Root</div>} />
            </Routes>
          </AuthContext.AuthProvider>
        </MemoryRouter>,
      );
      await waitFor(() => expect(sessionStorage.getItem(origSignIn)).toBeNull());
      expect(sessionStorage.getItem(origRedir)).toBeNull();
      expect(screen.getAllByRole('alert').some((el) => /Authentication could not be completed/i.test(el.textContent || ''))).toBe(true);
    } finally {
      window.history.replaceState({}, '', origUrl || '/');
    }
  });

  test('Dashboard charges ₹250 until profile.has_paid_first_pass is verified, then switches to ₹100', async () => {
    const baseProfile = {
      id: 'u-pass-1',
      role: 'participant',
      email: 'pass@bce.ac.in',
      full_name: 'Pass User',
      roll_number: '24103',
      phone: '9876543210',
      college: 'Bhagalpur College of Engineering, Bhagalpur',
      branch: 'CSE',
      year_of_study: '2nd Year',
      tshirt_size: 'L',
      has_paid_first_pass: false,
    };

    jest.spyOn(AuthContext, 'useAuth').mockReturnValue({
      configured: true,
      loading: false,
      session: { access_token: 'fake-jwt', user: { id: 'u-pass-1', email: 'pass@bce.ac.in' } },
      user: { id: 'u-pass-1', email: 'pass@bce.ac.in' },
      profile: baseProfile,
      isPasswordRecovery: false,
      clearPasswordRecovery: jest.fn(),
      refreshProfile: jest.fn(),
      signOut: jest.fn(),
    });

    const edgeSpy = jest.spyOn(supabaseClientModule, 'callEdgeFunction').mockResolvedValue({
      profile: { ...baseProfile, has_paid_first_pass: false },
      registrations: [{ id: 'r1', pass_code: 'TR27-PEND1', status: 'PENDING_VERIFICATION', primary_arena_id: 'hackathon', team_size: 1, accommodation_id: 'none', computed_total_inr: 250, payments: [] }],
      joined_registrations: [],
      has_paid_first_pass: false,
      pricing_settings: { first_team_fee_inr: 250, repeat_team_fee_inr: 100 },
      upi_config: { configured: true, vpa: 'bce@upi', payee_name: 'Technoriti' },
    });

    const { unmount } = render(
      <MemoryRouter>
        <Dashboard />
      </MemoryRouter>
    );

    expect(await screen.findByText(/First Pass Unverified/i)).toBeInTheDocument();
    expect(screen.getByText(/Join pass fee: ₹250/i)).toBeInTheDocument();

    unmount();

    edgeSpy.mockResolvedValue({
      profile: { ...baseProfile, has_paid_first_pass: true },
      registrations: [{ id: 'r1', pass_code: 'TR27-VER1', status: 'VERIFIED', primary_arena_id: 'hackathon', team_size: 1, accommodation_id: 'none', computed_total_inr: 250, payments: [] }],
      joined_registrations: [],
      has_paid_first_pass: true,
      pricing_settings: { first_team_fee_inr: 250, repeat_team_fee_inr: 100 },
      upi_config: { configured: true, vpa: 'bce@upi', payee_name: 'Technoriti' },
    });

    jest.spyOn(AuthContext, 'useAuth').mockReturnValue({
      configured: true,
      loading: false,
      session: { access_token: 'fake-jwt', user: { id: 'u-pass-1', email: 'pass@bce.ac.in' } },
      user: { id: 'u-pass-1', email: 'pass@bce.ac.in' },
      profile: { ...baseProfile, has_paid_first_pass: true },
      isPasswordRecovery: false,
      clearPasswordRecovery: jest.fn(),
      refreshProfile: jest.fn(),
      signOut: jest.fn(),
    });

    render(
      <MemoryRouter>
        <Dashboard />
      </MemoryRouter>
    );

    expect(await screen.findByText(/First Pass Verified ✓ • Repeat Rate ₹100/i)).toBeInTheDocument();
    expect(screen.getByText(/Join pass fee: ₹100/i)).toBeInTheDocument();
  });

  test('Dashboard edit route stays blocked when registration is closed or account is disabled in new layout', async () => {
    const baseProfile = {
      id: 'u-edit-guard',
      role: 'participant',
      email: 'guard@bce.ac.in',
      full_name: 'Guard User',
      roll_number: '24104',
      phone: '9876543210',
      college: 'Bhagalpur College of Engineering, Bhagalpur',
      branch: 'CSE',
      is_active: true,
      has_paid_first_pass: true,
    };

    jest.spyOn(supabaseClientModule, 'isRegistrationOpen').mockReturnValue(false);
    jest.spyOn(AuthContext, 'useAuth').mockReturnValue({
      configured: true,
      loading: false,
      session: { access_token: 'fake-jwt', user: { id: 'u-edit-guard', email: 'guard@bce.ac.in' } },
      user: { id: 'u-edit-guard', email: 'guard@bce.ac.in' },
      profile: baseProfile,
      profileLoadError: false,
      isPasswordRecovery: false,
      clearPasswordRecovery: jest.fn(),
      refreshProfile: jest.fn(),
      signOut: jest.fn(),
    });
    jest.spyOn(supabaseClientModule, 'callEdgeFunction').mockResolvedValue({
      profile: baseProfile,
      registrations: [{ id: 'r1', pass_code: 'TR27-PEND2', status: 'PENDING_PAYMENT', primary_arena_id: 'hackathon', team_size: 1, accommodation_id: 'none', computed_total_inr: 250, payments: [] }],
      joined_registrations: [],
      has_paid_first_pass: true,
      pricing_settings: { first_team_fee_inr: 250, repeat_team_fee_inr: 100 },
      upi_config: { configured: true, vpa: 'bce@upi', payee_name: 'Technoriti' },
    });

    const { unmount } = render(
      <MemoryRouter initialEntries={['/dashboard/edit/r1']}>
        <Dashboard />
      </MemoryRouter>
    );

    expect(await screen.findByText(/First Pass Verified ✓ • Repeat Rate ₹100/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Save Changes/i })).not.toBeInTheDocument();
    unmount();

    // Disabled account stays locked out even if registration is open
    jest.spyOn(supabaseClientModule, 'isRegistrationOpen').mockReturnValue(true);
    jest.spyOn(AuthContext, 'useAuth').mockReturnValue({
      configured: true,
      loading: false,
      session: { access_token: 'fake-jwt', user: { id: 'u-edit-guard', email: 'guard@bce.ac.in' } },
      user: { id: 'u-edit-guard', email: 'guard@bce.ac.in' },
      profile: { ...baseProfile, is_active: false },
      profileLoadError: false,
      isPasswordRecovery: false,
      clearPasswordRecovery: jest.fn(),
      refreshProfile: jest.fn(),
      signOut: jest.fn(),
    });

    render(
      <MemoryRouter initialEntries={['/dashboard/edit/r1']}>
        <Dashboard />
      </MemoryRouter>
    );

    expect(screen.getByText(/Your account has been deactivated/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Save Changes/i })).not.toBeInTheDocument();
  });

  test('Auth.jsx mfaLoadError blocks auto-redirect, /signup persists origin, getSession rejection & OAuth INITIAL_SESSION MFA cleanup work', async () => {
    const origUrl = window.location.pathname + window.location.search + window.location.hash;
    const origSignIn = AuthContext.POST_AUTH_ORIGIN_KEY;
    const origRedir = AuthContext.POST_AUTH_REDIRECT_KEY;

    try {
      // 1. Auth.jsx blocks auto-redirect when mfaLoadError is true, redirects when false
      const authSpy = jest.spyOn(AuthContext, 'useAuth').mockReturnValue({
        configured: true,
        loading: false,
        session: { access_token: 'jwt', user: { id: 'u-auth-1', email: 'u1@bce.ac.in' } },
        isPasswordRecovery: false,
        needsMfaChallenge: false,
        mfaLoadError: true,
        authError: null,
        clearAuthError: jest.fn(),
        clearPasswordRecovery: jest.fn(),
        refreshMfaStatus: jest.fn(),
        signOut: jest.fn(),
      });

      const { unmount: u1 } = render(
        <MemoryRouter initialEntries={['/signin?redirect=%2Fdashboard']}>
          <Routes>
            <Route path="/signin" element={<Auth />} />
            <Route path="/dashboard" element={<div>DASHBOARD_TARGET</div>} />
          </Routes>
        </MemoryRouter>,
      );
      expect(screen.queryByText('DASHBOARD_TARGET')).not.toBeInTheDocument();
      u1();

      authSpy.mockReturnValue({
        configured: true,
        loading: false,
        session: { access_token: 'jwt', user: { id: 'u-auth-1', email: 'u1@bce.ac.in' } },
        isPasswordRecovery: false,
        needsMfaChallenge: false,
        mfaLoadError: false,
        authError: null,
        clearAuthError: jest.fn(),
        clearPasswordRecovery: jest.fn(),
        refreshMfaStatus: jest.fn(),
        signOut: jest.fn(),
      });

      const { unmount: u2 } = render(
        <MemoryRouter initialEntries={['/signin?redirect=%2Fdashboard']}>
          <Routes>
            <Route path="/signin" element={<Auth />} />
            <Route path="/dashboard" element={<div>DASHBOARD_TARGET</div>} />
          </Routes>
        </MemoryRouter>,
      );
      expect(await screen.findByText('DASHBOARD_TARGET')).toBeInTheDocument();
      u2();

      // 2. /signup persists POST_AUTH_ORIGIN_KEY='/signup'
      const signInWithOAuth = jest.fn().mockResolvedValue({ data: {}, error: null });
      supabaseClientModule.__setMockSupabase({
        auth: {
          signInWithOAuth,
          getSession: jest.fn().mockResolvedValue({ data: { session: null }, error: null }),
        },
      });
      authSpy.mockReturnValue({
        configured: true,
        loading: false,
        session: null,
        isPasswordRecovery: false,
        needsMfaChallenge: false,
        mfaLoadError: false,
        authError: null,
        clearAuthError: jest.fn(),
        clearPasswordRecovery: jest.fn(),
        refreshMfaStatus: jest.fn(),
        signOut: jest.fn(),
      });
      const { unmount: u3 } = render(
        <MemoryRouter initialEntries={['/signup']}>
          <Auth />
        </MemoryRouter>,
      );
      fireEvent.click(screen.getByRole('button', { name: /Continue with Google/i }));
      await waitFor(() => expect(signInWithOAuth).toHaveBeenCalled());
      expect(sessionStorage.getItem(origSignIn)).toBe('/signup');
      sessionStorage.removeItem(origSignIn);
      sessionStorage.removeItem(origRedir);
      u3();

      // 3. AdminLogin / NeuralAccessLogin OAuth failure cleans up POST_AUTH_* keys
      const failOAuth = jest.fn().mockResolvedValue({ data: {}, error: { message: 'Admin OAuth failed' } });
      supabaseClientModule.__setMockSupabase({
        auth: {
          signInWithOAuth: failOAuth,
          getSession: jest.fn().mockResolvedValue({ data: { session: null }, error: null }),
        },
      });
      const { unmount: u4 } = render(
        <MemoryRouter initialEntries={['/admin-login']}>
          <AdminLogin />
        </MemoryRouter>,
      );
      fireEvent.click(screen.getByRole('button', { name: /Continue with Google/i }));
      await waitFor(() => expect(failOAuth).toHaveBeenCalled());
      await waitFor(() => expect(sessionStorage.getItem(origSignIn)).toBeNull());
      expect(sessionStorage.getItem(origRedir)).toBeNull();
      u4();
      authSpy.mockRestore();

      // 4. getSession() promise rejection (.catch) surfaces PKCE failure and resolves loading
      window.history.replaceState({}, '', '/?code=bad-pkce-reject#/');
      sessionStorage.setItem(origSignIn, '/signin');
      sessionStorage.setItem(origRedir, '/dashboard');
      supabaseClientModule.__setMockSupabase({
        auth: {
          getSession: jest.fn().mockRejectedValue(new Error('Network down')),
          onAuthStateChange: jest.fn(() => ({ data: { subscription: { unsubscribe: jest.fn() } } })),
        },
      });
      const { unmount: u5 } = render(
        <MemoryRouter initialEntries={['/']}>
          <AuthContext.AuthProvider>
            <Auth />
          </AuthContext.AuthProvider>
        </MemoryRouter>,
      );
      await waitFor(() => expect(sessionStorage.getItem(origSignIn)).toBeNull());
      expect(await screen.findByRole('alert')).toBeInTheDocument();
      u5();

      // 5. INITIAL_SESSION with ?code= and mfaError clears POST_AUTH_* keys and routes to /signin
      window.history.replaceState({}, '', '/?code=good-pkce-mfa#/');
      sessionStorage.setItem(origSignIn, '/signin');
      sessionStorage.setItem(origRedir, '/dashboard');
      let authCb = null;
      supabaseClientModule.__setMockSupabase({
        from: jest.fn(() => ({
          select: jest.fn().mockReturnThis(),
          eq: jest.fn().mockReturnThis(),
          maybeSingle: jest.fn().mockResolvedValue({ data: { id: 'u-pkce', is_active: true, role: 'participant' }, error: null }),
        })),
        auth: {
          getSession: jest.fn().mockResolvedValue({ data: { session: null }, error: null }),
          onAuthStateChange: jest.fn((cb) => {
            authCb = cb;
            return { data: { subscription: { unsubscribe: jest.fn() } } };
          }),
          mfa: {
            getAuthenticatorAssuranceLevel: jest.fn().mockResolvedValue({ data: null, error: { message: 'MFA err' } }),
            listFactors: jest.fn().mockResolvedValue({ data: { totp: [] }, error: null }),
          },
        },
      });
      const { unmount: u6 } = render(
        <MemoryRouter initialEntries={['/']}>
          <AuthContext.AuthProvider>
            <Routes>
              <Route path="/" element={<div>ROOT_PAGE</div>} />
              <Route path="/signin" element={<div>SIGNIN_MFA_TARGET</div>} />
            </Routes>
          </AuthContext.AuthProvider>
        </MemoryRouter>,
      );
      await waitFor(() => expect(typeof authCb).toBe('function'));
      await act(async () => {
        await authCb('INITIAL_SESSION', { access_token: 'jwt', user: { id: 'u-pkce', email: 'pkce@bce.ac.in' } });
      });
      expect(await screen.findByText('SIGNIN_MFA_TARGET')).toBeInTheDocument();
      expect(sessionStorage.getItem(origSignIn)).toBeNull();
      expect(sessionStorage.getItem(origRedir)).toBeNull();
      u6();

      // 6. AuthUI renders mfaLoadError alert + functional Sign out button
      const signOutMock = jest.fn().mockResolvedValue({ error: null });
      const authSpy2 = jest.spyOn(AuthContext, 'useAuth').mockReturnValue({
        configured: true,
        loading: false,
        session: { access_token: 'jwt', user: { id: 'u-mfa-alert', email: 'u@bce.ac.in' } },
        isPasswordRecovery: false,
        needsMfaChallenge: false,
        mfaLoadError: true,
        authError: null,
        clearAuthError: jest.fn(),
        clearPasswordRecovery: jest.fn(),
        refreshMfaStatus: jest.fn(),
        signOut: signOutMock,
      });
      const { unmount: u7 } = render(
        <MemoryRouter initialEntries={['/signin']}>
          <Auth />
        </MemoryRouter>,
      );
      expect(screen.getByRole('alert')).toHaveTextContent(/Unable to verify your multi-factor authentication status/i);
      fireEvent.click(screen.getByRole('button', { name: /Sign out/i }));
      expect(signOutMock).toHaveBeenCalled();
      u7();

      // 7. AdminLogin blocks /admin redirect and renders Unable to Verify Account when isActiveStaff && mfaLoadError
      authSpy2.mockReturnValue({
        configured: true,
        loading: false,
        session: { access_token: 'jwt', user: { id: 'staff-1', email: 'staff@bce.ac.in' } },
        profile: { id: 'staff-1', role: 'admin', is_active: true },
        isPasswordRecovery: false,
        needsMfaChallenge: false,
        mfaLoadError: true,
        profileLoadError: false,
        authError: null,
        clearAuthError: jest.fn(),
        clearPasswordRecovery: jest.fn(),
        refreshMfaStatus: jest.fn(),
        signOut: jest.fn(),
      });
      const { unmount: u8 } = render(
        <MemoryRouter initialEntries={['/admin-login']}>
          <Routes>
            <Route path="/admin-login" element={<AdminLogin />} />
            <Route path="/admin" element={<div>ADMIN_TARGET</div>} />
          </Routes>
        </MemoryRouter>,
      );
      expect(screen.queryByText('ADMIN_TARGET')).not.toBeInTheDocument();
      expect(screen.getByText(/Unable to Verify Account/i)).toBeInTheDocument();
      u8();

      // 8. Admin makes zero background Edge calls when mfaLoadError or profileLoadError is true
      const adminEdgeSpy = jest.spyOn(supabaseClientModule, 'callEdgeFunction').mockResolvedValue({});
      authSpy2.mockReturnValue({
        configured: true,
        loading: false,
        session: { access_token: 'jwt', user: { id: 'staff-1', email: 'staff@bce.ac.in' } },
        profile: { id: 'staff-1', role: 'super_admin', is_active: true },
        aal: { currentLevel: 'aal2', nextLevel: 'aal2' },
        mfaFactors: [{ id: 'f1', status: 'verified' }],
        isPasswordRecovery: false,
        needsMfaChallenge: false,
        mfaLoadError: true,
        profileLoadError: false,
        authError: null,
        clearAuthError: jest.fn(),
        clearPasswordRecovery: jest.fn(),
        refreshProfile: jest.fn(),
        refreshMfaStatus: jest.fn(),
        signOut: jest.fn(),
      });
      const { unmount: u9 } = render(
        <MemoryRouter initialEntries={['/admin']}>
          <Admin />
        </MemoryRouter>,
      );
      expect(adminEdgeSpy).not.toHaveBeenCalled();
      u9();
      authSpy2.mockRestore();
      adminEdgeSpy.mockRestore();

      // 9. PASSWORD_RECOVERY with ?code= followed immediately by INITIAL_SESSION clears hadOAuthCode and stays on recovery
      window.history.replaceState({}, '', '/?code=pkce-recovery-code#/');
      sessionStorage.setItem(origRedir, '/dashboard');
      let recCb = null;
      supabaseClientModule.__setMockSupabase({
        from: jest.fn(() => ({
          select: jest.fn().mockReturnThis(),
          eq: jest.fn().mockReturnThis(),
          maybeSingle: jest.fn().mockResolvedValue({ data: { id: 'u-rec', is_active: true, role: 'participant' }, error: null }),
        })),
        auth: {
          getSession: jest.fn().mockResolvedValue({ data: { session: null }, error: null }),
          onAuthStateChange: jest.fn((cb) => {
            recCb = cb;
            return { data: { subscription: { unsubscribe: jest.fn() } } };
          }),
          mfa: {
            getAuthenticatorAssuranceLevel: jest.fn().mockResolvedValue({ data: { currentLevel: 'aal1', nextLevel: 'aal1' }, error: null }),
            listFactors: jest.fn().mockResolvedValue({ data: { totp: [] }, error: null }),
          },
        },
      });
      const { unmount: u10 } = render(
        <MemoryRouter initialEntries={['/']}>
          <AuthContext.AuthProvider>
            <Routes>
              <Route path="/" element={<div>ROOT_PAGE</div>} />
              <Route path="/signin" element={<div>RECOVERY_SIGNIN_TARGET</div>} />
              <Route path="/dashboard" element={<div>WRONG_DASHBOARD_TARGET</div>} />
            </Routes>
          </AuthContext.AuthProvider>
        </MemoryRouter>,
      );
      await waitFor(() => expect(typeof recCb).toBe('function'));
      await act(async () => {
        const p1 = recCb('PASSWORD_RECOVERY', { access_token: 'jwt', user: { id: 'u-rec', email: 'rec@bce.ac.in' } });
        const p2 = recCb('INITIAL_SESSION', { access_token: 'jwt', user: { id: 'u-rec', email: 'rec@bce.ac.in' } });
        await Promise.all([p1, p2]);
      });
      expect(await screen.findByText('RECOVERY_SIGNIN_TARGET')).toBeInTheDocument();
      expect(screen.queryByText('WRONG_DASHBOARD_TARGET')).not.toBeInTheDocument();
      u10();
    } finally {
      window.history.replaceState({}, '', origUrl || '/');
      sessionStorage.removeItem(origSignIn);
      sessionStorage.removeItem(origRedir);
    }
  });

  test('Dashboard blocks Join Team when profile details are missing and expands Account Profile fields immediately', async () => {
    process.env.REACT_APP_REGISTRATION_OPEN = 'true';
    jest.spyOn(AuthContext, 'useAuth').mockReturnValue({
      configured: true,
      loading: false,
      session: { access_token: 'fake-jwt', user: { id: 'u-incomplete', email: 'newuser@gmail.com' } },
      user: { id: 'u-incomplete', email: 'newuser@gmail.com' },
      profile: {
        id: 'u-incomplete',
        role: 'participant',
        email: 'newuser@gmail.com',
        full_name: 'Technoriti BCE',
        roll_number: '',
        phone: '',
        college: '',
        branch: '',
        has_paid_first_pass: false,
      },
      isPasswordRecovery: false,
      clearPasswordRecovery: jest.fn(),
      refreshProfile: jest.fn(),
      signOut: jest.fn(),
    });

    const edgeSpy = jest.spyOn(supabaseClientModule, 'callEdgeFunction').mockResolvedValue({
      registrations: [],
      joined_registrations: [],
      has_paid_first_pass: false,
      pricing_settings: { first_team_fee_inr: 250, repeat_team_fee_inr: 100 },
      upi_config: { configured: false, vpa: null, payee_name: 'Technoriti' },
    });

    render(
      <MemoryRouter>
        <Dashboard />
      </MemoryRouter>
    );

    const codeInput = await screen.findByLabelText(/Team invite code/i);
    expect(screen.queryByText(/First Pass Unverified/i)).not.toBeInTheDocument();
    fireEvent.change(codeInput, { target: { value: 'TR27-A7C822BBD2' } });
    fireEvent.click(screen.getByRole('button', { name: /Join Team/i }));

    expect(await screen.findByLabelText(/Registration Number \*/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Phone \(10 digits\) \*/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Branch \*/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Year of Study \*/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Your T-Shirt Size \*/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Save & Join Team/i })).toBeInTheDocument();
    expect(edgeSpy).not.toHaveBeenCalledWith('join-registration', expect.anything());
  });

  test('Incomplete profile auto-prompts on Dashboard login and blocks new team/registration on Dashboard & /register', async () => {
    jest.spyOn(AuthContext, 'useAuth').mockReturnValue({
      configured: true,
      loading: false,
      session: { access_token: 'fake-jwt', user: { id: 'u-inc-reg', email: 'inc@bce.ac.in' } },
      user: { id: 'u-inc-reg', email: 'inc@bce.ac.in' },
      profile: {
        id: 'u-inc-reg',
        role: 'participant',
        email: 'inc@bce.ac.in',
        full_name: 'Technoriti BCE',
        roll_number: '',
        phone: '',
        college: '',
        branch: '',
        year_of_study: '',
        tshirt_size: '',
        has_paid_first_pass: false,
      },
      isPasswordRecovery: false,
      clearPasswordRecovery: jest.fn(),
      refreshProfile: jest.fn(),
      signOut: jest.fn(),
    });

    jest.spyOn(supabaseClientModule, 'callEdgeFunction').mockResolvedValue({
      registrations: [],
      joined_registrations: [],
      has_paid_first_pass: false,
      pricing_settings: { first_team_fee_inr: 250, repeat_team_fee_inr: 100 },
      payment_details: { configured: false, bank_name: null, account_number: null, ifsc_code: null },
    });

    const { unmount } = render(
      <MemoryRouter>
        <Dashboard />
      </MemoryRouter>
    );

    // Account Profile auto-opens right after login when required fields are missing
    expect(await screen.findByText(/Profile Setup Required:/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Year of Study \*/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Your T-Shirt Size \*/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Save Account Profile/i })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /New Registration/i }));
    expect(screen.getByText(/save your profile before creating a new registration/i)).toBeInTheDocument();
    unmount();

    // Direct navigation to /register also blocks step 1..4 behind mandatory profile setup
    render(
      <MemoryRouter initialEntries={['/register']}>
        <Register />
      </MemoryRouter>
    );
    expect(await screen.findByText(/Complete Your Account Profile First:/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Year of Study \*/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Your T-Shirt Size \*/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Save Profile & Continue/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /PROCEED TO PAYMENT GATEWAY/i })).not.toBeInTheDocument();
  });

  test('Missing Year of Study alone prompts user right after login and persists 1st-4th Year selection to profiles', async () => {
    const updatePayloads = [];
    const eqMock = jest.fn(() => ({
      select: jest.fn(() => ({
        maybeSingle: jest.fn().mockResolvedValue({ data: { id: 'u-year-1' }, error: null }),
      })),
    }));
    const updateMock = jest.fn((payload) => {
      updatePayloads.push(payload);
      return { eq: eqMock };
    });

    supabaseClientModule.__setMockSupabase({
      from: jest.fn((table) => {
        if (table === 'profiles') {
          return {
            update: updateMock,
            select: jest.fn().mockReturnThis(),
            eq: jest.fn().mockReturnThis(),
            maybeSingle: jest.fn().mockResolvedValue({ data: { has_paid_first_pass: false }, error: null }),
          };
        }
        return {
          select: jest.fn().mockReturnThis(),
          eq: jest.fn().mockReturnThis(),
          maybeSingle: jest.fn().mockResolvedValue({ data: null, error: null }),
        };
      }),
      auth: {},
    });

    const refreshProfileMock = jest.fn().mockResolvedValue(null);
    jest.spyOn(AuthContext, 'useAuth').mockReturnValue({
      configured: true,
      loading: false,
      session: { access_token: 'fake-jwt', user: { id: 'u-year-1', email: 'yr@bce.ac.in' } },
      user: { id: 'u-year-1', email: 'yr@bce.ac.in' },
      profile: {
        id: 'u-year-1',
        role: 'participant',
        email: 'yr@bce.ac.in',
        full_name: 'Sujal Kumar',
        roll_number: '24103123001',
        phone: '9876543210',
        college: 'Bhagalpur College of Engineering, Bhagalpur',
        branch: 'CSE',
        year_of_study: '',
        tshirt_size: 'L',
        has_paid_first_pass: false,
      },
      isPasswordRecovery: false,
      clearPasswordRecovery: jest.fn(),
      refreshProfile: refreshProfileMock,
      signOut: jest.fn(),
    });

    jest.spyOn(supabaseClientModule, 'callEdgeFunction').mockResolvedValue({
      registrations: [],
      joined_registrations: [],
      has_paid_first_pass: false,
      pricing_settings: { first_team_fee_inr: 250, repeat_team_fee_inr: 100 },
      payment_details: { configured: false, bank_name: null, account_number: null, ifsc_code: null },
    });

    render(
      <MemoryRouter>
        <Dashboard />
      </MemoryRouter>
    );

    expect(await screen.findByText(/Profile Setup Required:/i)).toBeInTheDocument();
    const yearInput = screen.getByLabelText(/Year of Study \*/i);
    expect(yearInput).toHaveClass('is-missing-field');

    fireEvent.click(yearInput);
    expect(await screen.findByRole('option', { name: '1st Year' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: '2nd Year' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: '3rd Year' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: '4th Year' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('option', { name: '3rd Year' }));
    fireEvent.click(screen.getByRole('button', { name: /Save Account Profile/i }));

    await waitFor(() => {
      expect(updatePayloads.length).toBeGreaterThanOrEqual(1);
    });
    expect(updatePayloads[0]).toEqual(
      expect.objectContaining({
        year_of_study: '3rd Year',
        tshirt_size: 'L',
        full_name: 'Sujal Kumar',
        branch: 'CSE',
      }),
    );
    expect(eqMock).toHaveBeenCalledWith('id', 'u-year-1');
    await waitFor(() => {
      expect(refreshProfileMock).toHaveBeenCalled();
    });
  });

  test('Footer Developers menu expands Developer 1 (Sujal) and Developer 2 (Aashutosh) with bracketed roles and DevelopersHub/Aashutosh pages render cleanly', () => {
    const { unmount } = render(
      <MemoryRouter>
        <Footer />
      </MemoryRouter>
    );

    const devToggle = screen.getByRole('button', { name: /Developers/i });
    expect(devToggle).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(devToggle);

    expect(devToggle).toHaveAttribute('aria-expanded', 'true');
    const dev1Link = screen.getByRole('link', { name: /Developer 1:\s*Sujal Kumar\s*\(Technical Lead • Full-Stack & Security\)/i });
    const dev2Link = screen.getByRole('link', { name: /Developer 2:\s*Aashutosh Kumar Mishra\s*\(Backend & UI • Backend Architect\)/i });
    expect(dev1Link).toHaveAttribute('href', '/developers/sujal');
    expect(dev2Link).toHaveAttribute('href', '/developers/aashutosh');
    unmount();

    const { unmount: unmountHub } = render(
      <MemoryRouter>
        <DevelopersHub />
      </MemoryRouter>
    );
    expect(screen.getByRole('heading', { name: /Select a Developer/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Both Profiles/i })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('link', { name: /Open Developer 1: Sujal Kumar \(Technical Lead • Full-Stack & Security\)/i })).toHaveAttribute('href', '/developers/sujal');
    expect(screen.getByRole('link', { name: /Open Developer 2: Aashutosh Kumar Mishra \(Backend & UI • Backend Architect\)/i })).toHaveAttribute('href', '/developers/aashutosh');
    fireEvent.click(screen.getByRole('link', { name: /Open Developer 2: Aashutosh Kumar Mishra/i }).closest('article'));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Close full-screen photo/i }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: /Developer 2:\s*Aashutosh Kumar Mishra/i }));
    expect(screen.getByRole('link', { name: /Open Developer 2: Aashutosh Kumar Mishra \(Backend & UI • Backend Architect\)/i })).toHaveAttribute('href', '/developers/aashutosh');
    unmountHub();

    if (!document.fonts) {
      Object.defineProperty(document, 'fonts', {
        value: { ready: Promise.resolve(), load: () => Promise.resolve([]) },
        configurable: true,
      });
    }
    const { unmount: unmountAashutosh } = render(
      <MemoryRouter>
        <DeveloperAashutosh />
      </MemoryRouter>
    );
    expect(screen.getByRole('heading', { name: /Aashutosh Mishra/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Aashutosh Kumar Mishra on LinkedIn/i })).toHaveAttribute('href', 'https://www.linkedin.com/in/-aashu-kr/');
    expect(screen.getByText(/Database & System Architecture/i)).toBeInTheDocument();
    expect(screen.getByText(/Core Layer 01/i)).toBeInTheDocument();
    unmountAashutosh();

    jest.doMock('@fontsource/anton/400.css', () => ({}));
    jest.doMock('@fontsource/inter-tight/500.css', () => ({}));
    jest.doMock('@fontsource/inter-tight/600.css', () => ({}));
    jest.doMock('@fontsource/inter-tight/700.css', () => ({}));
    const Developers = require('./screens/Developers').default;
    const { container: sujalContainer, unmount: unmountSujal } = render(
      <MemoryRouter>
        <Developers />
      </MemoryRouter>
    );
    expect(screen.getByRole('link', { name: /Sign-in & Google OAuth \(PKCE\)/i })).toHaveAttribute('href', '/signin');
    expect(screen.getByRole('link', { name: /Admin Portal & Two-Factor Login/i })).toHaveAttribute('href', '/admin-login');
    expect(screen.getByRole('link', { name: /Participant Dashboard/i })).toHaveAttribute('href', '/dashboard');
    expect(screen.getByRole('link', { name: /Events & Registration Flow/i })).toHaveAttribute('href', '/events');
    expect(screen.getByRole('link', { name: /Leadership & Team/i })).toHaveAttribute('href', '/team');
    expect(sujalContainer.textContent).not.toMatch(/\b(frontend|UI developer|CTO|Principal|Chief)\b/i);
    unmountSujal();
  });

  test('Footer and public CTAs condition Sign In, Create Account, Admin Login, and Participate/Dashboard links on auth & registration state', () => {
    const About = require('./screens/About').default;
    const FaqPage = require('./screens/FaqPage').default;
    const StaffAttendance = require('./screens/StaffAttendance').default;
    const prevRegOpen = process.env.REACT_APP_REGISTRATION_OPEN;
    process.env.REACT_APP_REGISTRATION_OPEN = 'true';

    const assertFooterStaffLinks = () => {
      const adminPanelLinks = screen.getAllByRole('link', { name: /^Admin Panel$/i });
      expect(adminPanelLinks).toHaveLength(1);
      expect(adminPanelLinks[0]).toHaveAttribute('href', '/admin-login?redirect=/admin');
      const staffAttendanceLinks = screen.getAllByRole('link', { name: /^Staff Attendance$/i });
      expect(staffAttendanceLinks).toHaveLength(1);
      expect(staffAttendanceLinks[0]).toHaveAttribute('href', '/staff');
      expect(screen.queryByRole('link', { name: /Admin Desk/i })).not.toBeInTheDocument();
      expect(screen.queryByRole('link', { name: /Admin Login/i })).not.toBeInTheDocument();
    };

    try {
      // 1. Signed-out visitor: Footer shows Sign In, Create Account, Admin Panel, and Staff Attendance
      const signedOutAuth = {
        configured: true,
        loading: false,
        session: null,
        user: null,
        profile: null,
        isPasswordRecovery: false,
        clearPasswordRecovery: jest.fn(),
        refreshProfile: jest.fn(),
        signOut: jest.fn(),
      };
      jest.spyOn(AuthContext, 'useAuth').mockReturnValue(signedOutAuth);

      const { rerender, unmount } = render(
        <MemoryRouter>
          <Footer />
        </MemoryRouter>
      );
      expect(screen.getByRole('link', { name: /Participant Sign In/i })).toHaveAttribute('href', '/signin');
      expect(screen.getByRole('link', { name: /Create Account/i })).toHaveAttribute('href', '/signup');
      expect(screen.queryByRole('link', { name: /Delegate Dashboard/i })).not.toBeInTheDocument();
      assertFooterStaffLinks();

      // 2. Signed-in participant: Footer hides Sign In / Create Account, shows Participate & Dashboard plus static staff links
      const participantAuth = {
        configured: true,
        loading: false,
        session: { access_token: 'part-jwt', user: { id: 'p-1', email: 'part@bce.ac.in' } },
        user: { id: 'p-1', email: 'part@bce.ac.in' },
        profile: { id: 'p-1', role: 'participant', is_active: true },
        isPasswordRecovery: false,
        clearPasswordRecovery: jest.fn(),
        refreshProfile: jest.fn(),
        signOut: jest.fn(),
      };
      AuthContext.useAuth.mockReturnValue(participantAuth);
      rerender(
        <MemoryRouter>
          <Footer />
        </MemoryRouter>
      );
      expect(screen.queryByRole('link', { name: /Create Account/i })).not.toBeInTheDocument();
      expect(screen.queryByRole('link', { name: /Participant Sign In/i })).not.toBeInTheDocument();
      expect(screen.getByRole('link', { name: /Event Participation/i })).toHaveAttribute('href', '/register');
      expect(screen.getByRole('link', { name: /Delegate Dashboard/i })).toHaveAttribute('href', '/dashboard');
      assertFooterStaffLinks();

      // 3. Signed-in active staff: Footer keeps Admin Panel & Staff Attendance while still hiding auth links
      AuthContext.useAuth.mockReturnValue({
        configured: true,
        loading: false,
        session: { access_token: 'adm-jwt', user: { id: 'a-1', email: 'admin@bce.ac.in' } },
        user: { id: 'a-1', email: 'admin@bce.ac.in' },
        profile: { id: 'a-1', role: 'super_admin', is_active: true },
        isPasswordRecovery: false,
        clearPasswordRecovery: jest.fn(),
        refreshProfile: jest.fn(),
        signOut: jest.fn(),
      });
      rerender(
        <MemoryRouter>
          <Footer />
        </MemoryRouter>
      );
      expect(screen.queryByRole('link', { name: /Create Account/i })).not.toBeInTheDocument();
      assertFooterStaffLinks();
      unmount();

      // 3b. Security check: Footer links do not expose staff/admin data; /staff and /admin remain role-gated
      AuthContext.useAuth.mockReturnValue(signedOutAuth);
      const { rerender: rerenderStaff, unmount: unmountStaff } = render(
        <MemoryRouter initialEntries={['/staff']}>
          <Routes>
            <Route path="/staff" element={<StaffAttendance />} />
          </Routes>
        </MemoryRouter>
      );
      expect(screen.getByRole('heading', { name: /Staff only/i })).toBeInTheDocument();
      expect(screen.getByRole('link', { name: /Staff Sign In/i })).toHaveAttribute('href', '/admin-login?redirect=%2Fstaff');
      expect(screen.queryByText(/Attendance & Verify/i)).not.toBeInTheDocument();

      AuthContext.useAuth.mockReturnValue(participantAuth);
      rerenderStaff(
        <MemoryRouter initialEntries={['/staff']}>
          <Routes>
            <Route path="/staff" element={<StaffAttendance />} />
          </Routes>
        </MemoryRouter>
      );
      expect(screen.getByRole('heading', { name: /Staff only/i })).toBeInTheDocument();
      expect(screen.queryByText(/Attendance & Verify/i)).not.toBeInTheDocument();
      unmountStaff();

      AuthContext.useAuth.mockReturnValue(signedOutAuth);
      const { rerender: rerenderAdmin, unmount: unmountAdmin } = render(
        <MemoryRouter initialEntries={['/admin']}>
          <Routes>
            <Route path="/admin" element={<Admin />} />
            <Route path="/admin-login" element={<div>ADMIN LOGIN GATE</div>} />
          </Routes>
        </MemoryRouter>
      );
      expect(screen.getByText('ADMIN LOGIN GATE')).toBeInTheDocument();

      AuthContext.useAuth.mockReturnValue(participantAuth);
      rerenderAdmin(
        <MemoryRouter initialEntries={['/admin']}>
          <Routes>
            <Route path="/admin" element={<Admin />} />
            <Route path="/admin-login" element={<AdminLogin />} />
          </Routes>
        </MemoryRouter>
      );
      expect(screen.getByRole('alert')).toHaveTextContent('You do not have permission to access the Admin Portal.');
      unmountAdmin();

      // Restore active staff mock for About & FaqPage CTA checks below
      AuthContext.useAuth.mockReturnValue({
        configured: true,
        loading: false,
        session: { access_token: 'adm-jwt', user: { id: 'a-1', email: 'admin@bce.ac.in' } },
        user: { id: 'a-1', email: 'admin@bce.ac.in' },
        profile: { id: 'a-1', role: 'super_admin', is_active: true },
        isPasswordRecovery: false,
        clearPasswordRecovery: jest.fn(),
        refreshProfile: jest.fn(),
        signOut: jest.fn(),
      });

      // 4. Logged-in About & FaqPage swap "Register for Festival" / "Register Now" to "Participate Now" (or "Open Dashboard" when closed)
      const { unmount: unmountAbout } = render(
        <MemoryRouter>
          <About />
        </MemoryRouter>
      );
      expect(screen.getByRole('link', { name: /Participate Now/i })).toHaveAttribute('href', '/register');
      expect(screen.queryByRole('link', { name: /Register for Festival/i })).not.toBeInTheDocument();
      unmountAbout();

      process.env.REACT_APP_REGISTRATION_OPEN = 'false';
      render(
        <MemoryRouter>
          <FaqPage />
        </MemoryRouter>
      );
      expect(screen.getByRole('link', { name: /Open Dashboard/i })).toHaveAttribute('href', '/dashboard');
      expect(screen.queryByRole('link', { name: /Register Now/i })).not.toBeInTheDocument();
    } finally {
      if (prevRegOpen === undefined) {
        delete process.env.REACT_APP_REGISTRATION_OPEN;
      } else {
        process.env.REACT_APP_REGISTRATION_OPEN = prevRegOpen;
      }
    }
  });

  test('Register Step 2 enforces Competition -> Solo/Team -> Team Name order and independent per-arena config for Additional Competitions', async () => {
    supabaseClientModule.__setMockSupabase({
      from: jest.fn(() => ({
        select: jest.fn().mockReturnThis(),
        eq: jest.fn().mockReturnThis(),
        maybeSingle: jest.fn().mockResolvedValue({ data: null, error: null }),
      })),
    });
    jest.spyOn(AuthContext, 'useAuth').mockReturnValue({
      configured: true,
      loading: false,
      session: { access_token: 'fake-jwt', user: { id: 'u-order-1', email: 'order@bce.ac.in' } },
      user: { id: 'u-order-1', email: 'order@bce.ac.in' },
      profile: {
        id: 'u-order-1',
        role: 'participant',
        email: 'order@bce.ac.in',
        full_name: 'Order Tester',
        roll_number: '24103123042',
        phone: '9876543210',
        college: 'Bhagalpur College of Engineering, Bhagalpur',
        branch: 'ECE',
        year_of_study: '3rd Year',
        tshirt_size: 'M',
        is_active: true,
      },
      isPasswordRecovery: false,
      clearPasswordRecovery: jest.fn(),
      refreshProfile: jest.fn().mockResolvedValue(null),
      signOut: jest.fn(),
    });

    const checkSpy = jest.spyOn(supabaseClientModule, 'checkTeamNameAvailability').mockImplementation(async (name, compIds) => {
      const clean = String(name || '').toLowerCase();
      if (Array.isArray(compIds) && compIds.includes('mazesolver') && clean === 'alpha squad') {
        return { available: false, conflicting_competition_ids: ['mazesolver'] };
      }
      return { available: true, conflicting_competition_ids: [] };
    });

    const callEdgeSpy = jest.spyOn(supabaseClientModule, 'callEdgeFunction').mockImplementation(async (fnName) => {
      if (fnName === 'create-registration') {
        return {
          registration: {
            id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
            pass_code: 'TR27-MULTI1',
            full_name: 'Order Tester',
            computed_total_inr: 350,
            status: 'PENDING_PAYMENT',
          },
          payment_details: { configured: true, bank_name: 'SBI', account_number: '111122223333', ifsc_code: 'SBIN0000037' },
        };
      }
      return {};
    });

    render(
      <MemoryRouter>
        <Register />
      </MemoryRouter>
    );

    // Advance from Delegate Info to Arenas
    fireEvent.click(screen.getByRole('button', { name: /Next/i }));
    await screen.findByText(/02 \/\/ Arena Selection/i);

    // Primary Competition appears before Team Name, and typing Team Name before selecting competition does not fake availability
    const primaryInput = screen.getByLabelText(/Primary Competition \*/i);
    const teamSizeInput = screen.getByLabelText(/Team Size \*/i);
    const primaryTeamInput = screen.getByLabelText(/^Team Name \*$/i);
    expect(primaryInput.compareDocumentPosition(teamSizeInput) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(teamSizeInput.compareDocumentPosition(primaryTeamInput) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(teamSizeInput).toBeDisabled();

    fireEvent.change(primaryTeamInput, { target: { value: 'Alpha Squad' } });
    expect(screen.getByText(/Select a primary competition above to verify name availability/i)).toBeInTheDocument();
    expect(checkSpy).not.toHaveBeenCalled();

    // Pick Hackathon -> checks primary availability for ['hackathon'] and shows Solo/Team controls
    fireEvent.change(primaryInput, { target: { value: 'hackathon' } });
    await waitFor(() => {
      expect(checkSpy).toHaveBeenCalledWith('Alpha Squad', ['hackathon']);
    });
    expect(await screen.findByText(/Available in The Limited-AI Hackathon/i)).toBeInTheDocument();
    expect(screen.getByDisplayValue(/3 Members/i)).toBeInTheDocument();

    // Select Maze Solver in Additional Competitions -> opens per-competition card immediately
    fireEvent.change(screen.getByLabelText(/Additional Competitions \(Optional\)/i), { target: { value: 'mazesolver' } });

    const addNameInput = await screen.findByLabelText(/Team or entry name for The Maze Solver/i);
    expect(addNameInput).toHaveValue('Alpha Squad');

    // Pre-filled 'Alpha Squad' is rejected ONLY for RC Plane -> Next is disabled until unique RC Plane team name is entered
    expect(await screen.findByText(/Not Available — already registered in The Maze Solver/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Next/i })).toBeDisabled();

    // Update RC Plane team size to 3 and enter unique name 'Sky Hawks'
    fireEvent.change(screen.getByLabelText(/Team Size for The Maze Solver/i), { target: { value: '3' } });
    fireEvent.change(addNameInput, { target: { value: 'Sky Hawks' } });
    await waitFor(() => {
      expect(checkSpy).toHaveBeenCalledWith('Sky Hawks', ['mazesolver']);
    });
    expect(await screen.findByText(/Available in The Maze Solver/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Next/i }));
    await screen.findByText(/03 \/\/ Campus Accommodation/i);
    fireEvent.click(screen.getByRole('button', { name: /Next/i }));

    expect(await screen.findByText(/Sky Hawks/i)).toBeInTheDocument();
    fireEvent.click(await screen.findByRole('button', { name: /PROCEED TO PAYMENT GATEWAY/i }));

    await waitFor(() => {
      expect(callEdgeSpy).toHaveBeenCalledWith(
        'create-registration',
        expect.objectContaining({
          method: 'POST',
          body: expect.objectContaining({
            primary_arena_id: 'hackathon',
            team_name: 'Alpha Squad',
            additional_arena_ids: ['mazesolver'],
            additional_arenas: [{ competition_id: 'mazesolver', team_size: 3, team_name: 'Sky Hawks' }],
          }),
        }),
      );
    });
  });

  test('Admin panel Settings page organizes toggles category-wise and switches live gates cleanly', async () => {
    const refreshRegistrationStatus = jest.fn().mockResolvedValue(false);
    jest.spyOn(AuthContext, 'useAuth').mockReturnValue({
      configured: true,
      loading: false,
      session: { user: { id: 'admin-1', email: 'admin@example.com' } },
      user: { id: 'admin-1', email: 'admin@example.com' },
      profile: {
        id: 'admin-1',
        email: 'admin@example.com',
        full_name: 'Event Admin',
        role: 'admin',
        is_active: true,
      },
      profileLoadError: false,
      mfaLoadError: false,
      authError: null,
      isPasswordRecovery: false,
      aal: { currentLevel: 'aal2', nextLevel: 'aal2' },
      mfaFactors: [{ id: 'f1', status: 'verified', factor_type: 'totp' }],
      needsMfaChallenge: false,
      registrationOpen: true,
      signupOpen: true,
      signinOpen: true,
      registrationStatusLoading: false,
      refreshRegistrationStatus,
      refreshMfaStatus: jest.fn(),
      refreshProfile: jest.fn(),
      signOut: jest.fn(),
    });

    let gateOpen = true;
    let signupOpen = true;
    let signinOpen = true;
    let prizesVisible = false;
    let hackathonActive = true;
    const callEdgeSpy = jest.spyOn(supabaseClientModule, 'callEdgeFunction').mockImplementation(async (fn, opts = {}) => {
      if (fn === 'get-admin-registrations') {
        return { registrations: [], pagination: { page: 1, total: 0, total_pages: 1 }, summary: {} };
      }
      if (fn === 'manage-documents' && opts.method === 'GET') {
        return { documents: [] };
      }
      if (fn === 'manage-competitions' && opts.method === 'GET') {
        return {
          competitions: [
            {
              id: 'hackathon',
              num_id: 1,
              title: 'The Limited-AI Hackathon',
              category_id: 'coding',
              category: 'Coding & Cybersecurity',
              venue: 'Main Block',
              min_team_size: 2,
              max_team_size: 4,
              is_active: hackathonActive,
            },
          ],
          accommodation_plans: [
            { id: 'lodging', name: 'Campus Lodging Only', price_per_person_inr: 50, is_active: true },
          ],
          pricing_settings: {
            first_team_fee_inr: 250,
            repeat_team_fee_inr: 100,
            registration_open: gateOpen,
            signup_open: signupOpen,
            signin_open: signinOpen,
            prizes_visible: prizesVisible,
          },
          payment_settings: { id: 'default', bank_name: 'SBI', account_number: '111122223333', ifsc_code: 'SBIN0000037' },
        };
      }
      if (
        fn === 'manage-competitions' &&
        opts.method === 'PATCH' &&
        (opts.body?.target === 'portal_gates' || opts.body?.target === 'registration_status')
      ) {
        if (typeof opts.body.registration_open === 'boolean') gateOpen = opts.body.registration_open;
        if (typeof opts.body.signup_open === 'boolean') signupOpen = opts.body.signup_open;
        if (typeof opts.body.signin_open === 'boolean') signinOpen = opts.body.signin_open;
        if (typeof opts.body.prizes_visible === 'boolean') prizesVisible = opts.body.prizes_visible;
        return {
          pricing_settings: {
            first_team_fee_inr: 250,
            repeat_team_fee_inr: 100,
            registration_open: gateOpen,
            signup_open: signupOpen,
            signin_open: signinOpen,
            prizes_visible: prizesVisible,
          },
        };
      }
      if (fn === 'manage-competitions' && opts.method === 'PATCH' && opts.body?.id === 'hackathon') {
        hackathonActive = opts.body.is_active;
        return { competition: { id: 'hackathon', is_active: hackathonActive } };
      }
      return {};
    });

    render(
      <MemoryRouter>
        <Admin />
      </MemoryRouter>,
    );

    const settingsNavBtn = await screen.findByRole('button', { name: /^Settings$/i });
    fireEvent.click(settingsNavBtn);

    expect(await screen.findByText(/Portal & System Settings/i)).toBeInTheDocument();
    expect(screen.getByText(/01 · Portal Access & Registration Gates/i)).toBeInTheDocument();
    expect(screen.getByText(/02 · Competition Categories & Event Toggles/i)).toBeInTheDocument();
    expect(screen.getByText(/03 · Campus Accommodation & Mess Plans/i)).toBeInTheDocument();
    expect(screen.getByText(/04 · Notices & Official Downloads Visibility/i)).toBeInTheDocument();
    expect(screen.getByText(/05 · Finance, Security & Workspace Preferences/i)).toBeInTheDocument();

    const signupSwitch = screen.getByRole('switch', { name: /Account Sign-Up/i });
    const signinSwitch = screen.getByRole('switch', { name: /Participant Sign-In/i });
    const gateSwitch = screen.getByRole('switch', { name: /Event Registration & Participation/i });
    const prizesSwitch = screen.getByRole('switch', { name: /Public Prize Pool & Awards Visibility/i });
    expect(signupSwitch).toHaveAttribute('aria-checked', 'true');
    expect(signinSwitch).toHaveAttribute('aria-checked', 'true');
    expect(gateSwitch).toHaveAttribute('aria-checked', 'true');
    expect(prizesSwitch).toHaveAttribute('aria-checked', 'false');

    fireEvent.click(prizesSwitch);
    await waitFor(() => {
      expect(callEdgeSpy).toHaveBeenCalledWith('manage-competitions', {
        method: 'PATCH',
        body: { target: 'portal_gates', prizes_visible: true },
      });
    });
    await waitFor(() => {
      expect(prizesSwitch).toHaveAttribute('aria-checked', 'true');
    });

    fireEvent.click(signupSwitch);
    await waitFor(() => {
      expect(callEdgeSpy).toHaveBeenCalledWith('manage-competitions', {
        method: 'PATCH',
        body: { target: 'portal_gates', signup_open: false },
      });
    });

    fireEvent.click(signinSwitch);
    await waitFor(() => {
      expect(callEdgeSpy).toHaveBeenCalledWith('manage-competitions', {
        method: 'PATCH',
        body: { target: 'portal_gates', signin_open: false },
      });
    });

    fireEvent.click(gateSwitch);
    await waitFor(() => {
      expect(callEdgeSpy).toHaveBeenCalledWith('manage-competitions', {
        method: 'PATCH',
        body: { target: 'portal_gates', registration_open: false },
      });
    });
    await waitFor(() => {
      expect(refreshRegistrationStatus).toHaveBeenCalled();
    });
    await waitFor(() => {
      expect(gateSwitch).toHaveAttribute('aria-checked', 'false');
    });

    const compSwitch = screen.getByRole('switch', { name: /1\. The Limited-AI Hackathon/i });
    expect(compSwitch).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(compSwitch);

    await waitFor(() => {
      expect(callEdgeSpy).toHaveBeenCalledWith('manage-competitions', {
        method: 'PATCH',
        body: { id: 'hackathon', is_active: false },
      });
    });
  });

  test('AuthUI honors separate AuthContext signupOpen, signinOpen, and registrationOpen flags', () => {
    delete process.env.REACT_APP_REGISTRATION_OPEN;

    // 1. Account Sign-Up open even when Event Registration is paused
    jest.spyOn(AuthContext, 'useAuth').mockReturnValue({
      configured: true,
      loading: false,
      session: null,
      user: null,
      profile: null,
      registrationOpen: false,
      signupOpen: true,
      signinOpen: true,
      registrationStatusLoading: false,
      clearAuthError: jest.fn(),
    });

    const { unmount: unmountSignupOpen } = render(
      <MemoryRouter>
        <AuthUI initialIsSignIn={false} />
      </MemoryRouter>,
    );
    expect(screen.queryByText(/Registrations open soon/i)).not.toBeInTheDocument();
    expect(screen.getByLabelText(/^Email$/i)).toBeEnabled();
    unmountSignupOpen();

    // 2. Account Sign-Up paused when signupOpen is false
    jest.spyOn(AuthContext, 'useAuth').mockReturnValue({
      configured: true,
      loading: false,
      session: null,
      user: null,
      profile: null,
      registrationOpen: true,
      signupOpen: false,
      signinOpen: true,
      registrationStatusLoading: false,
      clearAuthError: jest.fn(),
    });

    const { unmount: unmountSignupPaused } = render(
      <MemoryRouter>
        <AuthUI initialIsSignIn={false} />
      </MemoryRouter>,
    );
    expect(screen.getByText(/New account sign-ups are currently paused/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^Email$/i)).toBeDisabled();
    unmountSignupPaused();

    // 3. Participant Sign-In paused when signinOpen is false
    jest.spyOn(AuthContext, 'useAuth').mockReturnValue({
      configured: true,
      loading: false,
      session: null,
      user: null,
      profile: null,
      registrationOpen: true,
      signupOpen: true,
      signinOpen: false,
      registrationStatusLoading: false,
      clearAuthError: jest.fn(),
    });

    render(
      <MemoryRouter>
        <AuthUI initialIsSignIn />
      </MemoryRouter>,
    );
    expect(screen.getByText(/Participant sign-in is currently paused/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^Email$/i)).toBeDisabled();
  });

  test('Dashboard shows live team suggestion when typing TR27 code and opens payment modal after joining', async () => {
    jest.spyOn(AuthContext, 'useAuth').mockReturnValue({
      configured: true,
      loading: false,
      session: { access_token: 'tok-user', user: { id: 'u-join', email: 'joiner@bce.edu' } },
      user: { id: 'u-join', email: 'joiner@bce.edu' },
      profile: {
        id: 'u-join',
        role: 'participant',
        email: 'joiner@bce.edu',
        full_name: 'Join Tester',
        roll_number: '24103123015',
        phone: '9876543210',
        college: 'Bhagalpur College of Engineering, Bhagalpur',
        branch: 'CSE',
        year_of_study: '2nd Year',
        tshirt_size: 'L',
        is_active: true,
      },
      registrationOpen: true,
      signupOpen: true,
      signinOpen: true,
      registrationStatusLoading: false,
      clearAuthError: jest.fn(),
      refreshProfile: jest.fn(),
      signOut: jest.fn(),
    });

    const callEdgeSpy = jest.spyOn(supabaseClientModule, 'callEdgeFunction').mockImplementation(async (fn, opts = {}) => {
      if (fn === 'get-my-registrations') {
        return {
          registrations: [],
          joined_registrations: [],
          pricing_settings: { first_team_fee_inr: 250, repeat_team_fee_inr: 100, registration_open: true },
          payment_details: {
            configured: true,
            bank_name: 'State Bank of India',
            account_number: '112233445566',
            ifsc_code: 'SBIN0001234',
          },
        };
      }
      if (fn === 'join-registration' && opts.body?.action === 'preview') {
        return {
          matches: [
            {
              registration_id: 'reg-join-1',
              pass_code: 'TR27-D0FB33424F',
              team_name: 'Rocket Squad',
              leader_name: 'Leader One',
              primary_arena_id: 'hackathon',
              competition_title: 'The Limited-AI Hackathon',
              team_size: 4,
              occupied_slots: 1,
              remaining_slots: 3,
              your_fee_inr: 250,
              already_joined: false,
              is_leader: false,
              can_join: true,
              additional_arenas: [],
            },
          ],
          payment_details: {
            configured: true,
            bank_name: 'State Bank of India',
            account_number: '112233445566',
            ifsc_code: 'SBIN0001234',
          },
        };
      }
      if (fn === 'join-registration' && opts.method === 'POST' && !opts.body?.action) {
        return {
          membership: {
            role: 'member',
            registration_id: 'reg-join-1',
            member_id: 'mem-1',
            pass_code: 'TR27-D0FB33424F',
            team_name: 'Rocket Squad',
            primary_arena_id: 'hackathon',
            primary_competition: { id: 'hackathon', title: 'The Limited-AI Hackathon' },
            fee_inr: 250,
            payment_status: 'PENDING_PAYMENT',
            already_joined: false,
          },
          payment_details: {
            configured: true,
            bank_name: 'State Bank of India',
            account_number: '112233445566',
            ifsc_code: 'SBIN0001234',
          },
        };
      }
      return {};
    });

    render(
      <MemoryRouter>
        <Dashboard />
      </MemoryRouter>,
    );

    const codeInput = await screen.findByLabelText(/Team invite code/i);
    fireEvent.change(codeInput, { target: { value: 'TR27-D0FB33424F' } });

    expect(await screen.findByText(/Matching Team Suggestion/i)).toBeInTheDocument();
    expect(screen.getByText(/Team: Rocket Squad/i)).toBeInTheDocument();
    const suggestionJoinBtn = screen.getByRole('button', { name: /Join & Pay ₹250/i });

    fireEvent.click(suggestionJoinBtn);

    await waitFor(() => {
      expect(callEdgeSpy).toHaveBeenCalledWith('join-registration', {
        method: 'POST',
        body: { pass_code: 'TR27-D0FB33424F' },
      });
    });

    expect(await screen.findByText(/Submit Payment UTR • TR27-D0FB33424F/i)).toBeInTheDocument();
    expect(screen.getByText(/State Bank of India/i)).toBeInTheDocument();
    expect(screen.getByText(/112233445566/i)).toBeInTheDocument();
    expect(screen.getByText(/SBIN0001234/i)).toBeInTheDocument();
  });

  test('Dashboard top Refresh button re-fetches live registrations, profile, and registration status seamlessly', async () => {
    const refreshProfileMock = jest.fn().mockResolvedValue(null);
    const refreshRegStatusMock = jest.fn().mockResolvedValue(true);

    jest.spyOn(AuthContext, 'useAuth').mockReturnValue({
      configured: true,
      loading: false,
      session: { access_token: 'tok-refresh', user: { id: 'u-ref', email: 'refresh@bce.edu' } },
      user: { id: 'u-ref', email: 'refresh@bce.edu' },
      profile: {
        id: 'u-ref',
        role: 'participant',
        email: 'refresh@bce.edu',
        full_name: 'Refresh Tester',
        roll_number: '24103123099',
        phone: '9876543210',
        college: 'Bhagalpur College of Engineering, Bhagalpur',
        branch: 'CSE',
        year_of_study: '3rd Year',
        tshirt_size: 'L',
        is_active: true,
      },
      registrationOpen: true,
      signupOpen: true,
      signinOpen: true,
      registrationStatusLoading: false,
      clearAuthError: jest.fn(),
      refreshProfile: refreshProfileMock,
      refreshRegistrationStatus: refreshRegStatusMock,
      signOut: jest.fn(),
    });

    let fetchCount = 0;
    const callEdgeSpy = jest.spyOn(supabaseClientModule, 'callEdgeFunction').mockImplementation(async (fn) => {
      if (fn === 'get-my-registrations') {
        fetchCount += 1;
        const isUpdated = fetchCount >= 2;
        return {
          registrations: [],
          joined_registrations: [
            {
              id: 'reg-ref-1',
              member_id: 'mem-ref-1',
              pass_code: 'TR27-D0FB33424F',
              team_name: 'rox',
              full_name: 'ravi kumar',
              primary_arena_id: 'rcplane',
              primary_competition: { id: 'rcplane', title: 'The RC Plane Challenge' },
              team_size: 3,
              accommodation_id: 'none',
              member_fee_inr: 250,
              member_payment_status: isUpdated ? 'VERIFIED' : 'REJECTED',
              member_utr_number: '555555555555',
              member_rejection_reason: isUpdated ? null : 'utr not accepted',
              arenas: [],
              members: [],
            },
          ],
          pricing_settings: { first_team_fee_inr: 250, repeat_team_fee_inr: 100, registration_open: true },
          payment_details: { configured: true, bank_name: 'SBI', account_number: '112233445566', ifsc_code: 'SBIN0001234' },
        };
      }
      return {};
    });

    render(
      <MemoryRouter>
        <Dashboard />
      </MemoryRouter>,
    );

    expect(await screen.findByText(/Rejection Reason: utr not accepted/i)).toBeInTheDocument();

    const refreshBtn = screen.getByRole('button', { name: /Refresh dashboard/i });
    fireEvent.click(refreshBtn);

    await waitFor(() => {
      expect(callEdgeSpy).toHaveBeenCalledTimes(2);
      expect(refreshProfileMock).toHaveBeenCalledTimes(1);
      expect(refreshRegStatusMock).toHaveBeenCalledTimes(1);
    });

    expect(await screen.findByText(/^VERIFIED$/i)).toBeInTheDocument();
    expect(screen.queryByText(/Rejection Reason: utr not accepted/i)).not.toBeInTheDocument();
  });

  test('Legal (/policies) preserves existing privacy notice and discloses Google OAuth & email sign-in code scope', () => {
    const Legal = require('./screens/Legal').default;
    const { unmount } = render(
      <MemoryRouter>
        <Legal />
      </MemoryRouter>
    );

    expect(screen.getByRole('heading', { name: /01 \/\/ Participant Data & Privacy Notice/i })).toBeInTheDocument();
    expect(screen.getByText(/collects delegate account credentials/i)).toBeInTheDocument();
    expect(screen.getByText(/receives only their Google account name, email address, and profile photo from Google/i)).toBeInTheDocument();
    expect(screen.getByText(/does not read any other Google data/i)).toBeInTheDocument();
    expect(screen.getByText(/Email sign-in codes are sent to the delegate's email address only for signing in/i)).toBeInTheDocument();
    expect(screen.getByText(/Authentication and role-based access are strictly enforced on the server/i)).toBeInTheDocument();
    unmount();
  });

  test('Public prize visibility defaults to hidden and toggles cleanly across EventCard, About, FaqPage, and catalog helpers', () => {
    const AuthContext = require('./context/AuthContext');
    const EventCard = require('./components/event_card').default;
    const About = require('./screens/About').default;
    const FaqPage = require('./screens/FaqPage').default;
    const { competitionsList, getLensSlides, getCinematicItems } = require('./content/events');
    const { getAboutUsText } = require('./content/about_us');
    const { getVisibleFaqs } = require('./content/faq');
    const { getEventsPageSubtitle } = require('./content/subtitle_texts');

    // Helpers default to hidden
    expect(getLensSlides(competitionsList)[0].caption).not.toMatch(/Prize Pool|₹/i);
    expect(getCinematicItems(competitionsList)[0].prize).toBeUndefined();
    expect(getVisibleFaqs().some((f) => f.category === 'PRIZES')).toBe(false);
    expect(getEventsPageSubtitle()).not.toMatch(/prize pool|1,00,000/i);

    // Helpers reveal prizes when enabled
    expect(getLensSlides(competitionsList, { showPrizes: true })[0].caption).toMatch(/₹5,000 Prize Pool/i);
    expect(getCinematicItems(competitionsList, { showPrizes: true })[0].prize).toMatch(/₹5,000 Prize Pool/i);
    expect(getVisibleFaqs(true).some((f) => f.category === 'PRIZES')).toBe(true);
    expect(getEventsPageSubtitle(true)).toMatch(/₹1,00,000\+ prize pool/i);

    // About Us snippet respects toggle
    const { container: aboutTextHidden, unmount: uAboutHidden } = render(getAboutUsText(false));
    expect(aboutTextHidden.textContent).not.toMatch(/prize pool|1,00,000/i);
    uAboutHidden();

    const { container: aboutTextShown, unmount: uAboutShown } = render(getAboutUsText(true));
    expect(aboutTextShown.textContent).toMatch(/prize pool exceeding ₹1,00,000/i);
    uAboutShown();

    // 1. Hidden across EventCard, About, FaqPage when prizesVisible=false
    const authSpy = jest.spyOn(AuthContext, 'useAuth').mockReturnValue({
      configured: false,
      loading: false,
      session: null,
      user: null,
      profile: null,
      registrationOpen: false,
      signupOpen: false,
      signinOpen: true,
      prizesVisible: false,
    });

    const { unmount: uCardHidden } = render(
      <MemoryRouter>
        <EventCard eventid="1" competition={competitionsList[0]} />
      </MemoryRouter>,
    );
    expect(screen.queryByText(/Prize Pool/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/₹5,000/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Certificate of Excellence/i)).not.toBeInTheDocument();
    uCardHidden();

    const { unmount: uAboutPageHidden } = render(
      <MemoryRouter>
        <About />
      </MemoryRouter>,
    );
    expect(screen.queryByText(/₹1L\+/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/^Prize Pool$/i)).not.toBeInTheDocument();
    uAboutPageHidden();

    const { unmount: uFaqHidden } = render(
      <MemoryRouter>
        <FaqPage />
      </MemoryRouter>,
    );
    expect(screen.queryByText(/How are cash prizes distributed/i)).not.toBeInTheDocument();
    uFaqHidden();

    // 2. Shown across EventCard, About, FaqPage when prizesVisible=true
    authSpy.mockReturnValue({
      configured: false,
      loading: false,
      session: null,
      user: null,
      profile: null,
      registrationOpen: false,
      signupOpen: false,
      signinOpen: true,
      prizesVisible: true,
    });

    const { unmount: uCardShown } = render(
      <MemoryRouter>
        <EventCard eventid="1" competition={competitionsList[0]} />
      </MemoryRouter>,
    );
    expect(screen.getByText(/Prize Pool/i)).toBeInTheDocument();
    expect(screen.getByText(/₹5,000/i)).toBeInTheDocument();
    expect(screen.getByText(/1st: ₹3,000 \| 2nd: ₹2,000 \| 3rd: Certificate of Excellence/i)).toBeInTheDocument();
    uCardShown();

    const { unmount: uAboutPageShown } = render(
      <MemoryRouter>
        <About />
      </MemoryRouter>,
    );
    expect(screen.getByText(/₹1L\+/i)).toBeInTheDocument();
    expect(screen.getByText(/^Prize Pool$/i)).toBeInTheDocument();
    uAboutPageShown();

    const { unmount: uFaqShown } = render(
      <MemoryRouter>
        <FaqPage />
      </MemoryRouter>,
    );
    expect(screen.getByText(/How are cash prizes distributed/i)).toBeInTheDocument();
    uFaqShown();
  });

  test('QuestionnaireItem emits no React DOM warnings for inert or render prop across Register steps', async () => {
    supabaseClientModule.__setMockSupabase({
      from: jest.fn(() => ({
        select: jest.fn().mockReturnThis(),
        eq: jest.fn().mockReturnThis(),
        maybeSingle: jest.fn().mockResolvedValue({ data: null, error: null }),
      })),
    });
    jest.spyOn(AuthContext, 'useAuth').mockReturnValue({
      configured: true,
      loading: false,
      session: { access_token: 'fake-jwt', user: { id: 'u-dom-warn', email: 'domwarn@bce.ac.in' } },
      user: { id: 'u-dom-warn', email: 'domwarn@bce.ac.in' },
      profile: {
        id: 'u-dom-warn',
        role: 'participant',
        email: 'domwarn@bce.ac.in',
        full_name: 'DOM Tester',
        roll_number: '24103123099',
        phone: '9876543210',
        college: 'Bhagalpur College of Engineering, Bhagalpur',
        branch: 'CSE',
        year_of_study: '3rd Year',
        tshirt_size: 'L',
        is_active: true,
      },
      registrationOpen: true,
      isPasswordRecovery: false,
      clearPasswordRecovery: jest.fn(),
      refreshProfile: jest.fn().mockResolvedValue(null),
      signOut: jest.fn(),
    });
    jest.spyOn(supabaseClientModule, 'checkTeamNameAvailability').mockResolvedValue({
      available: true,
      conflicting_competition_ids: [],
    });

    const capturedErrors = [];
    const origError = console.error;
    const errorSpy = jest.spyOn(console, 'error').mockImplementation((...args) => {
      capturedErrors.push(args.map((a) => String(a)).join(' '));
      return origError.apply(console, args);
    });

    try {
      const { container } = render(
        <MemoryRouter>
          <Register />
        </MemoryRouter>,
      );

      // Step 1 renders multiple visible QuestionnaireItem <fieldset> elements without inert/render attrs
      const step1Fieldsets = container.querySelectorAll('fieldset[data-slot="questionnaire-item"]');
      expect(step1Fieldsets.length).toBeGreaterThanOrEqual(5);
      step1Fieldsets.forEach((fs) => {
        expect(fs.hasAttribute('inert')).toBe(false);
        expect(fs.hasAttribute('render')).toBe(false);
      });

      // Navigate to Step 2 and fill required fields to reach Step 3 (Accommodation QuestionnaireItem)
      fireEvent.click(screen.getByRole('button', { name: /Next/i }));
      await screen.findByText(/02 \/\/ Arena Selection/i);
      fireEvent.change(screen.getByLabelText(/Primary Competition \*/i), { target: { value: 'hackathon' } });
      fireEvent.change(screen.getByLabelText(/^Team Name \*$/i), { target: { value: 'Clean Warners' } });
      await screen.findByText(/Available in The Limited-AI Hackathon/i);

      fireEvent.click(screen.getByRole('button', { name: /Next/i }));
      await screen.findByText(/03 \/\/ Campus Accommodation/i);

      const step3Fieldsets = container.querySelectorAll('fieldset[data-slot="questionnaire-item"]');
      expect(step3Fieldsets.length).toBeGreaterThanOrEqual(1);
      step3Fieldsets.forEach((fs) => {
        expect(fs.hasAttribute('inert')).toBe(false);
        expect(fs.hasAttribute('render')).toBe(false);
      });

      const inertOrRenderWarnings = capturedErrors.filter(
        (msg) =>
          /non-boolean attribute `inert`/i.test(msg) ||
          /Invalid value for prop `render`/i.test(msg),
      );
      expect(inertOrRenderWarnings).toEqual([]);
    } finally {
      errorSpy.mockRestore();
    }
  });

  test('detectGpuSupport detects SwiftShader/disabled WebGL acceleration and components render crisp static photo fallbacks', async () => {
    const { detectGpuSupport, probeHardwareWebGL } = require('./lib/gpuCapabilities');
    const { MotionProvider } = require('./context/MotionContext');
    const { ThemeProvider } = require('./context/ThemeContext');
    const { IntroOverlay } = require('./components/IntroOverlay');
    const GravityStars = require('./components/ui/gravity-stars').default;
    const CurvedLensCarousel = require('./components/CurvedLensCarousel').default;
    const { AuthUI } = require('./components/ui/auth-fuse');

    expect(fs.existsSync(path.join(process.cwd(), 'public', 'auth-planet-dark.webp'))).toBe(true);
    expect(fs.existsSync(path.join(process.cwd(), 'public', 'auth-planet-light.webp'))).toBe(true);

    // 1. Probe catches Chromium SwiftShader when failIfMajorPerformanceCaveat returns null
    const origGetContext = HTMLCanvasElement.prototype.getContext;
    const uaDesc = Object.getOwnPropertyDescriptor(window.navigator, 'userAgent');
    try {
      Object.defineProperty(window.navigator, 'userAgent', {
        configurable: true,
        value: 'Mozilla/5.0 Chrome/130.0.0.0 Safari/537.36',
      });
      HTMLCanvasElement.prototype.getContext = jest.fn((kind, attrs) => {
        if (attrs && attrs.failIfMajorPerformanceCaveat) return null;
        return {
          RENDERER: 7937,
          getExtension: () => ({ UNMASKED_RENDERER_WEBGL: 37446 }),
          getParameter: () => 'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)',
        };
      });
      const swProbe = probeHardwareWebGL();
      expect(swProbe.hardware).toBe(false);
      expect(swProbe.software).toBe(true);
      expect(detectGpuSupport().shouldUseStaticFallback).toBe(true);

      // Hardware GPU WebGL passes probe
      HTMLCanvasElement.prototype.getContext = jest.fn(() => ({
        RENDERER: 7937,
        getExtension: () => ({ UNMASKED_RENDERER_WEBGL: 37446 }),
        getParameter: () => 'ANGLE (NVIDIA, NVIDIA GeForce RTX 3060)',
      }));
      const hwProbe = probeHardwareWebGL();
      expect(hwProbe.hardware).toBe(true);
      expect(hwProbe.software).toBe(false);
    } finally {
      HTMLCanvasElement.prototype.getContext = origGetContext;
      if (uaDesc) {
        Object.defineProperty(window.navigator, 'userAgent', uaDesc);
      }
    }

    // 2. When forced static fallback is active, heavy WebGL / Video / Canvas components shift to static photos
    window.__TECHNORITI_FORCE_STATIC_FALLBACK__ = true;
    try {
      const { container: jumbotronWrap, unmount: uJumbo } = render(
        <ThemeProvider>
          <MotionProvider>
            <IntroOverlay />
            <TitleJumbotron bigHeader="TECHNORITI" bigHeaderCaps="'27" subtitle="Static fallback hero" />
            <GravityStars count={120}>
              <div>Content over stars</div>
            </GravityStars>
          </MotionProvider>
        </ThemeProvider>,
      );

      expect(document.documentElement).toHaveClass('site-low-gpu');
      expect(screen.queryByRole('button', { name: /Skip intro/i })).not.toBeInTheDocument();
      expect(document.body.style.overflow).toBe('');
      expect(jumbotronWrap.querySelectorAll('video').length).toBe(0);
      expect(jumbotronWrap.querySelector('img.hero-bg-static')?.getAttribute('src')).toBe('/hero-dark-poster.webp');
      expect(jumbotronWrap.querySelectorAll('canvas').length).toBe(0);
      expect(screen.getByText('Content over stars')).toBeInTheDocument();
      uJumbo();
      expect(document.documentElement).not.toHaveClass('site-low-gpu');

      // CurvedLensCarousel renders static slide image without canvas and arrow buttons navigate
      const slides = [
        { title: 'Arena One', kicker: 'Track A', caption: 'First arena', image: '/event1_poster.png' },
        { title: 'Arena Two', kicker: 'Track B', caption: 'Second arena', image: '/hero-light-poster.webp' },
      ];
      const { container: clcWrap, unmount: uClc } = render(
        <MotionProvider>
          <CurvedLensCarousel slides={slides} />
        </MotionProvider>,
      );
      expect(clcWrap.querySelectorAll('canvas').length).toBe(0);
      expect(clcWrap.querySelector('img.clc-fallback')?.getAttribute('src')).toBe('/event1_poster.png');
      fireEvent.click(screen.getByRole('button', { name: /Next slide/i }));
      expect(clcWrap.querySelector('img.clc-fallback')?.getAttribute('src')).toBe('/hero-light-poster.webp');
      uClc();

      // AuthUI renders static dark/light planet backdrop images without Three.js canvas
      const { container: authWrap, unmount: uAuth } = render(
        <ThemeProvider>
          <MotionProvider>
            <AuthUI />
          </MotionProvider>
        </ThemeProvider>,
      );
      expect(authWrap.querySelectorAll('canvas').length).toBe(0);
      expect(authWrap.querySelector('.auth-fuse-planet img')?.getAttribute('src')).toBe('/auth-planet-dark.webp');
      uAuth();

      // Desktop Home Featured Arenas switches from HaloReel to compact HeroCarousel desktop fallback
      const App = require('./App').default;
      const { unmount: uApp } = render(
        <MemoryRouter>
          <ThemeProvider>
            <MotionProvider>
              <App />
            </MotionProvider>
          </ThemeProvider>
        </MemoryRouter>,
      );
      await waitFor(() => {
        expect(document.querySelector('.hero-carousel-desktop-fallback')).not.toBeNull();
      });
      uApp();
    } finally {
      delete window.__TECHNORITI_FORCE_STATIC_FALLBACK__;
      document.documentElement.classList.remove('site-low-gpu', 'site-theme-light');
      document.body.style.overflow = '';
    }
  });

  test('Google OAuth button resets Redirecting to Google state on bfcache pageshow, popstate, tab return, and timeout', async () => {
    const { AuthUI } = require('./components/ui/auth-fuse');
    const authCtxMod = require('./context/AuthContext');
    const signInWithOAuth = jest.fn().mockResolvedValue({ data: {}, error: null });
    const useAuthSpy = jest.spyOn(authCtxMod, 'useAuth').mockReturnValue({
      configured: true,
      loading: false,
      session: null,
      profile: null,
      authError: null,
      clearAuthError: jest.fn(),
      pendingOtpPasswordSetup: false,
      completeOtpPasswordSetup: jest.fn(),
    });
    supabaseClientModule.__setMockSupabase({
      auth: {
        signInWithOAuth,
      },
    });

    try {
      const { unmount } = render(
        <MemoryRouter>
          <AuthUI initialIsSignIn />
        </MemoryRouter>,
      );

      const getGoogleBtn = () => screen.getByRole('button', { name: /Continue with Google|Redirecting to Google/i });
      fireEvent.click(getGoogleBtn());
      await waitFor(() => expect(signInWithOAuth).toHaveBeenCalledTimes(1));
      expect(screen.getByText(/Redirecting to Google\.\.\./i)).toBeInTheDocument();
      expect(getGoogleBtn()).toBeDisabled();

      // Browser Back / bfcache pageshow resets back to Continue with Google
      fireEvent(window, new Event('pageshow'));
      expect(screen.getByText(/Continue with Google/i)).toBeInTheDocument();
      expect(getGoogleBtn()).not.toBeDisabled();

      // Clicking again and returning via visibilitychange (hidden -> visible) also resets
      fireEvent.click(getGoogleBtn());
      await waitFor(() => expect(signInWithOAuth).toHaveBeenCalledTimes(2));
      expect(screen.getByText(/Redirecting to Google\.\.\./i)).toBeInTheDocument();

      const visDesc = Object.getOwnPropertyDescriptor(document, 'visibilityState');
      try {
        Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
        fireEvent(document, new Event('visibilitychange'));
        Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
        fireEvent(document, new Event('visibilitychange'));
      } finally {
        if (visDesc) Object.defineProperty(document, 'visibilityState', visDesc);
        else delete document.visibilityState;
      }

      expect(screen.getByText(/Continue with Google/i)).toBeInTheDocument();
      expect(getGoogleBtn()).not.toBeDisabled();
      unmount();
    } finally {
      supabaseClientModule.__resetMockSupabase();
      useAuthSpy.mockRestore();
      sessionStorage.removeItem(authCtxMod.POST_AUTH_REDIRECT_KEY);
      sessionStorage.removeItem(authCtxMod.POST_AUTH_ORIGIN_KEY);
    }
  });

  test('normalizeStaffIdentifier expands valid short IDs only and AdminLogin expands short ID while preserving full emails and ?redirect=/staff', async () => {
    expect(normalizeStaffIdentifier('gate1')).toBe('gate1@technoritibce.in');
    expect(normalizeStaffIdentifier(' Gate1 ')).toBe('gate1@technoritibce.in');
    expect(normalizeStaffIdentifier('staff@bcebhagalpur.ac.in')).toBe('staff@bcebhagalpur.ac.in');
    expect(normalizeStaffIdentifier('  STAFF@BCE.EDU ')).toBe('staff@bce.edu');
    expect(normalizeStaffIdentifier('a b')).toBe('a b');
    expect(normalizeStaffIdentifier('x')).toBe('x');
    const tooLong = 'a'.repeat(41);
    expect(normalizeStaffIdentifier(tooLong)).toBe(tooLong);
    expect(normalizeStaffIdentifier('')).toBe('');

    const signInWithPassword = jest
      .fn()
      .mockResolvedValueOnce({ data: { user: { id: 'staff-1' } }, error: null })
      .mockResolvedValueOnce({ data: { user: { id: 'staff-2' } }, error: null })
      .mockResolvedValueOnce({ data: { user: null }, error: { message: 'Invalid login credentials' } });

    supabaseClientModule.__setMockSupabase({
      auth: { signInWithPassword },
    });

    const baseAuth = {
      configured: true,
      loading: false,
      session: null,
      user: null,
      profile: null,
      profileLoadError: false,
      authError: null,
      isPasswordRecovery: false,
      needsMfaChallenge: false,
      aal: { currentLevel: null, nextLevel: null },
      mfaFactors: [],
      clearAuthError: jest.fn(),
      clearPasswordRecovery: jest.fn(),
      refreshProfile: jest.fn(),
      refreshMfaStatus: jest.fn(),
      signOut: jest.fn(),
    };
    const useAuthSpy = jest.spyOn(AuthContext, 'useAuth').mockReturnValue(baseAuth);

    try {
      const { rerender, unmount } = render(
        <MemoryRouter initialEntries={['/admin-login?redirect=%2Fstaff']}>
          <Routes>
            <Route path="/admin-login" element={<AdminLogin />} />
            <Route path="/admin" element={<div>ADMIN PORTAL TARGET</div>} />
            <Route path="/staff" element={<div>STAFF SCANNER TARGET</div>} />
          </Routes>
        </MemoryRouter>
      );

      const idInput = screen.getByPlaceholderText('Staff ID or email');
      expect(idInput).toHaveAttribute('type', 'text');
      expect(idInput).toHaveAttribute('autocomplete', 'username');
      const passwordInput = screen.getByLabelText(/Sequence Key/i);

      // 1) Short ID expands to @technoritibce.in
      fireEvent.change(idInput, { target: { value: ' Gate1 ' } });
      fireEvent.change(passwordInput, { target: { value: 'StaffSecret123!' } });
      fireEvent.click(screen.getByRole('button', { name: /Initialize Stream/i }));
      await waitFor(() => {
        expect(signInWithPassword).toHaveBeenNthCalledWith(1, {
          email: 'gate1@technoritibce.in',
          password: 'StaffSecret123!',
        });
      });
      await waitFor(() => {
        expect(screen.getByRole('button', { name: /Initialize Stream/i })).toBeEnabled();
      });

      // 2) Full email passes through unchanged (lowercased/trimmed)
      fireEvent.change(idInput, { target: { value: 'admin@bcebhagalpur.ac.in' } });
      fireEvent.change(passwordInput, { target: { value: 'StaffSecret123!' } });
      fireEvent.click(screen.getByRole('button', { name: /Initialize Stream/i }));
      await waitFor(() => {
        expect(signInWithPassword).toHaveBeenNthCalledWith(2, {
          email: 'admin@bcebhagalpur.ac.in',
          password: 'StaffSecret123!',
        });
      });
      await waitFor(() => {
        expect(screen.getByRole('button', { name: /Initialize Stream/i })).toBeEnabled();
      });

      // 3) Invalid credentials error stays generic
      fireEvent.change(idInput, { target: { value: 'unknownstaff' } });
      fireEvent.change(passwordInput, { target: { value: 'WrongPass123!' } });
      fireEvent.click(screen.getByRole('button', { name: /Initialize Stream/i }));
      expect(await screen.findByRole('alert')).toHaveTextContent(/Invalid email or password/i);

      // 4) After auth completes, ?redirect=%2Fstaff lands on /staff
      useAuthSpy.mockReturnValue({
        ...baseAuth,
        session: { access_token: 'jwt', user: { id: 'staff-1', email: 'gate1@technoritibce.in' } },
        user: { id: 'staff-1', email: 'gate1@technoritibce.in' },
        profile: { id: 'staff-1', role: 'coordinator', is_active: true },
        needsMfaChallenge: false,
      });
      rerender(
        <MemoryRouter initialEntries={['/admin-login?redirect=%2Fstaff']}>
          <Routes>
            <Route path="/admin-login" element={<AdminLogin />} />
            <Route path="/admin" element={<div>ADMIN PORTAL TARGET</div>} />
            <Route path="/staff" element={<div>STAFF SCANNER TARGET</div>} />
          </Routes>
        </MemoryRouter>
      );
      await waitFor(() => {
        expect(screen.getByText('STAFF SCANNER TARGET')).toBeInTheDocument();
      });
      unmount();
    } finally {
      supabaseClientModule.__resetMockSupabase();
      useAuthSpy.mockRestore();
    }
  });

  test('StaffAttendance tolerates empty-frame BarcodeDetector messages, flags bad QR & CSP/worker errors, and looks up valid pass URLs', async () => {
    const StaffAttendance = require('./screens/StaffAttendance').default;
    const QrScannerMock = require('qr-scanner').default;
    let capturedOnDecode = null;
    let capturedOptions = null;
    const startMock = jest.fn().mockResolvedValue(undefined);
    const pauseMock = jest.fn();
    const destroyMock = jest.fn();

    QrScannerMock.__setMockFactory((videoEl, onDecode, options) => {
      capturedOnDecode = onDecode;
      capturedOptions = options;
      return {
        start: startMock,
        pause: pauseMock,
        destroy: destroyMock,
      };
    });

    const callEdgeSpy = jest.spyOn(supabaseClientModule, 'callEdgeFunction').mockResolvedValue({
      pass_code: 'TR27-AABBCCDDEE',
      verified: true,
      people: [],
    });
    const useAuthSpy = jest.spyOn(AuthContext, 'useAuth').mockReturnValue({
      loading: false,
      session: { access_token: 'staff-jwt', user: { id: 's-1' } },
      profile: { id: 's-1', role: 'admin', is_active: true },
    });

    try {
      const { unmount } = render(
        <MemoryRouter initialEntries={['/staff']}>
          <StaffAttendance />
        </MemoryRouter>
      );

      fireEvent.click(screen.getByRole('button', { name: /Scan QR/i }));
      await waitFor(() => expect(startMock).toHaveBeenCalledTimes(1));

      // Empty frames (both worker and Android BarcodeDetector wrapped variants) keep scanner open
      act(() => {
        capturedOptions.onDecodeError('No QR code found');
        capturedOptions.onDecodeError('Scanner error: No QR code found');
      });
      expect(screen.getByRole('button', { name: /Close Scanner/i })).toBeInTheDocument();

      // Non-pass QR displays warning while keeping scanner open
      act(() => {
        capturedOnDecode({ data: 'https://example.com/not-a-pass' });
      });
      expect(screen.getByRole('status')).toHaveTextContent(/no valid TR27 Pass ID was found/i);
      expect(screen.getByRole('button', { name: /Close Scanner/i })).toBeInTheDocument();

      // Valid pass URL extracts pass code, closes scanner, and looks up pass
      act(() => {
        capturedOnDecode({ data: 'https://technoritibce.in/verify/TR27-AABBCCDDEE' });
      });
      await waitFor(() => {
        expect(callEdgeSpy).toHaveBeenCalledWith('verify-pass', {
          method: 'POST',
          body: { pass_code: 'TR27-AABBCCDDEE', action: 'lookup' },
        });
      });
      expect(pauseMock).toHaveBeenCalledWith(true);
      expect(destroyMock).toHaveBeenCalled();

      // Re-open scanner and simulate CSP / worker initialization error -> stops cleanly with message
      fireEvent.click(screen.getByRole('button', { name: /Scan QR/i }));
      await waitFor(() => expect(startMock).toHaveBeenCalledTimes(2));
      act(() => {
        capturedOptions.onDecodeError(new Error("Failed to construct 'Worker': CSP blocked blob:"));
      });
      expect(screen.getByRole('status')).toHaveTextContent(/QR scanner engine unavailable/i);
      expect(screen.getByRole('button', { name: /Scan QR/i })).toBeInTheDocument();
      unmount();
    } finally {
      QrScannerMock.__setMockFactory(null);
      callEdgeSpy.mockRestore();
      useAuthSpy.mockRestore();
    }
  });

  test('gate_staff is locked to /staff (lookup & checkin only, no Attendance List) and redirected away from /admin, /staff/list, and /verify', async () => {
    const StaffAttendance = require('./screens/StaffAttendance').default;
    const StaffList = require('./screens/StaffList').default;
    const VerifyPass = require('./screens/VerifyPass').default;

    const gateAuth = {
      configured: true,
      loading: false,
      session: { access_token: 'gate-jwt', user: { id: 'gate-1', email: 'gate1@technoritibce.in' } },
      user: { id: 'gate-1', email: 'gate1@technoritibce.in' },
      profile: { id: 'gate-1', role: 'gate_staff', is_active: true, full_name: 'Gate One' },
      profileLoadError: false,
      authError: null,
      isPasswordRecovery: false,
      needsMfaChallenge: false,
      aal: { currentLevel: 'aal1', nextLevel: 'aal1' },
      mfaFactors: [],
      clearAuthError: jest.fn(),
      clearPasswordRecovery: jest.fn(),
      refreshProfile: jest.fn(),
      refreshMfaStatus: jest.fn(),
      signOut: jest.fn(),
    };

    const callEdgeSpy = jest.spyOn(supabaseClientModule, 'callEdgeFunction').mockImplementation(async (fnName, opts) => {
      if (fnName === 'verify-pass' && opts?.body?.action === 'lookup') {
        return {
          ok: true,
          pass_code: 'TR27-AABBCC0001',
          verified: true,
          holder_name: 'Rohan Das',
          college: 'BCE Bhagalpur',
          team_size: 1,
          arenas: [{ id: 'hackathon', title: 'The Limited-AI Hackathon' }],
          stay_summary: 'No Stay',
          people: [
            {
              member_id: null,
              full_name: 'Rohan Das',
              roll_number: '24CSE10',
              role: 'Solo Entry',
              verified: true,
              checkpoints: [
                {
                  key: 'gate',
                  checkpoint: 'gate',
                  day_label: null,
                  competition_id: null,
                  label: 'Gate Entry',
                  status: 'valid',
                },
              ],
            },
          ],
        };
      }
      if (fnName === 'verify-pass' && opts?.body?.action === 'checkin') {
        return {
          ok: true,
          checked_in: true,
          pass_code: 'TR27-AABBCC0001',
          verified: true,
          holder_name: 'Rohan Das',
          college: 'BCE Bhagalpur',
          team_size: 1,
          arenas: [{ id: 'hackathon', title: 'The Limited-AI Hackathon' }],
          stay_summary: 'No Stay',
          people: [
            {
              member_id: null,
              full_name: 'Rohan Das',
              roll_number: '24CSE10',
              role: 'Solo Entry',
              verified: true,
              checkpoints: [
                {
                  key: 'gate',
                  checkpoint: 'gate',
                  day_label: null,
                  competition_id: null,
                  label: 'Gate Entry',
                  status: 'already_checked_in',
                  checked_in_at: '2026-12-10T01:05:00Z',
                  staff_name: 'Gate One',
                },
              ],
            },
          ],
        };
      }
      throw new Error(`Unexpected edge call: ${fnName}`);
    });
    const useAuthSpy = jest.spyOn(AuthContext, 'useAuth').mockReturnValue(gateAuth);

    try {
      // 1) /admin-login?redirect=%2Fadmin forces gate_staff to /staff
      const r1 = render(
        <MemoryRouter initialEntries={['/admin-login?redirect=%2Fadmin']}>
          <Routes>
            <Route path="/admin-login" element={<AdminLogin />} />
            <Route path="/admin" element={<div>ADMIN TARGET</div>} />
            <Route path="/staff" element={<div>STAFF SCANNER LANDING</div>} />
          </Routes>
        </MemoryRouter>
      );
      await waitFor(() => expect(screen.getByText('STAFF SCANNER LANDING')).toBeInTheDocument());
      r1.unmount();

      // 2) /admin redirects gate_staff to /staff without fetching admin/coordinator data
      const r2 = render(
        <MemoryRouter initialEntries={['/admin']}>
          <Routes>
            <Route path="/admin" element={<Admin />} />
            <Route path="/staff" element={<div>STAFF SCANNER FROM ADMIN</div>} />
          </Routes>
        </MemoryRouter>
      );
      await waitFor(() => expect(screen.getByText('STAFF SCANNER FROM ADMIN')).toBeInTheDocument());
      expect(callEdgeSpy).not.toHaveBeenCalled();
      r2.unmount();

      // 3) /staff/list redirects gate_staff to /staff without calling verify-pass list
      const r3 = render(
        <MemoryRouter initialEntries={['/staff/list']}>
          <Routes>
            <Route path="/staff/list" element={<StaffList />} />
            <Route path="/staff" element={<div>STAFF SCANNER FROM LIST</div>} />
          </Routes>
        </MemoryRouter>
      );
      await waitFor(() => expect(screen.getByText('STAFF SCANNER FROM LIST')).toBeInTheDocument());
      expect(callEdgeSpy).not.toHaveBeenCalled();
      r3.unmount();

      // 4) /verify/:code redirects gate_staff to /staff
      const r4 = render(
        <MemoryRouter initialEntries={['/verify/TR27-AABBCC0001']}>
          <Routes>
            <Route path="/verify/:code" element={<VerifyPass />} />
            <Route path="/staff" element={<div>STAFF SCANNER FROM VERIFY</div>} />
          </Routes>
        </MemoryRouter>
      );
      await waitFor(() => expect(screen.getByText('STAFF SCANNER FROM VERIFY')).toBeInTheDocument());
      expect(callEdgeSpy).not.toHaveBeenCalled();
      r4.unmount();

      // 5) Navbar shows Staff (/staff) and hides Admin (/admin) for gate_staff; /staff hides Attendance List and supports lookup & checkin
      const r5 = render(
        <MemoryRouter initialEntries={['/staff']}>
          <NavigationBar />
          <Routes>
            <Route path="/staff" element={<StaffAttendance />} />
          </Routes>
        </MemoryRouter>
      );
      expect(screen.getByRole('link', { name: /^Staff$/i })).toHaveAttribute('href', '/staff');
      expect(screen.queryByRole('link', { name: /^Admin$/i })).not.toBeInTheDocument();
      expect(screen.queryByRole('link', { name: /Attendance List/i })).not.toBeInTheDocument();
      expect(screen.getByText(/Gate Staff · Pass Check-in/i)).toBeInTheDocument();

      fireEvent.change(screen.getByLabelText(/Manual Pass ID/i), { target: { value: 'TR27-AABBCC0001' } });
      fireEvent.click(screen.getByRole('button', { name: /Lookup/i }));
      await screen.findAllByText('Rohan Das');

      fireEvent.click(screen.getByRole('button', { name: /Check in · Gate Entry/i }));
      await waitFor(() => {
        expect(callEdgeSpy).toHaveBeenCalledWith('verify-pass', {
          method: 'POST',
          body: {
            pass_code: 'TR27-AABBCC0001',
            action: 'checkin',
            member_id: null,
            checkpoint: 'gate',
            day_label: null,
            competition_id: null,
          },
        });
      });
      expect(await screen.findByText(/ALREADY CHECKED IN/i)).toBeInTheDocument();
      r5.unmount();

      // 6) Coordinator still sees Attendance List on /staff and lands on /admin from /admin-login
      useAuthSpy.mockReturnValue({
        ...gateAuth,
        profile: { id: 'coord-1', role: 'coordinator', is_active: true, full_name: 'Coord One' },
      });
      const r6 = render(
        <MemoryRouter initialEntries={['/admin-login']}>
          <Routes>
            <Route path="/admin-login" element={<AdminLogin />} />
            <Route path="/admin" element={<div>COORD ADMIN TARGET</div>} />
            <Route path="/staff" element={<div>STAFF TARGET</div>} />
          </Routes>
        </MemoryRouter>
      );
      await waitFor(() => expect(screen.getByText('COORD ADMIN TARGET')).toBeInTheDocument());
      r6.unmount();

      const r7 = render(
        <MemoryRouter initialEntries={['/staff']}>
          <NavigationBar />
          <Routes>
            <Route path="/staff" element={<StaffAttendance />} />
          </Routes>
        </MemoryRouter>
      );
      expect(screen.getByRole('link', { name: /Attendance List/i })).toHaveAttribute('href', '/staff/list');
      expect(screen.getByRole('link', { name: /^Admin$/i })).toHaveAttribute('href', '/admin');
      r7.unmount();
    } finally {
      callEdgeSpy.mockRestore();
      useAuthSpy.mockRestore();
    }
  });

  test('Every competition maps to an existing rulebook PDF, section page anchor, highlights, and renders Event Rulebook CTA beside Register', () => {
    const fs = require('fs');
    const path = require('path');
    const EventCard = require('./components/event_card').default;
    const {
      competitionsList,
      getEventRulebookUrl,
      mergeCompetitionsWithDb,
    } = require('./content/events');
    const { hasRulebookChunk } = require('./lib/rulebookLoaders');
    const { DOWNLOAD_ITEMS } = require('./screens/Downloads');

    expect(DOWNLOAD_ITEMS).toHaveLength(24);
    for (const item of DOWNLOAD_ITEMS) {
      expect(hasRulebookChunk(item.href)).toBe(true);
      const absDlPath = path.join(process.cwd(), 'public', item.href.replace(/^\//, ''));
      expect(fs.existsSync(absDlPath)).toBe(true);
    }

    expect(competitionsList).toHaveLength(26);
    for (const comp of competitionsList) {
      expect(comp.rulebook_pdf).toMatch(/^\/rulebooks\/events\/[A-Za-z0-9_]+\.pdf$/);
      expect(hasRulebookChunk(comp.rulebook_pdf)).toBe(true);
      const absPdfPath = path.join(process.cwd(), 'public', comp.rulebook_pdf.replace(/^\//, ''));
      expect(fs.existsSync(absPdfPath)).toBe(true);
      expect(Number.isInteger(comp.rulebook_page)).toBe(true);
      expect(comp.rulebook_page).toBeGreaterThanOrEqual(1);
      expect(comp.rulebook_section).toBeTruthy();
      expect(comp.faculty_coordinator).toBeTruthy();
      expect(Array.isArray(comp.rulebook_highlights)).toBe(true);
      expect(comp.rulebook_highlights.length).toBeGreaterThanOrEqual(2);
      for (const h of comp.rulebook_highlights) {
        expect(h.label).toBeTruthy();
        expect(h.value).toBeTruthy();
      }
      expect(getEventRulebookUrl(comp)).toBe(`${comp.rulebook_pdf}#page=${comp.rulebook_page}&view=FitH`);
    }

    expect(getEventRulebookUrl(null)).toBe('');

    // DB merge keeps rulebook metadata & highlights intact and falls back on blank coordinator
    const merged = mergeCompetitionsWithDb([
      { id: 'robosumo', num_id: 12, coordinator: '', coordinator_phone: '', is_active: true, is_visible: true },
    ]);
    expect(merged[0].rulebook_pdf).toBe('/rulebooks/events/Mechanical_Robo_Sumo.pdf');
    expect(merged[0].rulebook_page).toBe(1);
    expect(merged[0].rulebook_url).toBe('/rulebooks/events/Mechanical_Robo_Sumo.pdf#page=1&view=FitH');
    expect(merged[0].coordinator).toMatch(/Umang Kumar/i);
    expect(merged[0].rulebook_highlights.length).toBeGreaterThanOrEqual(2);

    const { unmount } = render(
      <MemoryRouter>
        <EventCard eventid="1" competition={competitionsList[0]} />
      </MemoryRouter>
    );
    const rulebookLink = screen.getByRole('link', { name: /Open Event Rulebook for The Limited-AI Hackathon/i });
    expect(rulebookLink).toHaveAttribute('href', '/rulebooks/events/CSE_Limited_AI_Hackathon.pdf#page=1&view=FitH');
    expect(rulebookLink).toHaveAttribute('target', '_blank');
    expect(rulebookLink).toHaveAttribute('rel', expect.stringContaining('noopener'));
    expect(screen.getByText(/Official Rulebook Highlights/i)).toBeInTheDocument();
    expect(screen.getByText(/Mrs\. Anubhooti Purbey & Dr\. Abha Kumari/i)).toBeInTheDocument();
    unmount();
  });

  test('Adaptive showcase videos exist in both HQ and Lite tiers and switch cleanly by network speed', () => {
    const fs = require('fs');
    const path = require('path');
    const AdaptiveVideo = require('./components/ui/AdaptiveVideo').default;
    const {
      competitionVideos,
    } = require('./content/events');
    const {
      deriveLiteVideoSrc,
      getNetworkVideoTier,
    } = require('./lib/videoPlayback');

    for (const hqUrl of Object.values(competitionVideos)) {
      const liteUrl = deriveLiteVideoSrc(hqUrl);
      expect(liteUrl).toMatch(/-lite\.mp4$/);
      expect(fs.existsSync(path.join(process.cwd(), 'public', hqUrl.replace(/^\//, '')))).toBe(true);
      expect(fs.existsSync(path.join(process.cwd(), 'public', liteUrl.replace(/^\//, '')))).toBe(true);
    }

    const origConn = navigator.connection;
    try {
      Object.defineProperty(navigator, 'connection', {
        configurable: true,
        value: { effectiveType: '4g', downlink: 12, rtt: 40, saveData: false },
      });
      expect(getNetworkVideoTier()).toBe('hq');
      const rHq = render(
        <AdaptiveVideo videoSrc="/videos/freefire-showcase.mp4" poster="/videos/freefire-poster.webp" />
      );
      expect(document.querySelector('video')?.getAttribute('src')).toBe('/videos/freefire-showcase.mp4');
      rHq.unmount();

      Object.defineProperty(navigator, 'connection', {
        configurable: true,
        value: { effectiveType: '3g', downlink: 1.4, rtt: 220, saveData: false },
      });
      expect(getNetworkVideoTier()).toBe('lite');
      const rLite = render(
        <AdaptiveVideo videoSrc="/videos/freefire-showcase.mp4" poster="/videos/freefire-poster.webp" />
      );
      expect(document.querySelector('video')?.getAttribute('src')).toBe('/videos/freefire-lite.mp4');
      rLite.unmount();

      Object.defineProperty(navigator, 'connection', {
        configurable: true,
        value: { effectiveType: '2g', downlink: 0.3, rtt: 800, saveData: true },
      });
      expect(getNetworkVideoTier()).toBe('poster');
      const rPoster = render(
        <AdaptiveVideo videoSrc="/videos/freefire-showcase.mp4" poster="/videos/freefire-poster.webp" />
      );
      expect(document.querySelector('video')).toBeNull();
      expect(document.querySelector('img')?.getAttribute('src')).toBe('/videos/freefire-poster.webp');
      rPoster.unmount();
    } finally {
      Object.defineProperty(navigator, 'connection', {
        configurable: true,
        value: origConn,
      });
    }
  });

  test('Interactive Space 404 page renders DRIFT zero-g HUD, graceful WebGL fallback, CSP img-src, and route wiring', () => {
    const fs = require('fs');
    const path = require('path');
    const NotFound = require('./screens/NotFound').default;

    const indexSrc = fs.readFileSync(path.join(process.cwd(), 'src', 'index.js'), 'utf8');
    expect(indexSrc).toContain('path="/404" element={<NotFound />}');
    expect(indexSrc).toContain('path="*" element={<NotFound />}');

    const vercelCfg = fs.readFileSync(path.join(process.cwd(), 'vercel.json'), 'utf8');
    expect(vercelCfg).toContain('https://smartduke.studio');
    const htaccess = fs.readFileSync(path.join(process.cwd(), 'public', '.htaccess'), 'utf8');
    expect(htaccess).toContain('https://smartduke.studio');

    const { unmount } = render(
      <MemoryRouter initialEntries={['/unknown-route-404']}>
        <NotFound />
      </MemoryRouter>,
    );

    expect(screen.getByTestId('not-found-page')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /404 — Lost in Space/i })).toBeInTheDocument();
    expect(screen.getByTestId('space-tether-hud')).toHaveTextContent(/Tether/i);
    expect(screen.getByTestId('space-tether-hud')).toHaveTextContent(/Drift/i);
    expect(screen.getByText(/Grab him\. Let go\./i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Back to Home/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Go Back/i })).toBeInTheDocument();

    unmount();
  });

  test('fetchAuthSignInMode forwards captcha token to provider-check and propagates captchaError on 403/503', async () => {
    const origUrl = process.env.REACT_APP_SUPABASE_URL;
    const origKey = process.env.REACT_APP_SUPABASE_ANON_KEY;
    const origFetch = window.fetch;
    process.env.REACT_APP_SUPABASE_URL = 'https://example.supabase.co';
    process.env.REACT_APP_SUPABASE_ANON_KEY = 'anon-key';
    const capturedBodies = [];
    window.fetch = jest.fn(async (url, init) => {
      if (String(url).includes('/functions/v1/device-init')) {
        return new Response(JSON.stringify({ device_id: 'dev-1', device_token: 'tok-1', expires_at: Math.floor(Date.now() / 1000) + 3600 }), { status: 200 });
      }
      capturedBodies.push(JSON.parse(String(init?.body || '{}')));
      return new Response(JSON.stringify({ error_code: 'captcha_failed', msg: 'Security check failed.' }), { status: 403 });
    });

    try {
      const { fetchAuthSignInMode } = require('./lib/supabaseClient');
      const result = await fetchAuthSignInMode('User@BCE.AC.IN', 'fresh-token-123');
      expect(capturedBodies[0]).toEqual({
        email: 'user@bce.ac.in',
        gotrue_meta_security: { captcha_token: 'fresh-token-123' },
      });
      expect(result.checked).toBe(false);
      expect(result.captchaError).toBe('Security check failed.');
    } finally {
      window.fetch = origFetch;
      if (origUrl === undefined) delete process.env.REACT_APP_SUPABASE_URL;
      else process.env.REACT_APP_SUPABASE_URL = origUrl;
      if (origKey === undefined) delete process.env.REACT_APP_SUPABASE_ANON_KEY;
      else process.env.REACT_APP_SUPABASE_ANON_KEY = origKey;
    }
  });

  test('app-1 sidebar exposes Security & MFA to coordinators and Admin.jsx allows coordinator MFA navigation', () => {
    const fs = require('fs');
    const path = require('path');
    const sidebarSrc = fs.readFileSync(
      path.join(process.cwd(), 'src', 'components', 'ui', 'app-1-utils', 'app-1-sidebar.tsx'),
      'utf8',
    );
    const adminSrc = fs.readFileSync(path.join(process.cwd(), 'src', 'screens', 'Admin.jsx'), 'utf8');
    const staffSrc = fs.readFileSync(path.join(process.cwd(), 'src', 'screens', 'StaffAttendance.jsx'), 'utf8');

    expect(sidebarSrc).toMatch(/key:\s*"security"[\s\S]*?roles:\s*\["super_admin",\s*"admin",\s*"coordinator"\]/);
    expect(adminSrc).toContain("['overview', 'registrations', 'security'].includes(nextSection)");
    expect(adminSrc).toContain("role === 'coordinator' && activeSection !== 'security'");
    expect(staffSrc).toContain("!isCoordinator && !isGateStaff && focusCheckpoint !== 'all'");
  });

  test('Dashboard, RegistrationDetailsPanel, and Admin handle REFUND_REVIEW / REFUNDED and lock unremovable members', () => {
    const fs = require('fs');
    const path = require('path');
    const dashboardSrc = fs.readFileSync(path.join(process.cwd(), 'src', 'screens', 'Dashboard.jsx'), 'utf8');
    const detailsSrc = fs.readFileSync(path.join(process.cwd(), 'src', 'components', 'RegistrationDetailsPanel.jsx'), 'utf8');
    const adminSrc = fs.readFileSync(path.join(process.cwd(), 'src', 'screens', 'Admin.jsx'), 'utf8');

    expect(dashboardSrc).toContain("REFUND_REVIEW: 'danger'");
    expect(dashboardSrc).toContain("REFUNDED: 'secondary'");
    expect(dashboardSrc).toContain("joinPayStatus === 'REFUNDED'");
    expect(dashboardSrc).toContain('This team filled before your retry was verified');
    expect(dashboardSrc).toContain('no team seat was assigned');
    expect(detailsSrc).toContain("['VERIFIED', 'PENDING_VERIFICATION', 'REFUND_REVIEW', 'REFUNDED']");
    expect(adminSrc).toContain("case 'REFUND_REVIEW':");
    expect(adminSrc).toContain("case 'REFUNDED':");
    expect(adminSrc).toContain("selectedMemberPay.payment_status === 'REFUND_REVIEW'");
    expect(adminSrc).toContain('Mark Refund Review Closed');
    expect(adminSrc).toContain('setting-registration-closes-at');
  });

  test('fetchPublicRegistrationStatus and _shared/edge.ts auto-close at registration_closes_at', () => {
    const fs = require('fs');
    const path = require('path');
    const clientSrc = fs.readFileSync(path.join(process.cwd(), 'src', 'lib', 'supabaseClient.js'), 'utf8');
    const edgeSrc = fs.readFileSync(path.join(process.cwd(), 'supabase', 'functions', '_shared', 'edge.ts'), 'utf8');
    expect(clientSrc).toContain('registration_closes_at');
    expect(clientSrc).toContain('rawOpen && !isPastClose');
    expect(edgeSrc).toContain('isPricingRowRegistrationOpen');
    expect(edgeSrc).toContain('closesMs <= nowMs');
  });
});
