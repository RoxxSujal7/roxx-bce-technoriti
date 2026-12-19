import React, { useState } from 'react';
import { Container, Row, Col } from 'react-bootstrap';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { isRegistrationOpen } from '../lib/supabaseClient';
import TitleJumbotron from '../components/Title_Jumbotron';
import LeaderMorphCard from '../components/LeaderMorphCard';
import { leadershipSections, noticeAttribution } from '../content/teams';
import { ThemedGravityStars } from '../components/ui/themed-gravity-stars';
import './About.scss';

const FEATURED_SECTION_IDS = new Set(['patron', 'co-patrons', 'convenors', 'co-convenors']);

const About = () => {
  const { session, registrationOpen: ctxRegOpen, prizesVisible } = useAuth();
  const registrationOpen = typeof ctxRegOpen === 'boolean' ? ctxRegOpen : isRegistrationOpen();
  const showPrizes = Boolean(prizesVisible);
  const [openMorphId, setOpenMorphId] = useState(null);
  const patronSections = (leadershipSections || []).filter((sec) =>
    FEATURED_SECTION_IDS.has(sec?.id),
  );
  return (
    <div className="about-page-wrapper">
      <TitleJumbotron
        bigHeader="ABOUT"
        bigHeaderCaps="TECHNORITI"
        subtitle="EAST INDIA'S PREMIER TECHNICAL FESTIVAL • BCE BHAGALPUR"
      />

      <ThemedGravityStars count={180}>
      <Container className="py-5">
        {/* Notice 2363 Banner */}
        <div className="official-notice-banner mb-5 p-4 rounded-3">
          <div className="d-flex align-items-center gap-3 mb-2 flex-wrap">
            <span className="badge bg-purple-glow">OFFICIAL NOTICE NO. 2363</span>
            <span className="text-white-50 text-uppercase letter-spacing-1">
              Govt. of Bihar • Dept. of Science, Technology & Technical Education
            </span>
          </div>
          <h2 className="notice-title">
            Festival Leadership & Steering Committee // Technoriti '27
          </h2>
          <p className="notice-dates text-purple mb-0">
            Festival Month: February 2027 • Bhagalpur College of Engineering Campus
          </p>
        </div>

        {/* Narrative & Institutional Heritage */}
        <Row className="gy-4 mb-5 align-items-center">
          <Col lg={7}>
            <div className="about-narrative pe-lg-4">
              <span className="section-eyebrow text-purple">ESTD. 1960 • CAMPUS HERITAGE</span>
              <h2 className="display-6 fw-bold text-white mb-3">
                A Confluence of Engineering, Robotics & Pure Innovation
              </h2>
              <p className="text-white-50 lead fs-6 mb-3">
                Bhagalpur College of Engineering (BCE Bhagalpur), established in 1960, stands as one of the
                oldest and most revered technical institutions in Bihar. Operating under the Department of
                Science, Technology & Technical Education, Government of Bihar, BCE has fostered decades of
                technological leadership and research excellence.
              </p>
              <p className="text-white-50 fs-6 mb-4">
                <strong>TECHNORITI '27</strong> is East India’s premier inter-collegiate technical festival,
                bringing together over 1,500 innovators across robotics arenas, cyber forensics hackathons,
                aerospace design, coding marathons, and core structural engineering competitions.
              </p>
              <div className="d-flex gap-3 flex-wrap">
                <Link to="/events" className="btn btn-purple px-4 py-2">
                  Explore 26 Arenas <span aria-hidden="true">➔</span>
                </Link>
                <Link
                  to={
                    session
                      ? registrationOpen
                        ? '/register'
                        : '/dashboard'
                      : registrationOpen
                        ? '/register'
                        : '/signin'
                  }
                  className="btn btn-outline-light px-4 py-2 d-inline-flex align-items-center"
                  style={{ minHeight: '44px' }}
                >
                  {session
                    ? registrationOpen
                      ? 'Participate Now'
                      : 'Open Dashboard'
                    : registrationOpen
                      ? 'Register for Festival'
                      : 'Participant Sign In'}
                </Link>
              </div>
            </div>
          </Col>
          <Col lg={5}>
            <div className="stats-box-grid p-4 rounded-4">
              <Row className="g-3 text-center">
                <Col xs={6}>
                  <div className="stat-card p-3 rounded-3">
                    <h3 className="stat-number">1960</h3>
                    <p className="stat-label">BCE Estd. Legacy</p>
                  </div>
                </Col>
                <Col xs={6}>
                  <div className="stat-card p-3 rounded-3">
                    <h3 className="stat-number">26</h3>
                    <p className="stat-label">Tech Competitions</p>
                  </div>
                </Col>
                <Col xs={6}>
                  <div className="stat-card p-3 rounded-3">
                    <h3 className="stat-number">{showPrizes ? '₹1L+' : '5'}</h3>
                    <p className="stat-label">{showPrizes ? 'Prize Pool' : 'Arena Categories'}</p>
                  </div>
                </Col>
                <Col xs={6}>
                  <div className="stat-card p-3 rounded-3">
                    <h3 className="stat-number">1500+</h3>
                    <p className="stat-label">Innovators Expected</p>
                  </div>
                </Col>
              </Row>
            </div>
          </Col>
        </Row>

        {/* Festival Leadership / Patrons */}
        <div className="leadership-section mt-5 pt-3">
          <div className="text-center mb-5">
            <span className="section-eyebrow text-purple">GOVERNING BODY</span>
            <h2 className="display-6 fw-bold text-white">Institutional Patrons & Convenors</h2>
            <p className="text-white-50">Under whose visionary guidance Technoriti '27 is orchestrated</p>
          </div>

          <Row className="gy-4 justify-content-center">
            {patronSections.flatMap((section) =>
              (section.members || []).map((member, idx) => {
                const leaderId = member?.id || `${section.id}-${member?.name || idx}`;
                return (
                  <Col key={leaderId} lg={6} className="d-flex justify-content-center">
                    <LeaderMorphCard
                      member={member}
                      roleTitle={section.title || 'Leadership'}
                      noticeAttribution={noticeAttribution}
                      loading="lazy"
                      open={openMorphId === leaderId}
                      onOpenChange={(nextOpen) =>
                        setOpenMorphId((prev) =>
                          nextOpen ? leaderId : prev === leaderId ? null : prev,
                        )
                      }
                    />
                  </Col>
                );
              }),
            )}
          </Row>
        </div>
      </Container>
      </ThemedGravityStars>
    </div>
  );
};

export default About;
