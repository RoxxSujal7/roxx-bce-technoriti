import React, { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { Container } from "react-bootstrap";
import { ChevronDown } from "lucide-react";
import { InstagramIcon, LinkedinIcon, TwitterIcon, YoutubeIcon } from "./ui/SocialIcons";
import HalftoneWordmarkFooter from "./ui/halftone-wordmark-footer";
import { TechnoritiEmblem, TechnoritiWordmark } from "./TechnoritiLogo";
import { useTheme } from "../context/ThemeContext";
import { useAuth } from "../context/AuthContext";
import { isRegistrationOpen } from "../lib/supabaseClient";
import { prefetchRoute } from "../lib/routePrefetch";
import { DEVELOPERS_LIST } from "../content/developers";
import "./Footer.scss";

const Footer = () => {
  const { isLight } = useTheme();
  const { session, registrationOpen: ctxRegOpen } = useAuth();
  const isSignedIn = Boolean(session);
  const registrationOpen = typeof ctxRegOpen === "boolean" ? ctxRegOpen : isRegistrationOpen();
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
          {/* Column 1: Final Emblem + Wordmark & Institutional Info */}
          <div className="footer-col footer-brand-col">
            <Link to="/" className="footer-brand-link" aria-label="Technoriti '27 Home">
              <div className="footer-brand-lockup">
                <TechnoritiEmblem className="footer-emblem-mark" />
                <TechnoritiWordmark className="footer-technoriti-logo" />
              </div>
            </Link>

            <div className="footer-inst-info">
              <h3 className="inst-college-title">Bhagalpur College of Engineering</h3>
              <p className="inst-college-meta">
                Estd. 1960 • BCE Campus Sabour, Bhagalpur, Bihar – 813210
              </p>
              <div className="inst-website-list">
                <div className="inst-contact-desk">
                  <span className="desk-prefix">College Website:</span>
                  <a
                    href="https://www.bcebhagalpur.ac.in/"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="desk-mail-link"
                  >
                    www.bcebhagalpur.ac.in
                  </a>
                </div>
                <div className="inst-contact-desk">
                  <span className="desk-prefix">College Journal:</span>
                  <a
                    href="https://journal.bcebhagalpur.ac.in/ojd-database1"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="desk-mail-link"
                  >
                    journal.bcebhagalpur.ac.in/ojd-database1
                  </a>
                </div>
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
                </>
              )}
              <li><Link to="/faq" {...prefetchProps("/faq")} onClick={() => handleFooterNavClick("/faq")}>Hospitality FAQs</Link></li>
              <li><Link to="/contact" {...prefetchProps("/contact")} onClick={() => handleFooterNavClick("/contact")}>Helpline & Contacts</Link></li>
              <li><Link to="/admin-login?redirect=/admin" {...prefetchProps("/admin-login")} onClick={() => handleFooterNavClick("/admin-login")}>Admin Panel</Link></li>
              <li><Link to="/staff" {...prefetchProps("/staff")} onClick={() => handleFooterNavClick("/staff")}>Staff Attendance</Link></li>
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
          wordmark="Technoriti 27"
          label=""
          meta=""
          columns={[]}
          backToTop={false}
          palette={
            isLight
              ? { background: "#faf8fc", ink: "#1b1424", warm: "#4338ca" }
              : { background: "#000000", ink: "#F0EBF3", warm: "#6071e4" }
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
