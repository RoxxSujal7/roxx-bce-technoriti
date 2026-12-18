import '@testing-library/jest-dom';
import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { fetchWithTimeout } from './fetchWithTimeout';
import * as supabaseClientModule from './supabaseClient';
import { ensureDeviceHeaders, __resetDeviceIdentityForTests } from './deviceIdentity';
import Downloads from '../screens/Downloads';

jest.mock('./supabaseClient', () => {
  const actual = jest.requireActual('./supabaseClient');
  let mockConfigured = true;
  return {
    __esModule: true,
    ...actual,
    get isSupabaseConfigured() {
      return mockConfigured;
    },
    __setMockConfigured: (val) => {
      mockConfigured = val;
    },
  };
});

jest.mock('../components/ui/themed-gravity-stars', () => ({
  ThemedGravityStars: ({ children }) => <div>{children}</div>,
}));
jest.mock('../components/Title_Jumbotron', () => () => <div />);
jest.mock('../components/RulebookPdfModal', () => () => null);
jest.mock('../components/ui/glass-folder-cards', () => ({
  __esModule: true,
  default: ({ files = [], onFileSelect }) => (
    <div>
      {files.map((f, idx) => (
        <button key={idx} type="button" onClick={() => onFileSelect?.(f, idx)}>
          {f.name}
        </button>
      ))}
    </div>
  ),
}));

describe('Phase 2(f): Fetch timeouts across network callers', () => {
  const origFetch = global.fetch;
  const origCreateObjectURL = global.URL.createObjectURL;
  const origRevokeObjectURL = global.URL.revokeObjectURL;

  afterEach(() => {
    global.fetch = origFetch;
    global.URL.createObjectURL = origCreateObjectURL;
    global.URL.revokeObjectURL = origRevokeObjectURL;
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  test('fetchWithTimeout aborts hanging fetch and sets TIMEOUT code, handles timeoutMs<=0 and caller abort', async () => {
    jest.useFakeTimers();
    const hangingFetch = jest.fn(
      (_input, init) =>
        new Promise((_, reject) => {
          if (init?.signal?.aborted) {
            const err = new Error('aborted');
            err.name = 'AbortError';
            reject(err);
            return;
          }
          init?.signal?.addEventListener('abort', () => {
            const err = new Error('aborted');
            err.name = 'AbortError';
            reject(err);
          });
        }),
    );

    const promise = fetchWithTimeout(hangingFetch, 'https://example.com/slow', {}, 2500);
    expect(hangingFetch).toHaveBeenCalledWith(
      'https://example.com/slow',
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );

    jest.advanceTimersByTime(2500);
    await expect(promise).rejects.toMatchObject({ name: 'AbortError', code: 'TIMEOUT' });

    // Caller abort must NOT be mislabelled with code: 'TIMEOUT'
    const externalCtrl = new AbortController();
    const abortPromise = fetchWithTimeout(hangingFetch, 'https://example.com/cancel', { signal: externalCtrl.signal }, 5000);
    externalCtrl.abort();
    const callerErr = await abortPromise.catch((e) => e);
    expect(callerErr).toMatchObject({ name: 'AbortError' });
    expect(callerErr.code).toBeUndefined();

    // Pre-aborted caller signal short-circuits without marking TIMEOUT
    const preCtrl = new AbortController();
    preCtrl.abort();
    const preErr = await fetchWithTimeout(hangingFetch, 'https://example.com/pre', { signal: preCtrl.signal }, 1000).catch((e) => e);
    expect(preErr).toMatchObject({ name: 'AbortError' });
    expect(preErr.code).toBeUndefined();

    // Non-positive timeoutMs bypasses AbortController wrapping cleanly
    const immediateFetch = jest.fn().mockResolvedValue({ ok: true });
    await expect(fetchWithTimeout(immediateFetch, 'https://example.com/ok', {}, 0)).resolves.toEqual({ ok: true });
  });

  test('guardedSupabaseFetch and ensureDeviceHeaders attach an AbortSignal to fetch calls', async () => {
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      headers: { get: () => null },
      json: async () => ({
        device_id: '11111111-1111-4111-8111-111111111111',
        device_token: 'tok',
        expires_at: Math.floor(Date.now() / 1000) + 60,
      }),
    });
    global.fetch = fetchMock;

    await supabaseClientModule.guardedSupabaseFetch('https://example.supabase.co/rest/v1/test', { method: 'GET' });
    expect(fetchMock).toHaveBeenCalledWith(
      'https://example.supabase.co/rest/v1/test',
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );

    __resetDeviceIdentityForTests();
    await ensureDeviceHeaders({
      supabaseUrl: 'https://example.supabase.co',
      supabaseAnonKey: 'anon-key',
      fetchImpl: fetchMock,
      forceRefresh: true,
    });
    const deviceInitCall = fetchMock.mock.calls.find(([url]) => String(url).includes('/functions/v1/device-init'));
    expect(deviceInitCall).toBeTruthy();
    expect(deviceInitCall[1]).toEqual(expect.objectContaining({ signal: expect.any(AbortSignal) }));
  });

  test('Downloads handleDownload passes AbortSignal and shows Retry on timeout failure', async () => {
    const timeoutErr = new Error('Request timed out. Please try again.');
    timeoutErr.name = 'AbortError';
    timeoutErr.code = 'TIMEOUT';

    jest.spyOn(supabaseClientModule, 'fetchPublicOfficialDocuments').mockResolvedValue({
      data: [
        {
          id: 'doc-timeout-1',
          title: 'Schedule DOCX',
          category: 'Notice',
          description: 'Important circular',
          file_url: 'https://cdn.example.com/schedule.docx',
          file_name: 'schedule.docx',
          format_label: 'DOCX',
          created_at: new Date().toISOString(),
        },
      ],
      error: null,
    });

    const fetchMock = jest
      .fn()
      .mockRejectedValueOnce(timeoutErr)
      .mockResolvedValueOnce({
        ok: true,
        headers: { get: () => 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' },
        blob: async () => new Blob(['docx'], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }),
      });
    global.fetch = fetchMock;
    global.URL.createObjectURL = jest.fn(() => 'blob:mock-url');
    global.URL.revokeObjectURL = jest.fn();

    render(
      <MemoryRouter>
        <Downloads />
      </MemoryRouter>,
    );

    await screen.findByRole('heading', { name: 'Schedule DOCX' });
    fireEvent.change(screen.getByRole('searchbox', { name: /Search downloadable resources/i }), {
      target: { value: 'Schedule DOCX' },
    });
    const downloadBtn = await screen.findByRole('button', { name: /^Download Schedule DOCX$/i });
    fireEvent.click(downloadBtn);

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/timed out/i);
    });
    expect(fetchMock).toHaveBeenCalledWith(
      'https://cdn.example.com/schedule.docx',
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );

    fireEvent.click(screen.getByRole('button', { name: /^Retry$/i }));
    await waitFor(() => {
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
