import { useState, useEffect } from "react";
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
    const { session, profile } = useAuth();
    const { isLight, toggleTheme } = useTheme();
    const isStaff = Boolean(profile?.is_active && ["super_admin", "admin", "coordinator"].includes(profile.role));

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

    return (
        <>
            <Navbar variant={isLight ? "light" : "dark"} expand="lg" className={colorChange ? 'navbar-main navbar_black' : 'navbar-main navbar_transparent'} fixed="top">
                <Container fluid className="navbar-inner-container">
                    <Navbar.Brand href="#/" className="nav-item d-flex align-items-center" id="nav-logo">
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
                    <div className="navbar-controls d-flex align-items-center gap-2 order-md-last">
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
                            className="me-auto my-2 my-lg-0"
                            navbarScroll
                        >
                            <Nav.Link href="#/" className="nav-item">Home</Nav.Link>
                            <Nav.Link href="#/events" className="nav-item">Events</Nav.Link>
                            <Nav.Link href="#/team" className="nav-item">Leadership</Nav.Link>
                            <Nav.Link href={session ? "#/register" : "#/signup"} className="nav-item">Register</Nav.Link>
                            {!session && <Nav.Link href="#/signin" className="nav-item">Sign In</Nav.Link>}
                            {session && <Nav.Link href="#/dashboard" className="nav-item">Dashboard</Nav.Link>}
                            {isStaff && <Nav.Link href="#/admin" className="nav-item nav-item-admin">Admin</Nav.Link>}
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
