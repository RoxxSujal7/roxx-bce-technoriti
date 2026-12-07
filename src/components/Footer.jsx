import React, { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { Container } from "react-bootstrap";
import { ChevronDown } from "lucide-react";
import { InstagramIcon, LinkedinIcon, TwitterIcon, YoutubeIcon } from "./ui/SocialIcons";
import HalftoneWordmarkFooter from "./ui/halftone-wordmark-footer";
import { useTheme } from "../context/ThemeContext";
import { useAuth } from "../context/AuthContext";
import { isRegistrationOpen } from "../lib/supabaseClient";
import { prefetchRoute } from "../lib/routePrefetch";
import { DEVELOPERS_LIST } from "../content/developers";
import "./Footer.scss";

const ADMIN_STAFF_ROLES = new Set(["super_admin", "admin", "coordinator"]);

const Footer = () => {
  const { isLight } = useTheme();
  const { session, profile } = useAuth();
  const isSignedIn = Boolean(session);
  const isStaff = Boolean(
    isSignedIn &&
      profile?.is_active === true &&
      ADMIN_STAFF_ROLES.has(profile?.role)
  );
  const registrationOpen = isRegistrationOpen();
  const { pathname } = useLocation();
  const [devMenuOpen, setDevMenuOpen] = useState(false);
  const [halftoneDotGap, setHalftoneDotGap] = useState(() => {
    if (typeof window === "undefined") return 6;
    if (window.innerWidth <= 480) return 4;
    if (window.innerWidth <= 991) return 5;
    return 6;
  });

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return undefined;
    const mqPhone = window.matchMedia("(max-width: 480px)");
    const mqTablet = window.matchMedia("(max-width: 991px)");
    const updateGap = () => {
      const next = mqPhone.matches ? 4 : mqTablet.matches ? 5 : 6;
      setHalftoneDotGap((prev) => (prev === next ? prev : next));
    };
    updateGap();
    mqPhone.addEventListener?.("change", updateGap);
    mqTablet.addEventListener?.("change", updateGap);
    return () => {
      mqPhone.removeEventListener?.("change", updateGap);
      mqTablet.removeEventListener?.("change", updateGap);
    };
  }, []);
  const scrollToTop = () => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const handleFooterNavClick = (targetPath) => {
    if (pathname === targetPath) {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };
  const prefetchProps = (targetPath) => ({
    onMouseEnter: () => prefetchRoute(targetPath),
    onFocus: () => prefetchRoute(targetPath),
    onTouchStart: () => prefetchRoute(targetPath),
  });

  return (
    <footer className="technoriti-footer" id="festivalFooter">
      <Container fluid="xl" className="footer-container">
        <div className="footer-main-row">
          {/* Column 1: Static Logo Wordmark & Institutional Legacy */}
          <div className="footer-col footer-brand-col">
            <Link to="/" className="footer-brand-link" aria-label="Technoriti '27 Home">
              <svg
                className="footer-technoriti-logo"
                viewBox="0 0 544 44"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
                role="img"
                aria-label="TECHNORITI '27"
              >
                {/* TECHNORITI */}
                <path className="footer-wordmark-stroke" d="M 4 6 H 34 M 19 6 V 38" />
                <path className="footer-wordmark-stroke" d="M 48 6 H 78 M 48 22 H 78 M 48 38 H 78" />
                <path className="footer-wordmark-stroke" d="M 124 10 C 119 6 113 6 106 6 C 96 6 92 12 92 22 C 92 32 96 38 106 38 C 113 38 119 38 124 34" />
                <path className="footer-wordmark-stroke" d="M 139 6 V 38 M 171 6 V 38 M 139 22 H 171" />
                <path className="footer-wordmark-stroke" d="M 187 38 V 6 L 219 38 V 6" />
                <circle className="footer-wordmark-stroke" cx="251" cy="22" r="16" />
                <circle className="footer-wordmark-accent" cx="251" cy="22" r="3.8" />
                <path className="footer-wordmark-stroke" d="M 283 6 H 304 C 313 6 316 10 316 14 C 316 18 313 22 304 22 H 283 M 299 22 L 315 38" />
                <path className="footer-wordmark-stroke" d="M 332 6 V 38" />
                <path className="footer-wordmark-stroke" d="M 346 6 H 376 M 361 6 V 38" />
                <path className="footer-wordmark-stroke" d="M 390 6 V 38" />
                {/* '27 */}
                <path className="footer-wordmark-accent" d="M 420 4.5 C 423.5 4.5 424.5 7.5 421 12.5 L 419 12.5 C 420.2 9 419.5 7.5 418.5 6.5 Z" />
                <path className="footer-wordmark-stroke" d="M 440 12 C 440 7 445 6 454 6 C 463 6 468 8 468 14 C 468 20 461 22 452 23 C 443 24 440 27 440 34 V 38 H 469" />
                <path className="footer-wordmark-stroke" d="M 482 6 H 512 L 490 38" />
                <circle className="footer-wordmark-dot" cx="528" cy="34.5" r="4" />
              </svg>
            </Link>

            <div className="footer-inst-info">
              <h3 className="inst-college-title">Bhagalpur College of Engineering</h3>
              <p className="inst-college-meta">
                Estd. 1960 • BCE Campus Sabour, Bhagalpur, Bihar – 813210
              </p>
              <div className="inst-contact-desk">
                <span className="desk-prefix">Official Desk:</span>
                <a href="mailto:technoriti@bcebhagalpur.ac.in" className="desk-mail-link">
                  technoriti@bcebhagalpur.ac.in
                </a>
              </div>
            </div>
          </div>

          {/* Column 2: Festival Portal */}
          <div className="footer-col footer-nav-col">
            <h4 className="footer-col-heading">Festival Portal</h4>
            <ul className="footer-links-list">
              <li><Link to="/" onClick={() => handleFooterNavClick("/")}>Home</Link></li>
              <li><Link to="/about" {...prefetchProps("/about")} onClick={() => handleFooterNavClick("/about")}>About Technoriti</Link></li>
              <li><Link to="/events" {...prefetchProps("/events")} onClick={() => handleFooterNavClick("/events")}>26 Competition Arenas</Link></li>
              <li><Link to="/accommodation" {...prefetchProps("/accommodation")} onClick={() => handleFooterNavClick("/accommodation")}>Campus Accommodation</Link></li>
              <li><Link to="/sponsors" {...prefetchProps("/sponsors")} onClick={() => handleFooterNavClick("/sponsors")}>Sponsors & Partners</Link></li>
              <li><Link to="/team" {...prefetchProps("/team")} onClick={() => handleFooterNavClick("/team")}>Steering Committee</Link></li>
              <li className="footer-dev-item">
                <button
                  type="button"
                  className="footer-dev-toggle"
                  aria-expanded={devMenuOpen}
                  aria-controls="footer-developers-menu"
                  onClick={() => setDevMenuOpen((prev) => !prev)}
                >
                  <span>Developers</span>
                  <ChevronDown
                    size={15}
                    aria-hidden="true"
                    className={`footer-dev-chevron${devMenuOpen ? " is-open" : ""}`}
                  />
                </button>
                {devMenuOpen && (
                  <ul id="footer-developers-menu" className="footer-dev-submenu">
                    <li>
                      <Link
                        to="/developers"
                        {...prefetchProps("/developers")}
                        onClick={() => handleFooterNavClick("/developers")}
                        className="footer-dev-all-link"
                      >
                        Developers Hub →
                      </Link>
                    </li>
                    {DEVELOPERS_LIST.map((dev) => (
                      <li key={dev.id}>
                        <Link
                          to={dev.route}
                          {...prefetchProps(dev.route)}
                          onClick={() => handleFooterNavClick(dev.route)}
                          className="footer-dev-sublink"
                        >
                          <span className="footer-dev-title-line">
                            <span className="footer-dev-slot">{dev.slotLabel}:</span>{" "}
                            <span className="footer-dev-name">{dev.name}</span>
                          </span>
                          <span className="footer-dev-role">{dev.bracketRole}</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            </ul>
          </div>

          {/* Column 3: Participant Desk */}
          <div className="footer-col footer-nav-col">
            <h4 className="footer-col-heading">Participant Desk</h4>
            <ul className="footer-links-list">
              {isSignedIn ? (
                <>
                  <li><Link to="/register" {...prefetchProps("/register")} onClick={() => handleFooterNavClick("/register")}>Event Participation</Link></li>
                  <li><Link to="/dashboard" {...prefetchProps("/dashboard")} onClick={() => handleFooterNavClick("/dashboard")}>Delegate Dashboard</Link></li>
                  {isStaff && (
                    <li><Link to="/admin" {...prefetchProps("/admin")} onClick={() => handleFooterNavClick("/admin")}>Admin Desk</Link></li>
                  )}
                </>
              ) : (
                <>
                  {registrationOpen && (
                    <>
                      <li><Link to="/register" {...prefetchProps("/register")} onClick={() => handleFooterNavClick("/register")}>Event Registration</Link></li>
                      <li><Link to="/signup" {...prefetchProps("/signup")} onClick={() => handleFooterNavClick("/signup")}>Create Account</Link></li>
                    </>
                  )}
                  <li><Link to="/signin" {...prefetchProps("/signin")} onClick={() => handleFooterNavClick("/signin")}>Participant Sign In</Link></li>
                  <li><Link to="/admin-login" {...prefetchProps("/admin-login")} onClick={() => handleFooterNavClick("/admin-login")}>Admin Login</Link></li>
                </>
              )}
              <li><Link to="/faq" {...prefetchProps("/faq")} onClick={() => handleFooterNavClick("/faq")}>Hospitality FAQs</Link></li>
              <li><Link to="/contact" {...prefetchProps("/contact")} onClick={() => handleFooterNavClick("/contact")}>Helpline & Contacts</Link></li>
            </ul>
          </div>

          {/* Column 4: Connect & Helpline */}
          <div className="footer-col footer-connect-col">
            <h4 className="footer-col-heading">Connect & Helpline</h4>
            <div className="footer-social-icons">
              <a
                href="https://linkedin.com/in/bhagalpur-college-of-engineering-897354228"
                target="_blank"
                rel="noopener noreferrer"
                className="social-btn"
                aria-label="LinkedIn"
              >
                <LinkedinIcon />
              </a>
              <a
                href="https://instagram.com/bcebhagalpur_official"
                target="_blank"
                rel="noopener noreferrer"
                className="social-btn"
                aria-label="Instagram"
              >
                <InstagramIcon />
              </a>
              <a
                href="https://twitter.com/bce_bhagalpur"
                target="_blank"
                rel="noopener noreferrer"
                className="social-btn"
                aria-label="Twitter / X"
              >
                <TwitterIcon />
              </a>
              <a
                href="https://www.youtube.com/@bcebhagalpurofficial"
                target="_blank"
                rel="noopener noreferrer"
                className="social-btn"
                aria-label="YouTube"
              >
                <YoutubeIcon />
              </a>
            </div>

            <div className="footer-warden-box">
              <div className="warden-item">
                <span className="warden-label">Boys Hostel Helpline:</span>
                <a href="tel:7004618331" className="warden-tel">+91 70046 18331</a>
              </div>
              <div className="warden-item">
                <span className="warden-label">Girls Hostel Helpline:</span>
                <a href="tel:7321018753" className="warden-tel">+91 73210 18753</a>
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Horizontal Bar: Separator & Legal Notice */}
        <div className="footer-bottom-divider">
          <p className="footer-copyright-text">
            © 2027 TECHNORITI, BCE Bhagalpur. All Rights Reserved. • East India's Premier Technical Festival •{' '}
            <Link to="/policies" {...prefetchProps("/policies")} onClick={() => handleFooterNavClick("/policies")} className="footer-nav-link d-inline">Policies &amp; Privacy</Link>
          </p>
          <button type="button" className="footer-top-btn" onClick={scrollToTop}>
            Back to top ↑
          </button>
        </div>
      </Container>

      {/* Very Bottom: Decorative Interactive Halftone Wordmark */}
      <div className="footer-halftone-bottom-wrap">
        <HalftoneWordmarkFooter
          wordmark="technoriti 27"
          label=""
          meta=""
          columns={[]}
          backToTop={false}
          palette={
            isLight
              ? { background: "#faf8fc", ink: "#1b1424", warm: "#9300a8" }
              : { background: "#000000", ink: "#F0EBF3", warm: "#BE00D7" }
          }
          dotGap={halftoneDotGap}
          radius={85}
          crop={0}
          grain={0.35}
          interactive={true}
          fontWeight={800}
          height="calc(96px + 16vw)"
          className="footer-bottom-halftone-canvas"
        />
      </div>
    </footer>
  );
};

export default Footer;
