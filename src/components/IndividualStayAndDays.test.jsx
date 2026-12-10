import React from 'react';
import '@testing-library/jest-dom';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Register from '../screens/Register';
import Dashboard from '../screens/Dashboard';
import * as AuthContext from '../context/AuthContext';
import * as ThemeContext from '../context/ThemeContext';
import * as supabaseClientModule from '../lib/supabaseClient';
import * as imageCompressionModule from '../lib/imageCompression';
import * as PaymentScreenshotFieldModule from '../components/ui/PaymentScreenshotField';

describe('Individual Campus Stay & Multi-Day Billing Flows', () => {
  const origIO = window.IntersectionObserver;
  const origRO = window.ResizeObserver;
  const origGetContext = HTMLCanvasElement.prototype.getContext;

  const baseProfile = {
    id: 'user-stay-1',
    role: 'participant',
    email: 'delegate@bcebhagalpur.ac.in',
    full_name: 'Vikash Kumar',
    roll_number: '24103123011',
    phone: '9876543210',
    college: 'Bhagalpur College of Engineering, Bhagalpur',
    branch: 'CSE',
    year_of_study: '3rd Year',
    is_active: true,
    has_paid_first_pass: false,
  };

  beforeAll(() => {
    window.IntersectionObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
    window.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
    HTMLCanvasElement.prototype.getContext = jest.fn(() => null);
  });

  afterAll(() => {
    window.IntersectionObserver = origIO;
    window.ResizeObserver = origRO;
    HTMLCanvasElement.prototype.getContext = origGetContext;
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  function mockParticipantAuth(profileOverrides = {}) {
    const profile = { ...baseProfile, ...profileOverrides };
    jest.spyOn(ThemeContext, 'useTheme').mockReturnValue({
      isLight: false,
      toggleTheme: jest.fn(),
    });
    jest.spyOn(AuthContext, 'useAuth').mockReturnValue({
      configured: true,
      loading: false,
      registrationOpen: true,
      signupOpen: true,
      signinOpen: true,
      registrationStatusLoading: false,
      session: { access_token: 'jwt-stay', user: { id: profile.id, email: profile.email } },
      user: { id: profile.id, email: profile.email },
      profile,
      isPasswordRecovery: false,
      clearPasswordRecovery: jest.fn(),
      refreshProfile: jest.fn().mockResolvedValue(profile),
      refreshRegistrationStatus: jest.fn().mockResolvedValue(true),
      signOut: jest.fn(),
    });
    return profile;
  }

  test('team leader pays stay only for themselves (1 * daily_rate * days), never multiplied by team_size', async () => {
    mockParticipantAuth();
    jest.spyOn(supabaseClientModule, 'checkTeamNameAvailability').mockResolvedValue({
      available: true,
      conflicting_competition_ids: [],
    });

    const edgeSpy = jest.spyOn(supabaseClientModule, 'callEdgeFunction').mockResolvedValue({
      registration: {
        id: 'reg-ind-1',
        pass_code: 'TR27-IND01',
        full_name: baseProfile.full_name,
        primary_arena_id: 'hackathon',
        team_size: 4,
        accommodation_id: 'both',
        accommodation_days: 3,
        computed_total_inr: 775,
        status: 'PENDING_PAYMENT',
      },
      payment_details: { configured: false },
    });

    render(
      <MemoryRouter initialEntries={['/register?arena=hackathon&plan=both']}>
        <Register />
      </MemoryRouter>,
    );

    // Step 1 -> Step 2 (profile prefilled)
    fireEvent.click(screen.getByRole('button', { name: /Next/i }));

    // Step 2 -> select team size 4 and enter team name
    await screen.findByText(/02 \/\/ Arena Selection/i);
    fireEvent.change(screen.getByLabelText(/^Team Name \*$/i), {
      target: { value: 'Solo Stay Squad' },
    });
    const sizeSelect = screen.getByLabelText(/Team Size/i);
    if (sizeSelect.tagName === 'SELECT') {
      fireEvent.change(sizeSelect, { target: { value: '4' } });
    } else {
      fireEvent.click(sizeSelect);
      const opt4 = await screen.findByRole('option', { name: /4 Members/i });
      fireEvent.click(opt4);
    }
    await screen.findByText(/Available in The Limited-AI Hackathon/i);

    fireEvent.click(screen.getByRole('button', { name: /Next/i }));

    // Step 3: Stay & Dining should allow choosing 3 Days and compute 175 * 3 = 525 (NOT * 4)
    expect(await screen.findByText(/Stay charges apply only to you/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^3 Days$/i }));

    expect(screen.getByText(/₹175\/day × 3 days =/i)).toBeInTheDocument();
    expect(screen.getAllByText('₹525').length).toBeGreaterThanOrEqual(1);

    fireEvent.click(screen.getByRole('button', { name: /Next/i }));

    // Step 4 Review Total = 250 + 525 = 775
    expect(await screen.findByText('₹775')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /PROCEED TO PAYMENT GATEWAY/i }));

    await waitFor(() => {
      expect(edgeSpy).toHaveBeenCalledWith(
        'create-registration',
        expect.objectContaining({
          method: 'POST',
          body: expect.objectContaining({
            team_size: 4,
            accommodation_id: 'both',
            accommodation_days: 3,
          }),
        }),
      );
    });
  }, 15000);

  test('invited teammate picks stay plan & days on invite preview, sees Final Bill, and can update stay inline', async () => {
    const profile = mockParticipantAuth();
    let memberStayId = 'lodging';
    let memberStayDays = 4;
    let memberStayFee = 200;
    let memberTotalFee = 450;
    let joinedAlready = false;

    const edgeSpy = jest.spyOn(supabaseClientModule, 'callEdgeFunction').mockImplementation(async (fn, opts) => {
      if (fn === 'get-my-registrations') {
        return {
          profile,
          registrations: [],
          joined_registrations: joinedAlready
            ? [
                {
                  id: 'reg-target-99',
                  pass_code: 'TR27-TEAM99',
                  team_name: 'Alpha Squad',
                  full_name: 'Team Leader',
                  primary_arena_id: 'hackathon',
                  primary_competition: { id: 'hackathon', title: 'The Limited-AI Hackathon' },
                  team_size: 4,
                  accommodation_id: 'none',
                  accommodation_days: 1,
                  member_id: 'mem-join-99',
                  member_event_fee_inr: 250,
                  member_accommodation_id: memberStayId,
                  member_accommodation_days: memberStayDays,
                  member_accommodation_fee_inr: memberStayFee,
                  member_fee_inr: memberTotalFee,
                  member_payment_status: 'PENDING_PAYMENT',
                  members: [],
                },
              ]
            : [],
          has_paid_first_pass: false,
          pricing_settings: { first_team_fee_inr: 250, repeat_team_fee_inr: 100, registration_open: true },
          payment_details: { configured: true, bank_name: 'SBI', account_number: '11223344', ifsc_code: 'SBIN0001' },
        };
      }
      if (fn === 'join-registration' && opts?.method === 'POST' && opts?.body?.action === 'preview') {
        return {
          matches: [
            {
              registration_id: 'reg-target-99',
              pass_code: 'TR27-TEAM99',
              team_name: 'Alpha Squad',
              leader_name: 'Team Leader',
              primary_arena_id: 'hackathon',
              competition_title: 'The Limited-AI Hackathon',
              team_size: 4,
              occupied_slots: 1,
              can_join: true,
              already_joined: false,
              is_leader: false,
              your_event_fee_inr: 250,
              your_fee_inr: 250,
            },
          ],
          accommodation_plans: [
            { id: 'none', name: 'No Stay Needed', price_per_person_inr: 0 },
            { id: 'lodging', name: 'Campus Lodging Only', price_per_person_inr: 50 },
            { id: 'mess', name: 'Mess Dining Only', price_per_person_inr: 125 },
            { id: 'both', name: 'Complete Stay (Lodging + Mess)', price_per_person_inr: 175 },
          ],
        };
      }
      if (fn === 'join-registration' && opts?.method === 'POST' && !opts?.body?.action) {
        joinedAlready = true;
        return {
          membership: {
            member_id: 'mem-join-99',
            registration_id: 'reg-target-99',
            pass_code: 'TR27-TEAM99',
            team_name: 'Alpha Squad',
            primary_arena_id: 'hackathon',
            accommodation_id: opts.body.accommodation_id,
            accommodation_days: opts.body.accommodation_days,
            event_fee_snapshot_inr: 250,
            accommodation_fee_snapshot_inr: 200,
            fee_inr: 450,
            payment_status: 'PENDING_PAYMENT',
            already_joined: false,
          },
          payment_details: { configured: true, bank_name: 'SBI', account_number: '11223344', ifsc_code: 'SBIN0001' },
        };
      }
      if (fn === 'join-registration' && opts?.method === 'PATCH') {
        memberStayId = opts.body.accommodation_id;
        memberStayDays = opts.body.accommodation_days;
        memberStayFee = 350;
        memberTotalFee = 600;
        return {
          membership: {
            member_id: 'mem-join-99',
            accommodation_id: memberStayId,
            accommodation_days: memberStayDays,
            event_fee_snapshot_inr: 250,
            accommodation_fee_snapshot_inr: 350,
            fee_inr: 600,
          },
        };
      }
      return {};
    });

    render(
      <MemoryRouter initialEntries={['/dashboard?join=TR27-TEAM99']}>
        <Dashboard />
      </MemoryRouter>,
    );

    expect(await screen.findByText(/Team: Alpha Squad/i)).toBeInTheDocument();
    expect(screen.getByText(/Want Campus Stay or Mess\?/i)).toBeInTheDocument();

    // Initially No Stay -> Final Bill ₹250
    expect(screen.getByRole('button', { name: /Join & Pay ₹250 →/i })).toBeInTheDocument();

    // Choose Lodging Only + 4 Days -> ₹50 * 4 = ₹200 + ₹250 = ₹450
    fireEvent.click(screen.getByRole('button', { name: /Lodging Only/i }));
    fireEvent.click(screen.getByRole('button', { name: /^4 Days$/i }));

    const confirmJoinBtn = await screen.findByRole('button', { name: /Join & Pay ₹450 →/i });
    fireEvent.click(confirmJoinBtn);

    await waitFor(() => {
      expect(edgeSpy).toHaveBeenCalledWith('join-registration', {
        method: 'POST',
        body: {
          pass_code: 'TR27-TEAM99',
          accommodation_id: 'lodging',
          accommodation_days: 4,
        },
      });
    });

    // Payment modal opens with Final Bill ₹450
    expect(await screen.findByText(/Complete the ₹450 transfer/i)).toBeInTheDocument();

    // Close payment modal and test inline "Update Stay / Days"
    fireEvent.click(screen.getByRole('button', { name: /^Close$/i }));

    const updateStayBtn = await screen.findByRole('button', { name: /Update Stay \/ Days/i });
    fireEvent.click(updateStayBtn);

    fireEvent.click(screen.getByRole('button', { name: /Stay \+ Mess/i }));
    fireEvent.click(screen.getByRole('button', { name: /^2 Days$/i }));
    fireEvent.click(screen.getByRole('button', { name: /Save Stay Plan/i }));

    await waitFor(() => {
      expect(edgeSpy).toHaveBeenCalledWith('join-registration', {
        method: 'PATCH',
        body: {
          member_id: 'mem-join-99',
          accommodation_id: 'both',
          accommodation_days: 2,
        },
      });
    });

    expect(await screen.findByText(/₹600 \(Event ₹250 \+ Stay ₹350\)/i)).toBeInTheDocument();
  }, 15000);

  test('joined member separate stay/mess panel reads member_* fields and uploads screenshot under member targetType', async () => {
    const profile = mockParticipantAuth();
    let memberWantsMess = true;
    let memberWantsStay = true;

    jest.spyOn(imageCompressionModule, 'compressPaymentScreenshot').mockResolvedValue({
      file: new Blob(['img'], { type: 'image/webp' }),
      mimeType: 'image/webp',
      compressedBytes: 256,
      previewUrl: 'blob:mock-accom-shot',
      width: 400,
      height: 300,
    });

    const uploadSpy = jest
      .spyOn(PaymentScreenshotFieldModule, 'uploadPaymentScreenshot')
      .mockResolvedValue('user-stay-1/member/mem-accom-1/shot.webp');

    const edgeSpy = jest.spyOn(supabaseClientModule, 'callEdgeFunction').mockImplementation(async (fn, opts) => {
      if (fn === 'get-my-registrations') {
        return {
          profile,
          registrations: [],
          joined_registrations: [
            {
              id: 'reg-leader-1',
              pass_code: 'TR27-ACCOM1',
              team_name: 'Stay Team',
              full_name: 'Team Leader',
              primary_arena_id: 'hackathon',
              primary_competition: { id: 'hackathon', title: 'The Limited-AI Hackathon' },
              team_size: 2,
              status: 'VERIFIED',
              accommodation_id: 'none',
              accommodation_days: 1,
              accommodation_payment_mode: 'individual',
              member_id: 'mem-accom-1',
              member_event_fee_inr: 250,
              member_accommodation_id: 'none',
              member_accommodation_days: 1,
              member_accommodation_fee_inr: 0,
              member_wants_mess: memberWantsMess,
              member_wants_stay: memberWantsStay,
              member_accom_fee_inr: 175,
              member_accommodation_payment_status: 'rejected',
              member_accommodation_utr_number: '111122223333',
              member_accommodation_rejection_reason: 'Blurry receipt',
              member_fee_inr: 250,
              member_payment_status: 'VERIFIED',
              members: [],
            },
          ],
          has_paid_first_pass: true,
          pricing_settings: { first_team_fee_inr: 250, repeat_team_fee_inr: 100, registration_open: true },
          payment_details: { configured: true, bank_name: 'SBI', account_number: '11223344', ifsc_code: 'SBIN0001' },
        };
      }
      if (fn === 'join-registration' && opts?.method === 'PATCH' && opts?.body?.action === 'update_accommodation') {
        memberWantsMess = Boolean(opts.body.wants_mess);
        memberWantsStay = Boolean(opts.body.wants_stay);
        return { ok: true };
      }
      if (fn === 'submit-utr') {
        return { accommodation_payment: { accommodation_payment_status: 'submitted' } };
      }
      return {};
    });

    const { container } = render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <Dashboard />
      </MemoryRouter>,
    );

    // Joins tab shows member_wants_stay & member_wants_mess checked plus member UTR & rejection reason
    const joinedTab = await screen.findByRole('button', { name: /Joined Teams/i });
    fireEvent.click(joinedTab);

    const stayCheckbox = await screen.findByLabelText(/Stay ₹50/i);
    const messCheckbox = screen.getByLabelText(/Mess ₹125/i);
    expect(stayCheckbox).toBeChecked();
    expect(messCheckbox).toBeChecked();
    expect(screen.getByText('111122223333')).toBeInTheDocument();
    expect(screen.getByText(/Rejection Reason: Blurry receipt/i)).toBeInTheDocument();

    // Unchecking Stay preserves memberWantsMess: true
    fireEvent.click(stayCheckbox);
    await waitFor(() => {
      expect(edgeSpy).toHaveBeenCalledWith('join-registration', {
        method: 'PATCH',
        body: {
          action: 'update_accommodation',
          registration_id: 'reg-leader-1',
          member_id: 'mem-accom-1',
          wants_mess: true,
          wants_stay: false,
        },
      });
    });

    // Open Retry Mess/Stay UTR modal, attach screenshot, and submit
    fireEvent.click(screen.getByRole('button', { name: /Retry Mess\/Stay UTR/i }));
    expect(await screen.findByText(/Stay \/ Mess Fee/i)).toBeInTheDocument();

    const fileInput = container.querySelector('input[type="file"]') || document.querySelector('input[type="file"]');
    expect(fileInput).toBeTruthy();
    const fakeFile = new File(['dummy'], 'receipt.png', { type: 'image/png' });
    fireEvent.change(fileInput, { target: { files: [fakeFile] } });
    await waitFor(() => {
      expect(imageCompressionModule.compressPaymentScreenshot).toHaveBeenCalledWith(fakeFile);
    });

    const utrField = screen.getByPlaceholderText(/432109876543/i);
    fireEvent.change(utrField, { target: { value: '998877665544' } });
    fireEvent.click(screen.getByRole('button', { name: /Submit UTR for Verification/i }));

    await waitFor(() => {
      expect(uploadSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          targetType: 'member',
          targetId: 'mem-accom-1',
        }),
      );
    });
    expect(edgeSpy).toHaveBeenCalledWith('submit-utr', {
      method: 'POST',
      body: {
        action: 'submit_accommodation_utr',
        target_type: 'member',
        target_id: 'mem-accom-1',
        utr_number: '998877665544',
        screenshot_path: 'user-stay-1/member/mem-accom-1/shot.webp',
      },
    });
  }, 15000);
});
