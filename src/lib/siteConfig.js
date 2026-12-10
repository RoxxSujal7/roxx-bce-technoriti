const DEFAULT_PUBLIC_SITE_URL = 'https://technoritibce.in';

/**
 * Resolves the canonical public site URL without trailing slash:
 * 1) Explicit REACT_APP_SITE_URL env var (e.g. https://technoritibce.in)
 * 2) Active browser origin when hosted on a non-local domain
 * 3) Default production deployment URL fallback
 */
export function getPublicSiteUrl() {
  const configured = String(process.env.REACT_APP_SITE_URL || '').trim().replace(/\/+$/, '');
  if (configured) return configured;
  if (typeof window !== 'undefined' && window.location?.origin) {
    const origin = window.location.origin.replace(/\/+$/, '');
    if (!/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)) {
      return origin;
    }
  }
  return DEFAULT_PUBLIC_SITE_URL;
}

export const PUBLIC_SITE_URL = getPublicSiteUrl();
export const STAFF_EMAIL_DOMAIN = 'technoritibce.in';
