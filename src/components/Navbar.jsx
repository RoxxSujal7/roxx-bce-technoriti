import { useState, useEffect, useRef } from "react";
import { Link, useLocation } from "react-router-dom";
import Container from 'react-bootstrap/Container';
import Nav from 'react-bootstrap/Nav';
import Navbar from 'react-bootstrap/Navbar';
import './Navbar.scss';
import { TwitterIcon, InstagramIcon, LinkedinIcon, YoutubeIcon } from "./ui/SocialIcons";
import { Moon, Sun, Code2 } from "lucide-react";

import { TechnoritiEmblem, TechnoritiWordmark } from "./TechnoritiLogo";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";
import { prefetchRoute } from "../lib/routePrefetch";

const NavigationBar = () => {
    const [colorChange, setColorchange] = useState(false);
    const [expanded, setExpanded] = useState(false);
    const navRootRef = useRef(null);
    const { pathname } = useLocation();
    const { session, profile } = useAuth();
    const { isLight, toggleTheme } = useTheme();
    const isStaff = Boolean(profile?.is_active && ["super_admin", "admin", "coordinator"].includes(profile.role));
    const isGateStaff = Boolean(profile?.is_active && profile?.role === "gate_staff");

    const isPathActive = (target) => {
        if (target === "/") return pathname === "/";
        return pathname === target || pathname.startsWith(`${target}/`);
    };

    const closeMenu = () => setExpanded(false);
    const handleNavClick = (target) => {
        closeMenu();
        if (pathname === target) {
            window.scrollTo({ top: 0, behavior: "smooth" });
        }
    };
    const prefetchProps = (target) => ({
        onMouseEnter: () => prefetchRoute(target),
        onFocus: () => prefetchRoute(target),
        onTouchStart: () => prefetchRoute(target),
    });

    useEffect(() => {
        const changeNavbarColor = () => {
            const shouldBeSolid = window.scrollY >= 16;
            setColorchange((prev) => (prev === shouldBeSolid ? prev : shouldBeSolid));
        };

        changeNavbarColor();
        window.addEventListener('scroll', changeNavbarColor, { passive: true });
        window.addEventListener('resize', changeNavbarColor, { passive: true });

        return () => {
            window.removeEventListener('scroll', changeNavbarColor);
            window.removeEventListener('resize', changeNavbarColor);
        };
    }, []);

    useEffect(() => {
        closeMenu();
    }, [pathname]);

    useEffect(() => {
        if (!expanded) return undefined;
        const onKeyDown = (e) => {
            if (e.key === "Escape") closeMenu();
        };
        const onPointerDown = (e) => {
            if (navRootRef.current && !navRootRef.current.contains(e.target)) {
                closeMenu();
            }
        };
        document.addEventListener("keydown", onKeyDown);
        document.addEventListener("pointerdown", onPointerDown);
        return () => {
            document.removeEventListener("keydown", onKeyDown);
            document.removeEventListener("pointerdown", onPointerDown);
        };
    }, [expanded]);

    return (
        <>
            <Navbar
                ref={navRootRef}
                variant={isLight ? "light" : "dark"}
                expand="lg"
                expanded={expanded}
                onToggle={setExpanded}
                className={`${(colorChange || expanded) ? 'navbar-main navbar_black' : 'navbar-main navbar_transparent'}${expanded ? ' navbar-is-open' : ''}`}
                fixed="top"
            >
                <Container fluid className="navbar-inner-container">
                    <Navbar.Brand as={Link} to="/" onClick={() => handleNavClick("/")} className="nav-item d-flex align-items-center" id="nav-logo">
                        <TechnoritiEmblem className="navlogo me-2" ariaLabel="TECHNORITI '27 Logo" ariaHidden={false} />
                        <div className="d-flex flex-column brand-text-wrap" style={{ lineHeight: "1.05" }}>
                            <TechnoritiWordmark className="brand-wordmark" />
                            <div className="brand-subtitle-row">
                                <span className="brand-double-rule" aria-hidden="true" />
                                <span className="brand-subtitle">
                                    BCE BHAGALPUR
                                </span>
                                <span className="brand-double-rule" aria-hidden="true" />
                            </div>
                        </div>
                    </Navbar.Brand>
                    <div className="navbar-controls d-flex align-items-center gap-2 order-lg-last">
                        <button
                            type="button"
                            onClick={toggleTheme}
                            className="navbar-theme-toggle"
                            aria-label={isLight ? "Switch to dark mode" : "Switch to light mode"}
                            title={isLight ? "Switch to dark mode" : "Switch to light mode"}
                        >
                            {isLight ? <Moon size={17} aria-hidden="true" /> : <Sun size={17} aria-hidden="true" />}
                        </button>
                        <Navbar.Toggle aria-controls="navbarScroll" />
                    </div>
                    <Navbar.Collapse id="navbarScroll" className="navbar-drawer-collapse">
                        <div className="navbar-drawer-inner">
                            <div className="navbar-drawer-surface">
                                <Nav className="mx-lg-auto my-lg-0 nav-links-group">
                                    <Nav.Link as={Link} to="/" onClick={() => handleNavClick("/")} className={`nav-item${isPathActive("/") ? " active" : ""}`}>Home</Nav.Link>
                                    <Nav.Link as={Link} to="/events" {...prefetchProps("/events")} onClick={() => handleNavClick("/events")} className={`nav-item${isPathActive("/events") ? " active" : ""}`}>Events</Nav.Link>
                                    <Nav.Link as={Link} to="/accommodation" {...prefetchProps("/accommodation")} onClick={() => handleNavClick("/accommodation")} className={`nav-item${isPathActive("/accommodation") ? " active" : ""}`}>Accommodations</Nav.Link>
                                    <Nav.Link as={Link} to="/downloads" {...prefetchProps("/downloads")} onClick={() => handleNavClick("/downloads")} className={`nav-item${isPathActive("/downloads") ? " active" : ""}`}>Downloads</Nav.Link>
                                    <Nav.Link as={Link} to="/team" {...prefetchProps("/team")} onClick={() => handleNavClick("/team")} className={`nav-item${isPathActive("/team") ? " active" : ""}`}>Leadership</Nav.Link>
                                    <Nav.Link as={Link} to="/sponsors" {...prefetchProps("/sponsors")} onClick={() => handleNavClick("/sponsors")} className={`nav-item${isPathActive("/sponsors") ? " active" : ""}`}>Sponsors</Nav.Link>
                                    {session && <Nav.Link as={Link} to="/register" {...prefetchProps("/register")} onClick={() => handleNavClick("/register")} className={`nav-item${isPathActive("/register") ? " active" : ""}`}>Participate</Nav.Link>}
                                    {!session && <Nav.Link as={Link} to="/signin" {...prefetchProps("/signin")} onClick={() => handleNavClick("/signin")} className={`nav-item${isPathActive("/signin") ? " active" : ""}`}>Sign In</Nav.Link>}
                                    {session && <Nav.Link as={Link} to="/dashboard" {...prefetchProps("/dashboard")} onClick={() => handleNavClick("/dashboard")} className={`nav-item${isPathActive("/dashboard") ? " active" : ""}`}>Dashboard</Nav.Link>}
                                    {isStaff && <Nav.Link as={Link} to="/admin" {...prefetchProps("/admin")} onClick={() => handleNavClick("/admin")} className={`nav-item nav-item-admin${isPathActive("/admin") ? " active" : ""}`}>Admin</Nav.Link>}
                                    {isGateStaff && <Nav.Link as={Link} to="/staff" {...prefetchProps("/staff")} onClick={() => handleNavClick("/staff")} className={`nav-item nav-item-admin${isPathActive("/staff") ? " active" : ""}`}>Staff</Nav.Link>}
                                </Nav>
                                <div className="navbar-drawer-footer d-flex align-items-center justify-content-between gap-2">
                                    <div className="d-flex align-items-center navbar-social-group">
                                        <span className="nav-icons">
                                            <a href="https://twitter.com/bce_bhagalpur" target="_blank" rel="noopener noreferrer" title="Twitter / X" aria-label="Twitter / X">
                                                <TwitterIcon style={{ fontSize: "1.3em" }} className='navbar-social-icons' />
                                            </a>
                                        </span>
                                        <span className="nav-icons">
                                            <a href="https://instagram.com/bcebhagalpur_official" target="_blank" rel="noopener noreferrer" title="Instagram" aria-label="Instagram">
                                                <InstagramIcon style={{ fontSize: "1.3em" }} className='navbar-social-icons' />
                                            </a>
                                        </span>
                                        <span className="nav-icons">
                                            <a href="https://linkedin.com/in/bhagalpur-college-of-engineering-897354228" target="_blank" rel="noopener noreferrer" title="LinkedIn" aria-label="LinkedIn">
                                                <LinkedinIcon style={{ fontSize: "1.3em" }} className='navbar-social-icons' />
                                            </a>
                                        </span>
                                        <span className="nav-icons">
                                            <a href="https://www.youtube.com/@bcebhagalpurofficial" target="_blank" rel="noopener noreferrer" title="YouTube" aria-label="YouTube">
                                                <YoutubeIcon style={{ fontSize: "1.3em" }} className='navbar-social-icons' />
                                            </a>
                                        </span>
                                    </div>
                                    <Link
                                        to="/developers"
                                        {...prefetchProps("/developers")}
                                        onClick={() => handleNavClick("/developers")}
                                        className={`navbar-mobile-dev-btn d-lg-none${isPathActive("/developers") ? " active" : ""}`}
                                    >
                                        <Code2 size={15} aria-hidden="true" />
                                        <span>Developers</span>
                                    </Link>
                                </div>
                            </div>
                        </div>
                    </Navbar.Collapse>
                </Container>
            </Navbar>
        </>
    );
};

export default NavigationBar;
