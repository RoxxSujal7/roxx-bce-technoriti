import React from 'react';
import '@testing-library/jest-dom';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import * as AuthContext from '../context/AuthContext';
import * as supabaseClientModule from '../lib/supabaseClient';
import * as rulebookLoaders from '../lib/rulebookLoaders';
import StaffAttendance from './StaffAttendance';
import VerifyPass from './VerifyPass';
import StaffList from './StaffList';
import Downloads, { DOWNLOAD_ITEMS, toFolderFile } from './Downloads';

jest.mock('../lib/supabaseClient', () => {
  const actual = jest.requireActual('../lib/supabaseClient');
  let mockClient = { auth: {} };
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

jest.mock('qr-scanner', () => {
  let factory = null;
  function QrScannerProxy(...args) {
    if (factory) return factory(...args);
    return { start: jest.fn().mockResolvedValue(undefined), pause: jest.fn(), destroy: jest.fn() };
  }
  QrScannerProxy.NO_QR_CODE_FOUND = 'No QR code found';
  QrScannerProxy.__setMockFactory = (fn) => {
    factory = fn;
  };
  return { __esModule: true, default: QrScannerProxy };
});

jest.mock('../components/ui/themed-gravity-stars', () => ({
  ThemedGravityStars: ({ children }) => <div>{children}</div>,
}));

jest.mock('../components/Title_Jumbotron', () => () => <div />);
jest.mock('../components/RulebookPdfModal', () => {
  return function MockRulebookPdfModal({ competition }) {
    if (!competition) return null;
    return (
      <div
        data-testid="mock-rulebook-modal"
        data-id={competition.id || ''}
        data-pdf={competition.rulebook_pdf || ''}
        data-filename={competition.filename || ''}
        data-title={competition.title || ''}
      />
    );
  };
});
jest.mock('../components/ui/glass-folder-cards', () => {
  return function MockGlassFolder({ label, files = [], onFileSelect }) {
    return (
      <div data-testid={`folder-${label}`}>
        {files.map((f, idx) => (
          <button
            key={idx}
            type="button"
            data-folder-href={f.href || ''}
            onClick={() => onFileSelect?.(f, idx)}
          >
            {f.name}
          </button>
        ))}
      </div>
    );
  };
});

describe('Phase 2(e): Staff Scanner & Downloads error correctness', () => {
  const staffAuth = {
    configured: true,
    loading: false,
    session: { access_token: 'tok', user: { id: 'staff-1' } },
    profile: { id: 'staff-1', role: 'admin', is_active: true, full_name: 'Admin Tester' },
    profileLoadError: false,
    mfaLoadError: false,
    needsMfaChallenge: false,
    signOut: jest.fn(),
  };

  afterEach(() => {
    jest.restoreAllMocks();
    const QrScannerMock = require('qr-scanner').default;
    QrScannerMock.__setMockFactory(null);
  });

  test('StaffAttendance treats HTTP 200 ok:false/checked_in:false as failure, removes btn-success from non-valid buttons, and keeps same-code passInfo on transient retry', async () => {
    const useAuthSpy = jest.spyOn(AuthContext, 'useAuth').mockReturnValue(staffAuth);
    const validPass = {
      pass_code: 'TR27-AABBCCDDEE',
      holder_name: 'Riya Sharma',
      college: 'BCE Bhagalpur',
      team_size: 1,
      verified: true,
      arenas: [{ id: 'hackathon', title: 'Hackathon' }],
      people: [
        {
          member_id: null,
          full_name: 'Riya Sharma',
          role: 'Solo Entry',
          checkpoints: [
            { key: 'gate', checkpoint: 'gate', label: 'Gate Entry', status: 'valid' },
            { key: 'comp:hack', checkpoint: 'competition', competition_id: 'hackathon', label: 'Hackathon', status: 'already_checked_in', checked_in_at: '2027-01-15T10:00:00Z' },
            { key: 'mess:day1', checkpoint: 'mess', day_label: 'day1', label: 'Mess · Day 1', status: 'not_verified' },
          ],
        },
      ],
    };

    const callSpy = jest
      .spyOn(supabaseClientModule, 'callEdgeFunction')
      .mockResolvedValueOnce(validPass) // initial lookup
      .mockResolvedValueOnce({ ...validPass, ok: false, checked_in: false, status: 'not verified' }) // HTTP 200 soft failure on checkin
      .mockRejectedValueOnce(new Error('Network timeout')) // same-code re-lookup fails -> should keep validPass
      .mockRejectedValueOnce(new Error('Offline')); // different code lookup fails -> should clear passInfo

    render(
      <MemoryRouter initialEntries={['/staff?code=TR27-AABBCCDDEE']}>
        <StaffAttendance />
      </MemoryRouter>,
    );

    await screen.findAllByText('Riya Sharma');

    // Already checked in & Not Verified must NEVER use green btn-success
    const alreadyBtn = screen.getByRole('button', { name: /Already Checked In|Checked In/i });
    const notVerBtn = screen.getByRole('button', { name: /Not Verified \/ Not Allowed/i });
    const validBtn = screen.getByRole('button', { name: /Check in · Gate Entry/i });
    expect(alreadyBtn).not.toHaveClass('btn-success');
    expect(notVerBtn).not.toHaveClass('btn-success');
    expect(validBtn).toHaveClass('btn-success');

    // Click valid Check in -> server responds HTTP 200 with ok:false, checked_in:false -> must alert failure!
    fireEvent.click(validBtn);
    await waitFor(() => {
      const alerts = screen.getAllByRole('alert');
      expect(alerts.some((el) => /not verified|not recorded|failed/i.test(el.textContent || ''))).toBe(true);
    });

    // Re-lookup SAME pass code fails transiently -> retain passInfo while showing error + Retry
    fireEvent.click(screen.getByRole('button', { name: /Lookup/i }));
    await waitFor(() => {
      expect(screen.getAllByRole('alert').some((el) => /Network timeout/i.test(el.textContent || ''))).toBe(true);
    });
    expect(screen.getAllByText('Riya Sharma').length).toBeGreaterThan(0);

    // Lookup DIFFERENT pass code fails -> clear passInfo so previous student card isn't mistaken for new code
    fireEvent.change(screen.getByLabelText(/Manual Pass ID/i), { target: { value: 'TR27-1122334455' } });
    fireEvent.click(screen.getByRole('button', { name: /Lookup/i }));
    await waitFor(() => {
      expect(screen.getAllByRole('alert').some((el) => /Offline/i.test(el.textContent || ''))).toBe(true);
    });
    expect(screen.queryByText('Riya Sharma')).not.toBeInTheDocument();

    expect(callSpy).toHaveBeenCalledTimes(4);
    useAuthSpy.mockRestore();
  });

  test('StaffAttendance keeps camera alive on transient decode errors but stops on fatal worker/CSP errors', async () => {
    const useAuthSpy = jest.spyOn(AuthContext, 'useAuth').mockReturnValue(staffAuth);
    const QrScannerMock = require('qr-scanner').default;
    let capturedOpts = null;
    QrScannerMock.__setMockFactory((_, __, opts) => {
      capturedOpts = opts;
      return { start: jest.fn().mockResolvedValue(undefined), pause: jest.fn(), destroy: jest.fn() };
    });

    render(
      <MemoryRouter initialEntries={['/staff']}>
        <StaffAttendance />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: /Scan QR/i }));
    await waitFor(() => expect(capturedOpts).toBeTruthy());

    // Transient decode failure does NOT kill scanner
    act(() => {
      capturedOpts.onDecodeError(new Error('Checksum failed on blurry frame'));
    });
    expect(screen.getByRole('button', { name: /Close Scanner/i })).toBeInTheDocument();

    // Fatal CSP/worker error DOES stop scanner cleanly
    act(() => {
      capturedOpts.onDecodeError(new Error("Failed to construct 'Worker': CSP blocked"));
    });
    expect(screen.getByRole('status')).toHaveTextContent(/QR scanner engine unavailable/i);
    expect(screen.getByRole('button', { name: /Scan QR/i })).toBeInTheDocument();
    useAuthSpy.mockRestore();
  });

  test('VerifyPass treats HTTP 200 ok:false check-in as error and drops btn-success on non-valid buttons', async () => {
    const useAuthSpy = jest.spyOn(AuthContext, 'useAuth').mockReturnValue(staffAuth);
    jest
      .spyOn(supabaseClientModule, 'callEdgeFunction')
      .mockResolvedValueOnce({
        pass_code: 'TR27-AABBCCDDEE',
        holder_name: 'Aman Verma',
        verified: true,
        people: [{ member_id: null, full_name: 'Aman Verma', role: 'Solo Entry', verified: true, already_checked_in: false }],
      })
      .mockResolvedValueOnce({
        pass_code: 'TR27-AABBCCDDEE',
        holder_name: 'Aman Verma',
        verified: true,
        ok: false,
        checked_in: false,
        status: 'not verified',
        people: [{ member_id: null, full_name: 'Aman Verma', role: 'Solo Entry', verified: false, already_checked_in: false }],
      });

    render(
      <MemoryRouter initialEntries={['/verify/TR27-AABBCCDDEE']}>
        <Routes>
          <Route path="/verify/:code" element={<VerifyPass />} />
        </Routes>
      </MemoryRouter>,
    );

    const btn = await screen.findByRole('button', { name: /^Check in$/i });
    fireEvent.click(btn);
    await waitFor(() => {
      expect(screen.getAllByRole('alert').length).toBeGreaterThanOrEqual(1);
    });
    expect(screen.getAllByRole('alert').some((el) => /not verified|failed|not recorded/i.test(el.textContent || ''))).toBe(true);
    expect(screen.getByRole('button', { name: /Not verified/i })).not.toHaveClass('btn-success');
    useAuthSpy.mockRestore();
  });

  test('Downloads and StaffList render Retry buttons on fetch/download failure and recover', async () => {
    const useAuthSpy = jest.spyOn(AuthContext, 'useAuth').mockReturnValue(staffAuth);
    jest
      .spyOn(supabaseClientModule, 'callEdgeFunction')
      .mockRejectedValueOnce(new Error('List fetch failed'))
      .mockResolvedValueOnce({ expected_count: 1, checked_in_count: 0, rows: [] });

    const { unmount } = render(
      <MemoryRouter initialEntries={['/staff/list']}>
        <StaffList />
      </MemoryRouter>,
    );

    expect(await screen.findByRole('alert')).toHaveTextContent(/List fetch failed/i);
    fireEvent.click(screen.getByRole('button', { name: /Retry/i }));
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
    unmount();
    useAuthSpy.mockRestore();

    supabaseClientModule.__setMockSupabase({ auth: {} });
    const docsSpy = jest
      .spyOn(supabaseClientModule, 'fetchPublicOfficialDocuments')
      .mockResolvedValueOnce({ data: [], error: new Error('network error') })
      .mockResolvedValueOnce({
        data: [{ id: 'd1', title: 'Live Circular', category: 'Notice', file_url: 'https://example.com/c.pdf' }],
        error: null,
      });

    render(
      <MemoryRouter>
        <Downloads />
      </MemoryRouter>,
    );

    expect(await screen.findByRole('alert')).toHaveTextContent(/Unable to load official documents/i);
    expect(screen.queryByRole('button', { name: /Official Desk Circulars/i })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Retry$/i }));
    await screen.findByRole('heading', { name: 'Live Circular' });
    expect(docsSpy).toHaveBeenCalledTimes(2);
  });

  test('Downloads renders single Download & Read button on PDF cards, opens Official Notices in modal without window.open, and preserves non-PDF Download', async () => {
    supabaseClientModule.__setMockSupabase({ auth: {} });
    jest
      .spyOn(supabaseClientModule, 'fetchPublicOfficialDocuments')
      .mockResolvedValue({
        data: [
          {
            id: 'notice-pdf-1',
            title: 'Exam Schedule Notice',
            category: 'Notice',
            file_name: 'Exam_Schedule.pdf?dl=1',
            file_url: 'https://example.com/notices/Exam_Schedule.pdf?dl=1',
          },
          {
            id: 'notice-docx-1',
            title: 'Consent Form DOCX',
            category: 'Notice',
            file_name: 'Consent_Form.docx',
            file_url: 'https://example.com/notices/Consent_Form.docx',
          },
        ],
        error: null,
      });

    const openSpy = jest.spyOn(window, 'open').mockImplementation(() => null);
    const fetchBlobSpy = jest
      .spyOn(rulebookLoaders, 'fetchRemoteDocumentBlobUrl')
      .mockResolvedValue('blob:docx-download');
    const triggerSpy = jest
      .spyOn(rulebookLoaders, 'triggerBlobDownload')
      .mockImplementation(() => {});
    const origRevoke = URL.revokeObjectURL;
    URL.revokeObjectURL = jest.fn();

    try {
      render(
        <MemoryRouter>
          <Downloads />
        </MemoryRouter>,
      );

      await screen.findByRole('heading', { name: 'Exam Schedule Notice' });

      // Single Download & Read button with exact aria-label on PDF notice card (and no Open in new tab / Download PDF card buttons)
      const pdfNoticeBtn = screen.getByRole('button', {
        name: 'Download & Read Exam Schedule Notice',
      });
      expect(pdfNoticeBtn).toHaveTextContent('Download & Read');
      expect(
        screen.queryByRole('button', { name: /Read .* in browser/i }),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByRole('link', { name: /Open .* in new tab/i }),
      ).not.toBeInTheDocument();
      expect(
        screen.getAllByRole('button', { name: /^Download & Read /i }),
      ).toHaveLength(DOWNLOAD_ITEMS.length + 1);

      // Single Download & Read button on event rulebook cards
      const hackathonBtn = screen.getByRole('button', {
        name: 'Download & Read The Limited-AI Hackathon — Rulebook',
      });
      expect(hackathonBtn).toHaveTextContent('Download & Read');

      // Clicking PDF card opens RulebookPdfModal with non-colliding notice-* ID and never calls window.open
      fireEvent.click(pdfNoticeBtn);
      const modalEl = screen.getByTestId('mock-rulebook-modal');
      expect(modalEl).toHaveAttribute('data-id', 'notice-notice-pdf-1');
      expect(modalEl).toHaveAttribute(
        'data-pdf',
        'https://example.com/notices/Exam_Schedule.pdf?dl=1',
      );
      expect(openSpy).not.toHaveBeenCalled();

      // Official Notices folder opens PDF item in modal with notice-* ID and no window.open
      const folderNoticeBtn = screen.getByRole('button', {
        name: 'Exam Schedule Notice',
      });
      fireEvent.click(folderNoticeBtn);
      expect(screen.getByTestId('mock-rulebook-modal')).toHaveAttribute(
        'data-id',
        'notice-notice-pdf-1',
      );
      expect(openSpy).not.toHaveBeenCalled();

      // Non-PDF card keeps single "Download" button and uses legacy blob download flow without modal
      const docxBtn = screen.getByRole('button', {
        name: 'Download Consent Form DOCX',
      });
      expect(docxBtn).toHaveTextContent('Download');
      expect(
        screen.getAllByRole('button', { name: /^Download (?!&)/i }),
      ).toHaveLength(1);
      fireEvent.click(docxBtn);

      await waitFor(() => {
        expect(triggerSpy).toHaveBeenCalledWith('blob:docx-download', 'Consent_Form.docx');
      });
      expect(fetchBlobSpy).toHaveBeenCalledWith(
        'https://example.com/notices/Consent_Form.docx',
        'Consent_Form.docx',
      );
      await waitFor(() => {
        expect(docxBtn).toHaveTextContent('Downloaded');
      });
      expect(openSpy).not.toHaveBeenCalled();
    } finally {
      URL.revokeObjectURL = origRevoke;
    }
  });

  test('Downloads openItemPreview validates non-PDF item.href through resolveSafeDocumentUrl before window.open', async () => {
    supabaseClientModule.__setMockSupabase({ auth: {} });
    jest
      .spyOn(supabaseClientModule, 'fetchPublicOfficialDocuments')
      .mockResolvedValue({
        data: [
          {
            id: 'notice-unsafe-docx',
            title: 'Unsafe Notice Link',
            category: 'Notice',
            format_label: 'DOCX',
            file_name: 'Unsafe.docx',
            file_url: '/\\evil.example/Unsafe.docx',
          },
          {
            id: 'notice-safe-docx',
            title: 'Safe Circular DOCX',
            category: 'Notice',
            format_label: 'DOCX',
            file_name: 'Safe_Circular.docx',
            file_url: 'https://example.com/notices/Safe_Circular.docx',
          },
        ],
        error: null,
      });

    const openSpy = jest.spyOn(window, 'open').mockImplementation(() => null);

    render(
      <MemoryRouter>
        <Downloads />
      </MemoryRouter>,
    );

    const unsafeFolderBtn = await screen.findByRole('button', { name: 'Unsafe Notice Link' });
    expect(unsafeFolderBtn).toHaveAttribute('data-folder-href', '');
    fireEvent.click(unsafeFolderBtn);
    expect(openSpy).not.toHaveBeenCalled();

    const safeFolderBtn = screen.getByRole('button', { name: 'Safe Circular DOCX' });
    expect(safeFolderBtn).toHaveAttribute(
      'data-folder-href',
      'https://example.com/notices/Safe_Circular.docx',
    );
    fireEvent.click(safeFolderBtn);
    expect(openSpy).toHaveBeenCalledTimes(1);
    expect(openSpy).toHaveBeenCalledWith(
      'https://example.com/notices/Safe_Circular.docx',
      '_blank',
      'noopener,noreferrer',
    );
  });

  test('toFolderFile strips unsafe hrefs before passing items to GlassFolder while keeping safe links', () => {
    const scriptUrl = ['javascript', 'alert(1)'].join(':');
    expect(
      toFolderFile({ id: 'n1', title: 'Bad Scheme', format: 'PDF', href: scriptUrl }).href,
    ).toBeUndefined();
    expect(
      toFolderFile({ id: 'n2', title: 'Backslash', format: 'DOCX', href: '/\\evil.example/a.docx' }).href,
    ).toBeUndefined();
    expect(
      toFolderFile({ id: 'n3', title: 'Safe Rulebook — Rulebook', format: 'PDF', href: '/files/r.pdf' }).href,
    ).toBe('/files/r.pdf');
    expect(
      toFolderFile({
        id: 'n4',
        title: 'Supabase Notice',
        format: 'PDF',
        href: 'https://lcrbreoqpperthyyxqvj.supabase.co/storage/v1/object/public/official-documents/a.pdf',
      }).href,
    ).toBe(
      'https://lcrbreoqpperthyyxqvj.supabase.co/storage/v1/object/public/official-documents/a.pdf',
    );
  });
});
