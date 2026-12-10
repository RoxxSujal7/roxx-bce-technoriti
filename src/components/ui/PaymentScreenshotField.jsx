import React, { useEffect, useRef, useState } from 'react';
import { Button, Spinner } from 'react-bootstrap';
import { callEdgeFunction, supabase } from '../../lib/supabaseClient';
import { compressPaymentScreenshot, formatByteSize } from '../../lib/imageCompression';

/**
 * Signs an upload slot with `submit-utr` and uploads a compressed payment screenshot
 * directly into the private `payment-screenshots` bucket.
 */
export async function uploadPaymentScreenshot({ targetType, targetId, compressed }) {
  if (!supabase) {
    throw new Error('Storage client is not configured.');
  }
  const prep = await callEdgeFunction('submit-utr', {
    method: 'POST',
    body: {
      action: 'prepare_upload',
      target_type: targetType,
      target_id: targetId,
      mime_type: compressed.mimeType,
      size_bytes: compressed.compressedBytes,
    },
  });

  const bucket = prep?.bucket || 'payment-screenshots';
  const uploadPath = prep?.path;
  const uploadToken = prep?.token;
  if (!uploadPath || !uploadToken) {
    throw new Error('Could not obtain a signed screenshot upload URL.');
  }

  const { error: uploadErr } = await supabase.storage
    .from(bucket)
    .uploadToSignedUrl(uploadPath, uploadToken, compressed.file || compressed.blob, {
      contentType: compressed.mimeType,
      upsert: false,
    });

  if (uploadErr) {
    throw new Error(uploadErr.message || 'Screenshot upload failed. Please try again.');
  }

  return uploadPath;
}

/**
 * Compresses, uploads, and attaches a payment screenshot to an existing
 * registration or member record (usable even after UTR submission).
 */
export async function attachPaymentScreenshot({ targetType, targetId, compressed }) {
  const path = await uploadPaymentScreenshot({ targetType, targetId, compressed });
  const attachRes = await callEdgeFunction('submit-utr', {
    method: 'POST',
    body: {
      action: 'attach_screenshot',
      target_type: targetType,
      target_id: targetId,
      screenshot_path: path,
    },
  });
  return {
    screenshot_path: attachRes?.screenshot_path || path,
    screenshot_url: attachRes?.screenshot_url || null,
    compressedBytes: compressed.compressedBytes,
    mimeType: compressed.mimeType,
  };
}

export default function PaymentScreenshotField({
  id = 'payment-screenshot-input',
  label = 'Payment Screenshot',
  helperText = '',
  value = null,
  onChange,
  existingUrl = null,
  existingLabel = 'Proof',
  onSaveStandalone = null,
  savingStandalone = false,
  onCompressingChange = null,
  disabled = false,
  compact = false,
}) {
  const inputRef = useRef(null);
  const mountedRef = useRef(true);
  const onCompressingRef = useRef(onCompressingChange);
  const [compressing, setCompressing] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const lastPreviewRef = useRef(null);

  useEffect(() => {
    onCompressingRef.current = onCompressingChange;
  }, [onCompressingChange]);

  useEffect(() => {
    const prevUrl = lastPreviewRef.current;
    const nextUrl = value?.previewUrl || null;
    if (prevUrl && prevUrl !== nextUrl && prevUrl.startsWith('blob:')) {
      URL.revokeObjectURL?.(prevUrl);
    }
    lastPreviewRef.current = nextUrl;
  }, [value]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      onCompressingRef.current?.(false);
      if (lastPreviewRef.current && lastPreviewRef.current.startsWith('blob:')) {
        URL.revokeObjectURL?.(lastPreviewRef.current);
      }
    };
  }, []);

  const handleFileChange = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setErrorMsg('');
    setCompressing(true);
    onCompressingRef.current?.(true);
    try {
      const compressed = await compressPaymentScreenshot(file);
      if (!mountedRef.current) {
        if (compressed?.previewUrl?.startsWith('blob:')) {
          URL.revokeObjectURL?.(compressed.previewUrl);
        }
        return;
      }
      onChange?.(compressed);
    } catch (err) {
      if (mountedRef.current) {
        setErrorMsg(err?.message || 'Could not process screenshot image.');
        onChange?.(null);
      }
    } finally {
      if (mountedRef.current) {
        setCompressing(false);
        onCompressingRef.current?.(false);
        if (inputRef.current) {
          inputRef.current.value = '';
        }
      }
    }
  };

  const handleClear = () => {
    setErrorMsg('');
    onChange?.(null);
    if (inputRef.current) {
      inputRef.current.value = '';
    }
  };

  const busy = disabled || compressing || savingStandalone;

  return (
    <div className={`payment-screenshot-box ${compact ? 'is-compact' : ''}`}>
      <div className="d-flex justify-content-between align-items-center gap-2 mb-1 flex-wrap">
        <label htmlFor={id} className="small text-white fw-semibold mb-0">
          {label}
        </label>
        <span className="screenshot-format-badge">
          {value
            ? `${value.ext.toUpperCase()} • ${formatByteSize(value.compressedBytes)}`
            : 'Optional'}
        </span>
      </div>

      {helperText && (
        <p className="text-muted mb-2" style={{ fontSize: '0.74rem', lineHeight: 1.45 }}>
          {helperText}
        </p>
      )}

      <input
        ref={inputRef}
        id={id}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/heic,image/heif,image/*"
        disabled={busy}
        onChange={handleFileChange}
        className="d-none"
      />

      {!value ? (
        <div className="d-flex flex-wrap align-items-center gap-2">
          <Button
            type="button"
            variant="outline-light"
            size="sm"
            disabled={busy}
            onClick={() => inputRef.current?.click()}
            className="screenshot-pick-btn"
          >
            {compressing ? (
              <>
                <Spinner animation="border" size="sm" className="me-2" />
                Processing...
              </>
            ) : existingUrl ? (
              'Replace Screenshot'
            ) : (
              'Upload Screenshot'
            )}
          </Button>
          {existingUrl && (
            <a
              href={existingUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-sm btn-outline-info py-1 px-2"
              style={{ fontSize: '0.76rem' }}
            >
              View {existingLabel}
            </a>
          )}
        </div>
      ) : (
        <div className="payment-screenshot-preview">
          <img
            src={value.previewUrl}
            alt="Compressed payment proof preview"
            className="screenshot-thumb"
          />
          <div className="screenshot-meta">
            <div className="small text-white fw-semibold">
              Screenshot ready ({formatByteSize(value.compressedBytes)})
            </div>
            <div className="d-flex flex-wrap gap-2 mt-2">
              {typeof onSaveStandalone === 'function' && (
                <Button
                  type="button"
                  size="sm"
                  className="btn-primary-gradient py-1 px-3"
                  style={{ minHeight: '32px', fontSize: '0.78rem' }}
                  disabled={busy}
                  onClick={() => onSaveStandalone(value)}
                >
                  {savingStandalone ? 'Uploading...' : existingUrl ? 'Update Uploaded Proof' : 'Upload Screenshot Now'}
                </Button>
              )}
              <Button
                type="button"
                variant="outline-light"
                size="sm"
                style={{ minHeight: '32px', fontSize: '0.76rem', padding: '0.2rem 0.7rem' }}
                disabled={busy}
                onClick={() => inputRef.current?.click()}
              >
                Change
              </Button>
              <Button
                type="button"
                variant="outline-danger"
                size="sm"
                style={{ minHeight: '32px', fontSize: '0.76rem', padding: '0.2rem 0.7rem' }}
                disabled={busy}
                onClick={handleClear}
              >
                Remove
              </Button>
            </div>
          </div>
        </div>
      )}

      {existingUrl && !value && (
        <div className="mt-2 d-flex align-items-center gap-2 p-2 rounded border border-secondary border-opacity-25 bg-black bg-opacity-25">
          <img
            src={existingUrl}
            alt={existingLabel}
            style={{ width: 44, height: 44, objectFit: 'cover', borderRadius: 6 }}
          />
          <div className="small text-light" style={{ fontSize: '0.75rem' }}>
            <div className="fw-semibold text-success">Screenshot attached</div>
          </div>
        </div>
      )}

      {errorMsg && (
        <div className="text-danger small mt-2" style={{ fontSize: '0.78rem' }}>
          {errorMsg}
        </div>
      )}
    </div>
  );
}
