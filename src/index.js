import React, { Suspense, lazy } from 'react';
import { Analytics } from '@vercel/analytics/react';
import { SpeedInsights } from '@vercel/speed-insights/react';
import ReactDOM from 'react-dom/client';
import App from './App';
import reportWebVitals from './reportWebVitals';
import { Routes, Route, BrowserRouter, useLocation } from 'react-router-dom';
import NavigationBar from './components/Navbar';
import Footer from './components/Footer';
import IntroOverlay from './components/IntroOverlay';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { MotionProvider } from './context/MotionContext';
import ErrorBoundary from './components/ErrorBoundary';
import { PublicPortalProvider } from './components/ui/portal-container';

import "bootstrap/dist/css/bootstrap.min.css";
import './tailwind.css';
import './index.scss';

import { getRouteLoader, scheduleIdleRoutePrefetch } from './lib/routePrefetch';

const Events = lazy(getRouteLoader('/events'));
const EventTimeline = lazy(getRouteLoader('/events/timeline'));
const Team = lazy(getRouteLoader('/team'));
const DevelopersHub = lazy(getRouteLoader('/developers'));
const DeveloperSujal = lazy(getRouteLoader('/developers/sujal'));
const DeveloperAashutosh = lazy(getRouteLoader('/developers/aashutosh'));
const Auth = lazy(getRouteLoader('/signin'));
const About = lazy(getRouteLoader('/about'));
const Accommodation = lazy(getRouteLoader('/accommodation'));
const Sponsors = lazy(getRouteLoader('/sponsors'));
const Register = lazy(getRouteLoader('/register'));
const FaqPage = lazy(getRouteLoader('/faq'));
const Contact = lazy(getRouteLoader('/contact'));
const Dashboard = lazy(getRouteLoader('/dashboard'));
const Admin = lazy(getRouteLoader('/admin'));
const AdminLogin = lazy(getRouteLoader('/admin-login'));
const Legal = lazy(getRouteLoader('/policies'));
const Downloads = lazy(getRouteLoader('/downloads'));
const PdfDemo =
  process.env.NODE_ENV === 'development' ? lazy(() => import('./screens/PdfDemo')) : null;
const VerifyPass = lazy(() => import('./screens/VerifyPass'));
const StaffAttendance = lazy(() => import('./screens/StaffAttendance'));
const StaffList = lazy(() => import('./screens/StaffList'));
const NotFound = lazy(() => import('./screens/NotFound'));

const ADMIN_STAFF_ROLES = new Set(['super_admin', 'admin', 'coordinator']);

function RouteFallback() {
  return (
    <div
      role="status"
      aria-label="Loading page"
      style={{
        minHeight:
          typeof CSS !== 'undefined' &&
          typeof CSS.supports === 'function' &&
          CSS.supports('min-height', '100svh')
            ? '100svh'
            : '100vh',
        backgroundColor: 'var(--site-bg, #000000)',
      }}
    />
  );
}

export function AppLayout() {
  const location = useLocation();
  const { configured, loading, session, profile } = useAuth();

  React.useEffect(() => {
    return scheduleIdleRoutePrefetch();
  }, []);

  React.useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return undefined;
    const isNarrowOrCoarse = () =>
      window.innerWidth <= 991 ||
      (typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches);

    let scrollTimer = null;
    const ensureFocusedVisible = () => {
      if (!isNarrowOrCoarse()) return;
      const active = document.activeElement;
      if (!active || !(active instanceof HTMLElement)) return;
      const tag = active.tagName;
      if (tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT') return;
      if (active.getAttribute('type') === 'checkbox' || active.getAttribute('type') === 'radio') return;

      if (scrollTimer) window.clearTimeout(scrollTimer);
      scrollTimer = window.setTimeout(() => {
        const rect = active.getBoundingClientRect();
        const vvHeight = window.visualViewport?.height || window.innerHeight;
        if (rect.top < 78 || rect.bottom > vvHeight - 24) {
          try {
            active.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'smooth' });
          } catch {
            active.scrollIntoView(false);
          }
        }
      }, 140);
    };

    const vv = window.visualViewport;
    document.addEventListener('focusin', ensureFocusedVisible, true);
    vv?.addEventListener('resize', ensureFocusedVisible);

    return () => {
      if (scrollTimer) window.clearTimeout(scrollTimer);
      document.removeEventListener('focusin', ensureFocusedVisible, true);
      vv?.removeEventListener('resize', ensureFocusedVisible);
    };
  }, []);

  React.useLayoutEffect(() => {
    try {
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    } catch {
      window.scrollTo(0, 0);
    }
    if (document.documentElement) document.documentElement.scrollTop = 0;
    if (document.body) document.body.scrollTop = 0;
  }, [location.pathname, location.search]);
  const isAuthPage =
    location.pathname === '/signin' ||
    location.pathname === '/signup' ||
    location.pathname === '/admin-login';
  const isStaffPortal =
    location.pathname === '/admin' &&
    configured &&
    !loading &&
    Boolean(session && profile?.is_active && ADMIN_STAFF_ROLES.has(profile?.role));
  const isPublicPortalScope = !isStaffPortal && location.pathname !== '/admin';
  const [publicPortalContainer, setPublicPortalContainer] = React.useState(null);
  const isStaffScannerRoute =
    location.pathname === '/staff' || location.pathname === '/staff/list';
  const isSujalDevPage = location.pathname === '/developers/sujal';
  const [disableIntro] = React.useState(
    () =>
      isAuthPage ||
      location.pathname === '/admin' ||
      location.pathname.startsWith('/verify') ||
      location.pathname.startsWith('/staff') ||
      location.pathname.startsWith('/developers')
  );

  return (
    <MotionProvider initialIntroStage={disableIntro ? 'done' : 'playing'}>
      <div className={!isStaffPortal ? 'site-public-shell' : undefined}>
        <PublicPortalProvider container={isPublicPortalScope ? publicPortalContainer : null}>
        <IntroOverlay disabled={disableIntro} />
        <a
          href="#main-content"
          className="skip-to-content"
          onClick={(e) => {
            e.preventDefault();
            const el = document.getElementById('main-content');
            el?.focus();
            el?.scrollIntoView();
          }}
        >
          Skip to main content
        </a>
        {!isAuthPage && !isStaffPortal && !isSujalDevPage && <NavigationBar />}
        <main id="main-content" tabIndex={-1}>
          <div key={location.pathname} className="route-transition-shell">
            <ErrorBoundary
              resetKey={`${location.pathname}${location.search}`}
              title="Unable to load this page"
              description="Please reload the page to continue."
            >
              <Suspense fallback={<RouteFallback />}>
                <Routes>
                  <Route path="/" element={<App />} />
                  <Route path="/about" element={<About />} />
                  <Route path="/events" element={<Events />} />
                  <Route path="/events/timeline" element={<EventTimeline />} />
                  <Route path="/accommodation" element={<Accommodation />} />
                  <Route path="/sponsors" element={<Sponsors />} />
                  <Route path="/team" element={<Team />} />
                  <Route path="/developers" element={<DevelopersHub />} />
                  <Route path="/developers/sujal" element={<DeveloperSujal />} />
                  <Route path="/developers/aashutosh" element={<DeveloperAashutosh />} />
                  <Route path="/developers/*" element={<DevelopersHub />} />
                  <Route path="/faq" element={<FaqPage />} />
                  <Route path="/contact" element={<Contact />} />
                  <Route path="/policies" element={<Legal />} />
                  <Route path="/downloads" element={<Downloads />} />
                  {process.env.NODE_ENV === 'development' && PdfDemo && (
                    <Route path="/pdf-demo" element={<PdfDemo />} />
                  )}
                  <Route path="/register" element={<Register />} />
                  <Route path="/signin" element={<Auth />} />
                  <Route path="/signup" element={<Auth />} />
                  <Route path="/admin-login" element={<AdminLogin />} />
                  <Route path="/dashboard" element={<Dashboard />} />
                  <Route path="/dashboard/edit/:registrationId" element={<Dashboard />} />
                  <Route path="/verify/:code" element={<VerifyPass />} />
                  <Route path="/verify" element={<VerifyPass />} />
                  <Route path="/staff" element={<StaffAttendance />} />
                  <Route path="/staff/list" element={<StaffList />} />
                  <Route path="/admin" element={<Admin />} />
                  <Route path="/404" element={<NotFound />} />
                  <Route path="*" element={<NotFound />} />
                </Routes>
              </Suspense>
            </ErrorBoundary>
          </div>
        </main>
        {!isAuthPage && !isStaffPortal && !isStaffScannerRoute && <Footer />}
        {isPublicPortalScope && <div ref={setPublicPortalContainer} data-public-portal-root="" />}
        </PublicPortalProvider>
      </div>
    </MotionProvider>
  );
}

function normalizeLegacyHashRoute() {
  if (typeof window === 'undefined' || typeof window.history?.replaceState !== 'function') return;
  const { pathname, hash } = window.location;
  if (
    pathname === '/' &&
    hash.startsWith('#/') &&
    !hash.startsWith('#//') &&
    !/^#\/?(?:access_token|refresh_token|error|error_code|error_description|type=(?:recovery|magiclink|signup))=/i.test(hash)
  ) {
    try {
      window.history.replaceState({}, document.title, hash.slice(1));
    } catch {
      // Ignore malformed hash URLs so app boot is not blocked
    }
  }
}

normalizeLegacyHashRoute();

const rootElement = typeof document !== 'undefined' ? document.getElementById('root') : null;
if (rootElement) {
  const root = ReactDOM.createRoot(rootElement);
  root.render(
    <React.StrictMode>
      <ErrorBoundary
        title="Something went wrong"
        description="Please reload the page to continue."
      >
        <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
          <ThemeProvider>
            <AuthProvider>
              <AppLayout />
              <Analytics />
              <SpeedInsights />
            </AuthProvider>
          </ThemeProvider>
        </BrowserRouter>
      </ErrorBoundary>
    </React.StrictMode>
  );

  reportWebVitals();

  if ('serviceWorker' in navigator && process.env.NODE_ENV === 'production') {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js').catch((e) => console.error('SW failed', e));
    });
  }
}
