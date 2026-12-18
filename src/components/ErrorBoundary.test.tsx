import React from 'react';
import '@testing-library/jest-dom';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import QRCode from 'qrcode';
import { ErrorBoundary } from './ErrorBoundary';
import EntryPassPrintModal from './EntryPassPrintModal';

jest.mock('qrcode', () => ({
  __esModule: true,
  default: {
    toDataURL: jest.fn(),
  },
}));

describe('ErrorBoundary', () => {
  let consoleErrorSpy: jest.SpyInstance;

  beforeEach(() => {
    consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    (QRCode.toDataURL as jest.Mock).mockResolvedValue('data:image/png;base64,test');
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
  });

  function ThrowingChild({ shouldThrow }: { shouldThrow: boolean }) {
    if (shouldThrow) {
      throw new Error('boom');
    }
    return <div>Healthy child</div>;
  }

  test('renders fallback with Reload, Retry, and Close and resets cleanly', () => {
    const onReload = jest.fn();
    const onRetry = jest.fn();
    const onClose = jest.fn();

    let shouldThrow = true;
    const DynamicChild = () => <ThrowingChild shouldThrow={shouldThrow} />;

    const { rerender } = render(
      <ErrorBoundary
        resetKey="route-1"
        title="Page crashed"
        description="Please reload."
        onReload={onReload}
        onRetry={() => {
          shouldThrow = false;
          onRetry();
        }}
        onClose={onClose}
      >
        <DynamicChild />
      </ErrorBoundary>,
    );

    expect(screen.getByRole('alert')).toHaveTextContent('Page crashed');
    fireEvent.click(screen.getByRole('button', { name: 'Reload' }));
    expect(onReload).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Healthy child')).toBeInTheDocument();

    // Verify resetKey resets a subsequent error cleanly
    shouldThrow = true;
    rerender(
      <ErrorBoundary resetKey="route-2">
        <DynamicChild />
      </ErrorBoundary>,
    );
    expect(screen.getByRole('alert')).toBeInTheDocument();

    shouldThrow = false;
    rerender(
      <ErrorBoundary resetKey="route-3">
        <DynamicChild />
      </ErrorBoundary>,
    );
    expect(screen.getByText('Healthy child')).toBeInTheDocument();
  });

  test('EntryPassPrintModal handles missing delegate/arenas safely and catches render failures', async () => {
    const onClose = jest.fn();

    render(
      <EntryPassPrintModal
        passData={{
          passCode: 'TR27-ABC1234567',
          totalFeeInr: 250,
          stayLabel: 'No Stay',
        }}
        onClose={onClose}
      />,
    );

    expect(screen.getByText(/Official Entry Pass Preview/i)).toBeInTheDocument();
    expect(screen.getByText('Registered Delegate')).toBeInTheDocument();
    expect(screen.getByText(/Registered Competitions & Schedule \(0\)/i)).toBeInTheDocument();
    await waitFor(() => {
      expect(QRCode.toDataURL).toHaveBeenCalled();
    });

    // Pass malformed non-object member entry so EntryPassPrintSheet throws inside Modal.Body
    const consoleErrBefore = consoleErrorSpy.mock.calls.length;
    render(
      <EntryPassPrintModal
        passData={{
          passCode: 'TR27-CRASH00001',
          totalFeeInr: 250,
          stayLabel: 'No Stay',
          teamSize: 2,
          members: [{ payment_status: 'VERIFIED', full_name: { invalidChild: true } as unknown as string }],
        }}
        onClose={onClose}
      />,
    );

    expect(screen.getByRole('alert')).toHaveTextContent(/Unable to render entry pass/i);
    expect(screen.getByRole('button', { name: 'Reload' })).toBeInTheDocument();
    expect(consoleErrorSpy.mock.calls.length).toBeGreaterThan(consoleErrBefore);
    const closeBtns = screen.getAllByRole('button', { name: /Close Pass Preview/i });
    fireEvent.click(closeBtns[closeBtns.length - 1]);
    expect(onClose).toHaveBeenCalled();
  });
});
