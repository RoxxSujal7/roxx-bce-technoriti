import React from 'react';
import { Container, Row, Col } from 'react-bootstrap';
import TitleJumbotron from '../components/Title_Jumbotron';
import ButtonWithIcon from '../components/ui/ButtonWithIcon';
import { HoloCard } from '../components/ui/holo-card';
import { ThemedGravityStars } from '../components/ui/themed-gravity-stars';
import './Sponsors.scss';

const PUBLIC_BASE = process.env.PUBLIC_URL || '';

const sponsorsList = [
  {
    name: 'CFET New Delhi',
    abbr: 'CFET',
    logo: `${PUBLIC_BASE}/partners/cfet.webp`,
    role: 'Technical & Forensics Partner',
    desc: 'Centre for Forensic Excellence & Tech — Co-organizers and official evaluation partners for the Cybersecurity Capture The Flag (CTF) challenge.',
    tier: 'TECHNICAL PATRON'
  },
  {
    name: 'HHFC Patna',
    abbr: 'HHFC',
    logo: `${PUBLIC_BASE}/partners/hhfc.jpg`,
    role: 'Patronized Cyber Security Org',
    desc: 'Premier cyber-defense collective facilitating live threat-hunting scenarios, ethical hacking drills, and digital forensics workshops.',
    tier: 'CYBER SECURITY PATRON'
  },
  {
    name: 'DST Bihar',
    abbr: 'DST',
    logo: `${PUBLIC_BASE}/partners/dst.jpg`,
    role: 'Government Patron',
    desc: 'Department of Science, Technology & Technical Education, Government of Bihar — Official institutional patron under Notice No. 2363.',
    tier: 'GOVERNMENT PATRON'
  },
  {
    name: 'Debuggerzz Club',
    abbr: 'DBG',
    logo: `${PUBLIC_BASE}/partners/debuggerzz-logo.webp`,
    role: 'Coding & Cyber Community',
    desc: 'Student technical guild powering problem curation, algorithmic judging, and real-time leaderboard infrastructure for Competitive Programming.',
    tier: 'COMMUNITY PARTNER'
  },
  {
    name: 'Campus TV & Radio',
    abbr: 'TV',
    logo: `${PUBLIC_BASE}/partners/campus-tv.jpg`,
    role: 'Media & Broadcasting Crew',
    desc: 'Official collegiate broadcast partner managing 4K multi-cam arena coverage, drone livestreaming, and student radio broadcasts.',
    tier: 'MEDIA PARTNER'
  },
  {
    name: 'ESROS Robotics',
    abbr: 'ESROS',
    logo: `${PUBLIC_BASE}/partners/esros.png`,
    role: 'Robotics Arena Engineers',
    desc: 'Industrial robotics automation firm providing certified combat arena cages, pit crew tools, and telemetry scoring for Robo Sumo Tournament & Robo Soccer.',
    tier: 'ROBOTICS ARENA PARTNER'
  }
];

const PartnerLogoBox = ({ name, abbr, logo }) => {
  const [imgError, setImgError] = React.useState(false);
  const showImage = Boolean(logo) && !imgError;
  const abbrClass =
    abbr.length >= 5
      ? 'sponsor-abbr sponsor-abbr--compact'
      : abbr.length === 4
        ? 'sponsor-abbr sponsor-abbr--medium'
        : 'sponsor-abbr';

  return (
    <div
      className={
        showImage
          ? 'sponsor-logo-box sponsor-logo-box--image rounded-3'
          : 'sponsor-logo-box rounded-3'
      }
    >
      {showImage ? (
        <img
          src={logo}
          alt={`${name} logo`}
          loading="lazy"
          className="sponsor-logo-img"
          onError={() => setImgError(true)}
        />
      ) : (
        <span className={abbrClass}>{abbr}</span>
      )}
    </div>
  );
};

const Sponsors = () => {
  return (
    <div className="sponsors-page-wrapper">
      <TitleJumbotron
        bigHeader="SPONSORS"
        bigHeaderCaps="& PARTNERS"
        subtitle="COLLABORATION NETWORK & PATRONS • TECHNORITI '27"
      />

      <ThemedGravityStars count={180}>
      <Container className="py-5">
        {/* Intro Banner */}
        <div className="sponsors-intro-banner text-center mb-5 p-4 p-md-5 rounded-4">
          <span className="section-eyebrow text-purple">COLLABORATION NETWORK</span>
          <h2 className="display-6 fw-bold text-white mb-3">Empowering The Next Generation of Engineers</h2>
          <p className="text-white-50 max-w-700 mx-auto mb-4">
            Technoriti '27 is proud to partner with leading government bodies, research centers, forensics
            institutes, and developer communities to provide national exposure and career opportunities.
          </p>
          <div className="d-flex justify-content-center">
            <ButtonWithIcon
              href="mailto:principal@bcebhagalpur.ac.in?subject=Technoriti%202027%20Sponsorship%20Inquiry"
            >
              Inquire for Sponsorship
            </ButtonWithIcon>
          </div>
        </div>

        {/* Partners Grid */}
        <Row className="gy-4 mb-5 sponsors-grid">
          {sponsorsList.map((sponsor, idx) => (
            <Col lg={4} md={6} key={idx}>
              <HoloCard
                aspect={0}
                maxTilt={12}
                foil="spectral"
                label={`${sponsor.name} — ${sponsor.tier}`}
                className="h-100"
                style={{
                  '--motiq-accent': 'var(--site-accent, #6071e4)',
                  '--motiq-secondary-accent': 'var(--site-accent-bright, #93a6ff)',
                  '--motiq-surface': 'var(--site-surface, #121115)',
                  '--motiq-surface-2': 'var(--site-card-bg, #1a1922)',
                  '--motiq-border-strong': 'var(--site-accent-border, rgba(133, 151, 247, 0.34))',
                }}
              >
                <div>
                  <div className="d-flex justify-content-between align-items-start gap-2 mb-3">
                    <PartnerLogoBox
                      name={sponsor.name}
                      abbr={sponsor.abbr}
                      logo={sponsor.logo}
                    />
                    <span className="badge sponsor-tier-badge bg-purple-subtle text-purple">{sponsor.tier}</span>
                  </div>
                  <h4 className="text-white mb-1">{sponsor.name}</h4>
                  <div className="sponsor-role text-purple small fw-bold mb-3">{sponsor.role}</div>
                  <p className="sponsor-desc text-white-50 small mb-0">{sponsor.desc}</p>
                </div>
              </HoloCard>
            </Col>
          ))}
        </Row>

        {/* Partnership Call to Action Card */}
        <div className="partner-cta-card p-4 p-md-5 rounded-4 text-center">
          <h3 className="text-white fw-bold mb-2">Become an Official Festival Partner</h3>
          <p className="text-white-50 max-w-650 mx-auto mb-4">
            Connect your brand with 1,500+ top engineering minds, innovators, and future tech leaders
            at Bihar's premier technical festival. Custom sponsorship tiers, booth spaces, and title arenas
            are available.
          </p>
          <div className="d-flex justify-content-center gap-3 flex-wrap">
            <ButtonWithIcon
              href="mailto:principal@bcebhagalpur.ac.in?subject=Technoriti%202027%20Sponsorship%20Inquiry"
            >
              Contact Principal & Convenor Desk
            </ButtonWithIcon>
            <ButtonWithIcon href="tel:9631766064">
              Call Sponsorship Lead (9631766064)
            </ButtonWithIcon>
          </div>
        </div>
      </Container>
      </ThemedGravityStars>
    </div>
  );
};

export default Sponsors;
