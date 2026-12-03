import { useState, useEffect } from "react";
import { useLocation } from "react-router-dom";
import Container from 'react-bootstrap/Container';
import Nav from 'react-bootstrap/Nav';
import Navbar from 'react-bootstrap/Navbar';
import './Navbar.scss';
import { BsInstagram, BsLinkedin } from "react-icons/bs";
import { FaTwitter, FaYoutube } from "react-icons/fa";
import { isMobile } from "react-device-detect";
import { Moon, Sun } from "lucide-react";

import logo from "../assets/synergy-nav.svg";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";

const NavigationBar = () => {
    const [colorChange, setColorchange] = useState(false);
    const [expanded, setExpanded] = useState(false);
    const { pathname } = useLocation();
    const { session, profile } = useAuth();
    const { isLight, toggleTheme } = useTheme();
    const isStaff = Boolean(profile?.is_active && ["super_admin", "admin", "coordinator"].includes(profile.role));

    const isPathActive = (target) => {
        if (target === "/") return pathname === "/";
        return pathname === target || pathname.startsWith(`${target}/`);
    };

    const closeMenu = () => setExpanded(false);

    useEffect(() => {
        const changeNavbarColor = () => {
            if (window.scrollY >= 80 || isMobile || window.innerWidth <= 767) {
                setColorchange(true);
            } else {
                setColorchange(false);
            }
        };

        changeNavbarColor();
        window.addEventListener('scroll', changeNavbarColor);
        window.addEventListener('resize', changeNavbarColor);

        return () => {
            window.removeEventListener('scroll', changeNavbarColor);
            window.removeEventListener('resize', changeNavbarColor);
        };
    }, []);

    useEffect(() => {
        closeMenu();
    }, [pathname]);

    return (
        <>
            <Navbar
                variant={isLight ? "light" : "dark"}
                expand="lg"
                expanded={expanded}
                onToggle={setExpanded}
                className={colorChange ? 'navbar-main navbar_black' : 'navbar-main navbar_transparent'}
                fixed="top"
            >
                <Container fluid className="navbar-inner-container">
                    <Navbar.Brand href="#/" onClick={closeMenu} className="nav-item d-flex align-items-center" id="nav-logo">
                        <img src={logo} className="navlogo me-2" alt="TECHNORITI '27 Logo" />
                        <div className="d-flex flex-column brand-text-wrap" style={{ lineHeight: "1.1" }}>
                            <span className="brand-title">
                                TECHNORITI <span className="brand-year">'27</span>
                            </span>
                            <span className="brand-subtitle">
                                BCE BHAGALPUR
                            </span>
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
                    <Navbar.Collapse id="navbarScroll">
                        <Nav
                            className="mx-lg-auto my-2 my-lg-0 nav-links-group"
                            navbarScroll
                        >
                            <Nav.Link href="#/" onClick={closeMenu} className={`nav-item${isPathActive("/") ? " active" : ""}`}>Home</Nav.Link>
                            <Nav.Link href="#/events" onClick={closeMenu} className={`nav-item${isPathActive("/events") ? " active" : ""}`}>Events</Nav.Link>
                            <Nav.Link href="#/accommodation" onClick={closeMenu} className={`nav-item${isPathActive("/accommodation") ? " active" : ""}`}>Accommodations</Nav.Link>
                            <Nav.Link href="#/downloads" onClick={closeMenu} className={`nav-item${isPathActive("/downloads") ? " active" : ""}`}>Downloads</Nav.Link>
                            <Nav.Link href="#/team" onClick={closeMenu} className={`nav-item${isPathActive("/team") ? " active" : ""}`}>Leadership</Nav.Link>
                            <Nav.Link href={session ? "#/register" : "#/signup"} onClick={closeMenu} className={`nav-item${isPathActive("/register") || isPathActive("/signup") ? " active" : ""}`}>Register</Nav.Link>
                            {!session && <Nav.Link href="#/signin" onClick={closeMenu} className={`nav-item${isPathActive("/signin") ? " active" : ""}`}>Sign In</Nav.Link>}
                            {session && <Nav.Link href="#/dashboard" onClick={closeMenu} className={`nav-item${isPathActive("/dashboard") ? " active" : ""}`}>Dashboard</Nav.Link>}
                            {isStaff && <Nav.Link href="#/admin" onClick={closeMenu} className={`nav-item nav-item-admin${isPathActive("/admin") ? " active" : ""}`}>Admin</Nav.Link>}
                        </Nav>
                        <div className="d-flex align-items-center">
                            <span className="nav-icons">
                                <a href="https://twitter.com/bce_bhagalpur" target="_blank" rel="noopener noreferrer" title="Twitter / X" aria-label="Twitter / X">
                                    <FaTwitter style={{ fontSize: "1.3em" }} className='navbar-social-icons' aria-hidden="true" />
                                </a>
                            </span>
                            <span className="nav-icons">
                                <a href="https://instagram.com/bcebhagalpur_official" target="_blank" rel="noopener noreferrer" title="Instagram" aria-label="Instagram">
                                    <BsInstagram style={{ fontSize: "1.3em" }} className='navbar-social-icons' aria-hidden="true" />
                                </a>
                            </span>
                            <span className="nav-icons">
                                <a href="https://linkedin.com/in/bhagalpur-college-of-engineering-897354228" target="_blank" rel="noopener noreferrer" title="LinkedIn" aria-label="LinkedIn">
                                    <BsLinkedin style={{ fontSize: "1.3em" }} className='navbar-social-icons' aria-hidden="true" />
                                </a>
                            </span>
                            <span className="nav-icons">
                                <a href="https://www.youtube.com/@bcebhagalpurofficial" target="_blank" rel="noopener noreferrer" title="YouTube" aria-label="YouTube">
                                    <FaYoutube style={{ fontSize: "1.3em" }} className='navbar-social-icons' aria-hidden="true" />
                                </a>
                            </span>
                        </div>
                    </Navbar.Collapse>
                </Container>
            </Navbar>
        </>
    );
};

export default NavigationBar;
