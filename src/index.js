import React, { Suspense, lazy } from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import reportWebVitals from './reportWebVitals';
import { Routes, Route, HashRouter, useLocation } from 'react-router-dom';
import NavigationBar from './components/Navbar';
import Footer from './components/Footer';
import IntroOverlay from './components/IntroOverlay';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { MotionProvider } from './context/MotionContext';

import "bootstrap/dist/css/bootstrap.min.css";
import './tailwind.css';
import './index.scss';

const Events = lazy(() => import('./screens/Events'));
const EventTimeline = lazy(() => import('./screens/EventTimeline'));
const Team = lazy(() => import('./screens/Team'));
const Auth = lazy(() => import('./screens/Auth'));
const About = lazy(() => import('./screens/About'));
const Accommodation = lazy(() => import('./screens/Accommodation'));
const Sponsors = lazy(() => import('./screens/Sponsors'));
const Register = lazy(() => import('./screens/Register'));
const FaqPage = lazy(() => import('./screens/FaqPage'));
const Contact = lazy(() => import('./screens/Contact'));
const Dashboard = lazy(() => import('./screens/Dashboard'));
const Admin = lazy(() => import('./screens/Admin'));
const AdminLogin = lazy(() => import('./screens/AdminLogin'));
const Legal = lazy(() => import('./screens/Legal'));
const Downloads = lazy(() => import('./screens/Downloads'));

const ADMIN_STAFF_ROLES = new Set(['super_admin', 'admin', 'coordinator']);

function RouteFallback() {
  return (
    <div
      role="status"
      className="d-flex align-items-center justify-content-center"
      style={{
        minHeight: '60vh',
        backgroundColor: 'var(--site-bg, #000000)',
        color: 'var(--site-fg, #ffffff)',
      }}
    >
      <span>Loading...</span>
    </div>
  );
}

function AppLayout() {
  const location = useLocation();
  const { configured, loading, session, profile } = useAuth();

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
  const [disableIntro] = React.useState(
    () => isAuthPage || location.pathname === '/admin'
  );

  return (
    <MotionProvider initialIntroStage={disableIntro ? 'done' : 'playing'}>
      <div className={!isStaffPortal ? 'site-public-shell' : undefined}>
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
        {!isAuthPage && !isStaffPortal && <NavigationBar />}
        <main id="main-content" tabIndex={-1}>
          <Suspense fallback={<RouteFallback />}>
            <Routes>
              <Route path="/" element={<App />} />
              <Route path="/about" element={<About />} />
              <Route path="/events" element={<Events />} />
              <Route path="/events/timeline" element={<EventTimeline />} />
              <Route path="/accommodation" element={<Accommodation />} />
              <Route path="/sponsors" element={<Sponsors />} />
              <Route path="/team" element={<Team />} />
              <Route path="/faq" element={<FaqPage />} />
              <Route path="/contact" element={<Contact />} />
              <Route path="/policies" element={<Legal />} />
              <Route path="/downloads" element={<Downloads />} />
              <Route path="/register" element={<Register />} />
              <Route path="/signin" element={<Auth />} />
              <Route path="/signup" element={<Auth />} />
              <Route path="/admin-login" element={<AdminLogin />} />
              <Route path="/dashboard" element={<Dashboard />} />
              <Route path="/admin" element={<Admin />} />
              <Route path="*" element={<App />} />
            </Routes>
          </Suspense>
        </main>
        {!isAuthPage && !isStaffPortal && <Footer />}
      </div>
    </MotionProvider>
  );
}

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(
  <React.StrictMode>
    <HashRouter>
      <ThemeProvider>
        <AuthProvider>
          <AppLayout />
        </AuthProvider>
      </ThemeProvider>
    </HashRouter>
  </React.StrictMode>
);

reportWebVitals();
