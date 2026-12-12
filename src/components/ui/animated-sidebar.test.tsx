import React from 'react';
import '@testing-library/jest-dom';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Dashboard from '../../screens/Dashboard';
import * as AuthContext from '../../context/AuthContext';
import * as supabaseClientModule from '../../lib/supabaseClient';
import {
  AnimatedSidebar,
  AnimatedSidebarClose,
  AnimatedSidebarContent,
  AnimatedSidebarHeader,
  AnimatedSidebarInset,
  AnimatedSidebarMenu,
  AnimatedSidebarMenuButton,
  AnimatedSidebarMenuItem,
  AnimatedSidebarProvider,
  AnimatedSidebarTrigger,
} from './animated-sidebar';

jest.mock('../../lib/supabaseClient', () => {
  const actual = jest.requireActual('../../lib/supabaseClient');
  let mockSupabase = actual.supabase;
  return {
    __esModule: true,
    ...actual,
    get supabase() {
      return mockSupabase;
    },
    __setMockSupabase: (val: unknown) => {
      mockSupabase = val;
    },
  };
});

function mockViewport(isMobile: boolean, reducedMotion = false) {
  const listeners = new Set<(e: MediaQueryListEvent) => void>();
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    configurable: true,
    value: jest.fn().mockImplementation((query: string) => {
      if (query === '(max-width: 767px)') {
        return {
          media: query,
          matches: isMobile,
          onchange: null,
          addEventListener: jest.fn((_ev: string, cb: (e: MediaQueryListEvent) => void) => listeners.add(cb)),
          removeEventListener: jest.fn((_ev: string, cb: (e: MediaQueryListEvent) => void) => listeners.delete(cb)),
          addListener: jest.fn((cb: (e: MediaQueryListEvent) => void) => listeners.add(cb)),
          removeListener: jest.fn((cb: (e: MediaQueryListEvent) => void) => listeners.delete(cb)),
          dispatchEvent: jest.fn(),
        };
      }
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
}

describe('AnimatedSidebar & Dashboard integration', () => {
  const origMatchMedia = window.matchMedia;
  const origRegEnv = process.env.REACT_APP_REGISTRATION_OPEN;
  const origIO = window.IntersectionObserver;
  const origRO = window.ResizeObserver;
  const origGetContext = HTMLCanvasElement.prototype.getContext;
  let errorSpy: jest.SpyInstance;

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

  afterAll(() => {
    window.IntersectionObserver = origIO;
    window.ResizeObserver = origRO;
    HTMLCanvasElement.prototype.getContext = origGetContext;
  });

  beforeEach(() => {
    process.env.REACT_APP_REGISTRATION_OPEN = 'false';
    errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    errorSpy.mockRestore();
    jest.restoreAllMocks();
    process.env.REACT_APP_REGISTRATION_OPEN = origRegEnv;
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      configurable: true,
      value: origMatchMedia,
    });
    document.body.style.overflow = '';
    document.body.style.position = '';
    document.body.style.top = '';
    document.body.style.left = '';
    document.body.style.right = '';
    (supabaseClientModule as unknown as { __setMockSupabase: (v: unknown) => void }).__setMockSupabase(null);
  });

  test('Mobile drawer opens, traps Tab/Shift+Tab, closes on Escape and selection, toggles via Ctrl+B outside inputs, and restores focus & body overflow without inert warnings', async () => {
    mockViewport(true, true);

    render(
      <div id="root" data-testid="app-root">
        <AnimatedSidebarProvider>
          <AnimatedSidebar ariaLabel="Mobile nav">
            <AnimatedSidebarHeader>
              <AnimatedSidebarClose />
            </AnimatedSidebarHeader>
            <AnimatedSidebarContent>
              <AnimatedSidebarMenu>
                <AnimatedSidebarMenuItem>
                  <AnimatedSidebarMenuButton onSelect={() => {}}>Overview</AnimatedSidebarMenuButton>
                </AnimatedSidebarMenuItem>
              </AnimatedSidebarMenu>
            </AnimatedSidebarContent>
          </AnimatedSidebar>
          <AnimatedSidebarInset>
            <AnimatedSidebarTrigger aria-label="Menu" />
            <input aria-label="Test input" />
          </AnimatedSidebarInset>
        </AnimatedSidebarProvider>
      </div>,
    );

    const rootEl = screen.getByTestId('app-root') as HTMLElement & { inert: boolean };
    const trigger = screen.getByRole('button', { name: 'Menu' });
    const input = screen.getByLabelText('Test input');
    expect(trigger).not.toBeEmptyDOMElement();

    // Ctrl+B inside input must NOT open sidebar
    input.focus();
    fireEvent.keyDown(input, { key: 'b', ctrlKey: true });
    expect(trigger).toHaveAttribute('aria-expanded', 'false');

    // Ctrl+B outside input opens mobile drawer & sets #root inert
    trigger.focus();
    fireEvent.keyDown(trigger, { key: 'b', ctrlKey: true });
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    expect(document.body.style.overflow).toBe('hidden');
    expect(rootEl.inert).toBe(true);

    const dialog = screen.getByRole('dialog', { name: 'Mobile nav' }) as HTMLElement & { inert: boolean };
    const closeBtn = screen.getByRole('button', { name: 'Close sidebar' });
    const overviewBtn = screen.getByRole('button', { name: 'Overview' });
    expect(closeBtn).not.toBeEmptyDOMElement();

    // Wait for rAF initial focus on first focusable inside drawer
    await waitFor(() => expect(closeBtn).toHaveFocus());

    // Shift+Tab on first focusable wraps to last focusable (Overview); Tab wraps back
    fireEvent.keyDown(dialog, { key: 'Tab', shiftKey: true });
    expect(overviewBtn).toHaveFocus();
    fireEvent.keyDown(dialog, { key: 'Tab' });
    expect(closeBtn).toHaveFocus();

    // Escape closes drawer, restores #root.inert, body overflow & returns focus to trigger
    fireEvent.keyDown(dialog, { key: 'Escape' });
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(document.body.style.overflow).toBe('');
    expect(rootEl.inert).toBe(false);
    expect(dialog.inert).toBe(true);
    expect(trigger).toHaveFocus();

    // Re-open and click Overview -> closeOnSelect closes mobile drawer
    fireEvent.click(trigger);
    await waitFor(() => expect(closeBtn).toHaveFocus());
    fireEvent.click(screen.getByRole('button', { name: 'Overview' }));
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(trigger).toHaveFocus();

    // Zero React 18 non-boolean inert warnings
    const inertWarnings = errorSpy.mock.calls.filter((args) =>
      args.some((a) => typeof a === 'string' && a.includes('inert')),
    );
    expect(inertWarnings).toHaveLength(0);
  });

  test('Dashboard sidebar renders all sections, keeps Register disabled while closed, supports section switching, sign out, and ?join=CODE deep link', async () => {
    mockViewport(false);
    const signOutMock = jest.fn().mockResolvedValue({ error: null });
    jest.spyOn(AuthContext, 'useAuth').mockReturnValue({
      configured: true,
      loading: false,
      session: { access_token: 'jwt', user: { id: 'u-dash', email: 'dash@bce.ac.in' } },
      user: { id: 'u-dash', email: 'dash@bce.ac.in' },
      profile: {
        id: 'u-dash',
        role: 'participant',
        email: 'dash@bce.ac.in',
        full_name: 'Dash User',
        roll_number: '24101',
        phone: '9876543210',
        college: 'Bhagalpur College of Engineering, Bhagalpur',
        branch: 'CSE',
        year_of_study: '3rd Year',
        tshirt_size: 'L',
        is_active: true,
        has_paid_first_pass: true,
      },
      isPasswordRecovery: false,
      clearPasswordRecovery: jest.fn(),
      refreshProfile: jest.fn(),
      signOut: signOutMock,
    } as never);

    jest.spyOn(supabaseClientModule, 'callEdgeFunction').mockResolvedValue({
      registrations: [
        {
          id: 'reg-1',
          pass_code: 'TR27-OWN1',
          status: 'PENDING_PAYMENT',
          primary_arena_id: 'hackathon',
          primary_competition: { title: 'The Limited-AI Hackathon' },
          team_size: 2,
          accommodation_id: 'none',
          computed_total_inr: 250,
          payments: [],
        },
      ],
      joined_registrations: [
        {
          id: 'reg-j1',
          member_id: 'mem-1',
          pass_code: 'TR27-JOIN1',
          full_name: 'Leader Name',
          primary_arena_id: 'robowar',
          primary_competition: { title: 'RoboWar' },
          team_size: 3,
          accommodation_id: 'none',
          member_fee_inr: 100,
          member_payment_status: 'VERIFIED',
        },
      ],
      has_paid_first_pass: true,
      pricing_settings: { first_team_fee_inr: 250, repeat_team_fee_inr: 100 },
      upi_config: { configured: false, vpa: null, payee_name: 'Technoriti' },
    });

    const { unmount } = render(
      <MemoryRouter initialEntries={['/dashboard?join=TR27-DEEP99']}>
        <Dashboard />
      </MemoryRouter>,
    );

    // ?join=CODE lands on Joined Teams with code pre-filled
    const codeInput = (await screen.findByLabelText(/Team invite code/i)) as HTMLInputElement;
    expect(codeInput.value).toBe('TR27-DEEP99');
    expect(await screen.findByText('TR27-JOIN1')).toBeInTheDocument();

    // Switch to My Registrations section
    fireEvent.click(screen.getByRole('button', { name: /^My Registrations/i }));
    expect(screen.getByText('TR27-OWN1')).toBeInTheDocument();
    expect(screen.queryByText('TR27-JOIN1')).not.toBeInTheDocument();

    // Switch to Payments section
    fireEvent.click(screen.getByRole('button', { name: /^Payments/i }));
    expect(screen.getByText('TR27-OWN1')).toBeInTheDocument();

    // Switch to Profile section
    fireEvent.click(screen.getByRole('button', { name: /^Profile$/i }));
    expect(screen.getByRole('button', { name: /Update Profile/i })).toBeInTheDocument();

    // Disabled Register item says "Registrations open soon" while closed
    const registerBtn = screen.getByRole('button', { name: /Registrations open soon/i });
    expect(registerBtn).toBeDisabled();

    // Sign out button invokes signOut
    const signOutButtons = screen.getAllByRole('button', { name: /^Sign Out$/i });
    fireEvent.click(signOutButtons[0]);
    await waitFor(() => expect(signOutMock).toHaveBeenCalled());
    unmount();
  });

  test('Dashboard sidebar locks non-profile sections when profileMissingKeys are flagged and unlocks once profile is saved', async () => {
    mockViewport(false);
    process.env.REACT_APP_REGISTRATION_OPEN = 'true';
    const refreshProfile = jest.fn().mockResolvedValue(null);
    jest.spyOn(AuthContext, 'useAuth').mockReturnValue({
      configured: true,
      loading: false,
      session: { access_token: 'jwt', user: { id: 'u-lock', email: 'lock@bce.ac.in' } },
      user: { id: 'u-lock', email: 'lock@bce.ac.in' },
      profile: {
        id: 'u-lock',
        role: 'participant',
        email: 'lock@bce.ac.in',
        full_name: 'Lock User',
        roll_number: '',
        phone: '',
        college: '',
        branch: '',
        is_active: true,
        has_paid_first_pass: false,
      },
      isPasswordRecovery: false,
      clearPasswordRecovery: jest.fn(),
      refreshProfile,
      signOut: jest.fn(),
    } as never);

    jest.spyOn(supabaseClientModule, 'callEdgeFunction').mockResolvedValue({
      registrations: [],
      joined_registrations: [],
      has_paid_first_pass: false,
      pricing_settings: { first_team_fee_inr: 250, repeat_team_fee_inr: 100 },
      upi_config: { configured: false, vpa: null, payee_name: 'Technoriti' },
    });

    (supabaseClientModule as unknown as { __setMockSupabase: (v: unknown) => void }).__setMockSupabase({
      from: jest.fn(() => ({
        update: jest.fn().mockReturnThis(),
        eq: jest.fn().mockReturnThis(),
        select: jest.fn().mockReturnThis(),
        maybeSingle: jest.fn().mockResolvedValue({
          data: {
            id: 'u-lock',
            role: 'participant',
            email: 'lock@bce.ac.in',
            full_name: 'Lock User',
            roll_number: '24103',
            phone: '9876543210',
            college: 'Bhagalpur College of Engineering, Bhagalpur',
            branch: 'CSE',
            year_of_study: '3rd Year',
            tshirt_size: 'L',
            is_active: true,
          },
          error: null,
        }),
      })),
    });

    render(
      <MemoryRouter>
        <Dashboard />
      </MemoryRouter>,
    );

    const codeInput = await screen.findByLabelText(/Team invite code/i);
    fireEvent.change(codeInput, { target: { value: 'TR27-LOCK1' } });
    fireEvent.click(screen.getByRole('button', { name: /Join Team/i }));

    // Sidebar sections lock and switch to Profile with reason
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /^Overview/i })).toBeDisabled();
    });
    expect(screen.getByRole('button', { name: /^My Registrations/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /^Payments/i })).toBeDisabled();
    expect(screen.getByText(/Complete Profile to Unlock/i)).toBeInTheDocument();

    // Fill missing fields and save -> unlocks sidebar sections
    fireEvent.change(screen.getByLabelText(/Registration Number \*/i), { target: { value: '24103' } });
    fireEvent.change(screen.getByLabelText(/Phone \(10 digits\) \*/i), { target: { value: '9876543210' } });
    fireEvent.change(screen.getByLabelText(/Branch \*/i), { target: { value: 'CSE' } });
    fireEvent.change(screen.getByRole('combobox', { name: /College/i }), {
      target: { value: 'Bhagalpur College of Engineering, Bhagalpur' },
    });
    fireEvent.change(screen.getByLabelText(/Year of Study \*/i), { target: { value: '3rd Year' } });
    fireEvent.change(screen.getByLabelText(/Your T-Shirt Size \*/i), { target: { value: 'L' } });
    fireEvent.click(screen.getByRole('button', { name: /Save & Join Team/i }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /^Overview/i })).not.toBeDisabled();
    });
    expect(screen.getByRole('button', { name: /^My Registrations/i })).not.toBeDisabled();
  });

  test('Dashboard mobile drawer renders visible close icon and disabled account shows Account Locked state', async () => {
    mockViewport(true, true);
    jest.spyOn(AuthContext, 'useAuth').mockReturnValue({
      configured: true,
      loading: false,
      session: { access_token: 'jwt', user: { id: 'u-mob', email: 'mob@bce.ac.in' } },
      user: { id: 'u-mob', email: 'mob@bce.ac.in' },
      profile: {
        id: 'u-mob',
        role: 'participant',
        email: 'mob@bce.ac.in',
        full_name: 'Mobile User',
        roll_number: '24103',
        phone: '9876543210',
        college: 'Bhagalpur College of Engineering, Bhagalpur',
        branch: 'CSE',
        year_of_study: '3rd Year',
        tshirt_size: 'L',
        is_active: true,
        has_paid_first_pass: false,
      },
      isPasswordRecovery: false,
      clearPasswordRecovery: jest.fn(),
      refreshProfile: jest.fn(),
      signOut: jest.fn(),
    } as never);

    jest.spyOn(supabaseClientModule, 'callEdgeFunction').mockResolvedValue({
      registrations: [],
      joined_registrations: [],
      has_paid_first_pass: false,
      pricing_settings: { first_team_fee_inr: 250, repeat_team_fee_inr: 100 },
      payment_details: { configured: false },
    });

    const { unmount } = render(
      <MemoryRouter>
        <Dashboard />
      </MemoryRouter>,
    );

    const trigger = await screen.findByRole('button', { name: 'Toggle dashboard sidebar' });
    expect(trigger).not.toBeEmptyDOMElement();
    fireEvent.click(trigger);

    const closeNavBtn = screen.getByRole('button', { name: 'Close dashboard navigation' });
    expect(closeNavBtn).not.toBeEmptyDOMElement();
    fireEvent.click(closeNavBtn);
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    unmount();

    // Disabled account locks sidebar with "Account Locked" and keeps Profile card hidden
    mockViewport(false);
    jest.spyOn(AuthContext, 'useAuth').mockReturnValue({
      configured: true,
      loading: false,
      session: { access_token: 'jwt', user: { id: 'u-dis', email: 'dis@bce.ac.in' } },
      user: { id: 'u-dis', email: 'dis@bce.ac.in' },
      profile: {
        id: 'u-dis',
        role: 'participant',
        email: 'dis@bce.ac.in',
        full_name: 'Disabled User',
        roll_number: '24103',
        phone: '9876543210',
        college: 'BCE',
        branch: 'CSE',
        year_of_study: '3rd Year',
        is_active: false,
        has_paid_first_pass: false,
      },
      isPasswordRecovery: false,
      clearPasswordRecovery: jest.fn(),
      refreshProfile: jest.fn(),
      signOut: jest.fn(),
    } as never);

    render(
      <MemoryRouter>
        <Dashboard />
      </MemoryRouter>,
    );

    expect(await screen.findByText('Account Locked')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Overview/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /^My Registrations/i })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: /^Profile$/i }));
    expect(screen.queryByRole('button', { name: /Update Profile/i })).not.toBeInTheDocument();
  });

  function setupDashboard({
    profileOverrides = {},
    refreshResult = null,
    updateRow = { id: 'u-1', full_name: 'Sujal Kumar', roll_number: '24103', phone: '9876543210', college: 'BCE Bhagalpur', branch: 'CSE', year_of_study: '3rd Year', tshirt_size: 'L' },
    callEdgeImpl,
  }: {
    profileOverrides?: Record<string, unknown>;
    refreshResult?: Record<string, unknown> | null;
    updateRow?: Record<string, unknown> | null;
    callEdgeImpl?: (fn: string, opts?: unknown) => Promise<unknown>;
  } = {}) {
    process.env.REACT_APP_REGISTRATION_OPEN = 'true';
    mockViewport(false, true);

    const mockMaybeSingle = jest.fn().mockResolvedValue({ data: updateRow, error: null });
    const mockSelect = jest.fn(() => ({ maybeSingle: mockMaybeSingle }));
    const mockEq = jest.fn(() => ({ select: mockSelect }));
    const mockUpdate = jest.fn(() => ({ eq: mockEq }));
    (supabaseClientModule as unknown as { __setMockSupabase: (v: unknown) => void }).__setMockSupabase({
      from: jest.fn(() => ({ update: mockUpdate })),
    });

    const baseProfile = {
      id: 'u-1',
      role: 'participant',
      email: 'u1@bce.ac.in',
      full_name: 'Sujal Kumar',
      roll_number: '24103',
      phone: '9876543210',
      college: 'BCE Bhagalpur',
      branch: 'CSE',
      year_of_study: '3rd Year',
      tshirt_size: 'L',
      is_active: true,
      has_paid_first_pass: false,
      ...profileOverrides,
    };

    jest.spyOn(AuthContext, 'useAuth').mockReturnValue({
      configured: true,
      loading: false,
      session: { access_token: 'jwt', user: { id: 'u-1', email: 'u1@bce.ac.in' } },
      user: { id: 'u-1', email: 'u1@bce.ac.in' },
      profile: baseProfile,
      isPasswordRecovery: false,
      clearPasswordRecovery: jest.fn(),
      refreshProfile: jest.fn().mockResolvedValue(refreshResult),
      signOut: jest.fn(),
    } as never);

    const defaultEdge = async (fn: string) => {
      if (fn === 'get-my-registrations') {
        return {
          registrations: [],
          joined_registrations: [],
          has_paid_first_pass: false,
          pricing_settings: { first_team_fee_inr: 250, repeat_team_fee_inr: 100 },
          payment_details: { configured: false },
        };
      }
      return {};
    };
    const edgeSpy = jest
      .spyOn(supabaseClientModule, 'callEdgeFunction')
      .mockImplementation((callEdgeImpl || defaultEdge) as never);

    return { edgeSpy };
  }

  test('(a) saving complete profile switches activeSection from profile to overview', async () => {
    const completeProfile = {
      id: 'u-1',
      role: 'participant',
      email: 'u1@bce.ac.in',
      full_name: 'Sujal Kumar',
      roll_number: '24103',
      phone: '9876543210',
      college: 'BCE Bhagalpur',
      branch: 'CSE',
      year_of_study: '3rd Year',
      tshirt_size: 'L',
      is_active: true,
      has_paid_first_pass: false,
    };
    setupDashboard({
      profileOverrides: { phone: '' },
      refreshResult: completeProfile,
      updateRow: completeProfile,
    });

    render(
      <MemoryRouter>
        <Dashboard />
      </MemoryRouter>,
    );

    const phoneInput = await screen.findByLabelText(/Phone/i);
    fireEvent.change(phoneInput, { target: { value: '9876543210' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Account Profile|Update Profile/i }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /^Overview/i })).toHaveAttribute('aria-current', 'page');
    });
  });

  test('(b) join-by-code error after saving profile clears pendingJoinCode and unlocks sidebar', async () => {
    const completeProfile = {
      id: 'u-1',
      role: 'participant',
      email: 'u1@bce.ac.in',
      full_name: 'Sujal Kumar',
      roll_number: '24103',
      phone: '9876543210',
      college: 'BCE Bhagalpur',
      branch: 'CSE',
      year_of_study: '3rd Year',
      tshirt_size: 'L',
      is_active: true,
      has_paid_first_pass: false,
    };
    setupDashboard({
      refreshResult: completeProfile,
      updateRow: completeProfile,
      callEdgeImpl: async (fn) => {
        if (fn === 'get-my-registrations') {
          return {
            registrations: [],
            joined_registrations: [],
            has_paid_first_pass: false,
            pricing_settings: { first_team_fee_inr: 250, repeat_team_fee_inr: 100 },
            payment_details: { configured: false },
          };
        }
        if (fn === 'join-registration') {
          throw new Error('Invalid team code');
        }
        return {};
      },
    });

    render(
      <MemoryRouter>
        <Dashboard />
      </MemoryRouter>,
    );

    // Clear phone in profile form first so handleJoinByCode triggers openProfileForJoin
    fireEvent.click(await screen.findByRole('button', { name: /Account Details/i }));
    fireEvent.change(screen.getByLabelText(/Phone/i), { target: { value: '' } });

    fireEvent.click(screen.getByRole('button', { name: /^Joined Teams/i }));
    fireEvent.change(screen.getByPlaceholderText(/Enter code/i), { target: { value: 'BAD123' } });
    fireEvent.click(screen.getByRole('button', { name: /^Join Team$/i }));

    const saveJoinBtn = await screen.findByRole('button', { name: /Save & Join Team/i });
    fireEvent.change(screen.getByLabelText(/Phone/i), { target: { value: '9876543210' } });
    fireEvent.click(saveJoinBtn);

    expect(await screen.findByText(/Invalid team code/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Overview/i })).not.toBeDisabled();
  });

  test('(c) pendingRegisterRedirect locks sidebar and clears when closing profile via Account Details', async () => {
    setupDashboard();

    render(
      <MemoryRouter>
        <Dashboard />
      </MemoryRouter>,
    );

    // Open Account Details and clear phone so Create Registration sets pendingRegisterRedirect
    fireEvent.click(await screen.findByRole('button', { name: /Account Details/i }));
    fireEvent.change(screen.getByLabelText(/Phone/i), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: /New Registration/i }));

    expect(await screen.findByRole('button', { name: /Save & Continue to Registration/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Overview/i })).toBeDisabled();

    // Closing via Account Details clears pendingRegisterRedirect and unlocks sidebar
    fireEvent.click(screen.getByRole('button', { name: /Account Details/i }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /^Overview/i })).not.toBeDisabled();
    });
  });

  test('(d) handleJoinByCode uses effectiveSavedProfile after profile save when auth profile is stale', async () => {
    const completeRow = {
      id: 'u-1',
      full_name: 'Sujal Kumar',
      roll_number: '24103',
      phone: '9876543210',
      college: 'BCE Bhagalpur',
      branch: 'CSE',
      year_of_study: '3rd Year',
      tshirt_size: 'L',
    };
    const { edgeSpy } = setupDashboard({
      profileOverrides: { phone: '' },
      // refreshProfile returns null so AuthContext profile remains stale (phone: ''),
      // while serverProfile (effectiveSavedProfile) has the newly saved phone.
      refreshResult: null,
      updateRow: completeRow,
      callEdgeImpl: async (fn) => {
        if (fn === 'get-my-registrations') {
          return {
            registrations: [],
            joined_registrations: [],
            has_paid_first_pass: false,
            pricing_settings: { first_team_fee_inr: 250, repeat_team_fee_inr: 100 },
            payment_details: { configured: false },
          };
        }
        if (fn === 'join-registration') {
          return { membership: { pass_code: 'TEAM99', role: 'member', fee_inr: 0 } };
        }
        return {};
      },
    });

    render(
      <MemoryRouter>
        <Dashboard />
      </MemoryRouter>,
    );

    const phoneInput = await screen.findByLabelText(/Phone/i);
    fireEvent.change(phoneInput, { target: { value: '9876543210' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Account Profile|Update Profile/i }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /^Joined Teams/i })).not.toBeDisabled();
    });

    fireEvent.click(screen.getByRole('button', { name: /^Joined Teams/i }));
    fireEvent.change(screen.getByPlaceholderText(/Enter code/i), { target: { value: 'TEAM99' } });
    fireEvent.click(screen.getByRole('button', { name: /^Join Team$/i }));

    await waitFor(() => {
      expect(edgeSpy).toHaveBeenCalledWith('join-registration', {
        method: 'POST',
        body: { pass_code: 'TEAM99' },
      });
    });
  });

  test('(e) inset and floating sidebar panels do not combine w-full with m-2', () => {
    mockViewport(false, true);
    const { container } = render(
      <div>
        <AnimatedSidebarProvider>
          <AnimatedSidebar variant="inset" ariaLabel="Inset nav">
            <div>Inset</div>
          </AnimatedSidebar>
        </AnimatedSidebarProvider>
        <AnimatedSidebarProvider>
          <AnimatedSidebar variant="floating" ariaLabel="Floating nav">
            <div>Floating</div>
          </AnimatedSidebar>
        </AnimatedSidebarProvider>
      </div>,
    );

    // eslint-disable-next-line testing-library/no-container, testing-library/no-node-access
    const panels = Array.from(container.querySelectorAll('.animated-sidebar-panel'));
    expect(panels).toHaveLength(2);
    for (const panel of panels) {
      expect(panel.className).toContain('m-2');
      expect(panel.className).not.toContain('w-full');
      expect(panel.className).toContain('w-[calc(100%-1rem)]');
    }
  });

  test('(f) saving profile keeps role="status" confirmation visible after panel closes and closeProfilePanel clears stale errors', async () => {
    const completeProfile = {
      id: 'u-1',
      role: 'participant',
      email: 'u1@bce.ac.in',
      full_name: 'Sujal Kumar',
      roll_number: '24103',
      phone: '9876543210',
      college: 'BCE Bhagalpur',
      branch: 'CSE',
      year_of_study: '3rd Year',
      tshirt_size: 'L',
      is_active: true,
      has_paid_first_pass: false,
    };
    setupDashboard({
      profileOverrides: { phone: '' },
      refreshResult: completeProfile,
      updateRow: completeProfile,
    });

    render(
      <MemoryRouter>
        <Dashboard />
      </MemoryRouter>,
    );

    const phoneInput = await screen.findByLabelText(/Phone/i);
    fireEvent.change(phoneInput, { target: { value: '9876543210' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Account Profile|Update Profile/i }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /^Overview/i })).toHaveAttribute('aria-current', 'page');
    });
    expect(screen.getByRole('status')).toHaveTextContent(/Profile saved\./i);

    // Trigger validation error, close panel via Account Details, reopen, and ensure stale error is gone
    fireEvent.click(screen.getByRole('button', { name: /Account Details/i }));
    fireEvent.change(screen.getByLabelText(/Phone/i), { target: { value: '12345' } });
    fireEvent.click(screen.getByRole('button', { name: /Update Profile/i }));
    expect(await screen.findByText(/Phone number must be exactly 10 digits\./i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Account Details/i }));
    fireEvent.click(screen.getByRole('button', { name: /Account Details/i }));
    expect(screen.queryByText(/Phone number must be exactly 10 digits\./i)).not.toBeInTheDocument();
  });

  test('(g) collapsed inset sidebar omits px-3 and centers icon without clipping', () => {
    mockViewport(false, true);
    render(
      <AnimatedSidebarProvider defaultOpen={false}>
        <AnimatedSidebar variant="inset" collapsible="icon" ariaLabel="Collapsed nav">
          <AnimatedSidebarContent className="px-2">
            <AnimatedSidebarMenu>
              <AnimatedSidebarMenuItem>
                <AnimatedSidebarMenuButton icon={<span>I</span>}>Overview</AnimatedSidebarMenuButton>
              </AnimatedSidebarMenuItem>
            </AnimatedSidebarMenu>
          </AnimatedSidebarContent>
        </AnimatedSidebar>
      </AnimatedSidebarProvider>,
    );

    const btn = screen.getByRole('button', { name: 'Overview' });
    expect(btn.className).not.toContain('px-3');
    expect(btn.className).toContain('justify-center');
    expect(btn.className).toContain('px-0');
  });
});
