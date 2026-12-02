import React from "react";
import { Link } from "react-router-dom";
import { Container } from "react-bootstrap";
import { AiFillInstagram, AiFillYoutube } from "react-icons/ai";
import { BsLinkedin } from "react-icons/bs";
import { FaTwitter } from "react-icons/fa";
import HalftoneWordmarkFooter from "./ui/halftone-wordmark-footer";
import { useTheme } from "../context/ThemeContext";
import "./Footer.scss";

const Footer = () => {
  const { isLight } = useTheme();
  const scrollToTop = () => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  return (
    <footer className="technoriti-footer" id="festivalFooter">
      <Container fluid="xl" className="footer-container">
        <div className="footer-main-row">
          {/* Column 1: Static Logo Wordmark & Institutional Legacy */}
          <div className="footer-col footer-brand-col">
            <Link to="/" className="footer-brand-link" aria-label="Technoriti '26 Home">
              <svg
                className="footer-technoriti-logo"
                viewBox="0 0 544 44"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
                aria-hidden="true"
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
                {/* '26 */}
                <path className="footer-wordmark-accent" d="M 420 4.5 C 423.5 4.5 424.5 7.5 421 12.5 L 419 12.5 C 420.2 9 419.5 7.5 418.5 6.5 Z" />
                <path className="footer-wordmark-stroke" d="M 440 12 C 440 7 445 6 454 6 C 463 6 468 8 468 14 C 468 20 461 22 452 23 C 443 24 440 27 440 34 V 38 H 469" />
                <path className="footer-wordmark-stroke" d="M 511 10 C 507 6 501 6 495 6 C 486 6 482 12 482 22 C 482 32 486 38 497 38 C 507 38 512 33 512 27 C 512 21 507 19 497 19 C 489 19 484 21 482 25" />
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
              <li><Link to="/">Home</Link></li>
              <li><Link to="/about">About Technoriti</Link></li>
              <li><Link to="/events">29 Competition Arenas</Link></li>
              <li><Link to="/accommodation">Campus Accommodation</Link></li>
              <li><Link to="/sponsors">Sponsors & Partners</Link></li>
              <li><Link to="/team">Steering Committee</Link></li>
            </ul>
          </div>

          {/* Column 3: Participant Desk */}
          <div className="footer-col footer-nav-col">
            <h4 className="footer-col-heading">Participant Desk</h4>
            <ul className="footer-links-list">
              <li><Link to="/register">Event Registration</Link></li>
              <li><Link to="/dashboard">Delegate Dashboard</Link></li>
              <li><Link to="/signin">Participant Sign In</Link></li>
              <li><Link to="/signup">Create Account</Link></li>
              <li><Link to="/admin-login">Admin Login</Link></li>
              <li><Link to="/faq">Hospitality FAQs</Link></li>
              <li><Link to="/contact">Helpline & Contacts</Link></li>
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
                <BsLinkedin aria-hidden="true" />
              </a>
              <a
                href="https://instagram.com/bcebhagalpur_official"
                target="_blank"
                rel="noopener noreferrer"
                className="social-btn"
                aria-label="Instagram"
              >
                <AiFillInstagram aria-hidden="true" />
              </a>
              <a
                href="https://twitter.com/bce_bhagalpur"
                target="_blank"
                rel="noopener noreferrer"
                className="social-btn"
                aria-label="Twitter / X"
              >
                <FaTwitter aria-hidden="true" />
              </a>
              <a
                href="https://www.youtube.com/@bcebhagalpurofficial"
                target="_blank"
                rel="noopener noreferrer"
                className="social-btn"
                aria-label="YouTube"
              >
                <AiFillYoutube aria-hidden="true" />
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
            © 2026 TECHNORITI, BCE Bhagalpur. All Rights Reserved. • East India's Premier Technical Festival •{' '}
            <Link to="/policies" className="footer-nav-link d-inline">Policies &amp; Privacy</Link>
          </p>
          <button type="button" className="footer-top-btn" onClick={scrollToTop}>
            Back to top ↑
          </button>
        </div>
      </Container>

      {/* Very Bottom: Decorative Interactive Halftone Wordmark */}
      <div className="footer-halftone-bottom-wrap">
        <HalftoneWordmarkFooter
          as="div"
          wordmark="Technoriti '26"
          label=""
          meta=""
          columns={[]}
          backToTop={false}
          palette={
            isLight
              ? { background: "#f4f1f8", ink: "#1b1424", warm: "#9300a8" }
              : { background: "#000000", ink: "#F0EBF3", warm: "#BE00D7" }
          }
          dotGap={6}
          radius={85}
          crop={0}
          grain={0.35}
          interactive={true}
          fontWeight={800}
          height="180px"
          className="footer-bottom-halftone-canvas"
        />
      </div>
    </footer>
  );
};

export default Footer;
