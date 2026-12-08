import React, { useMemo } from 'react';
import { Container } from 'react-bootstrap';
import { Link } from 'react-router-dom';
import TitleJumbotron from '../components/Title_Jumbotron';
import CinematicList from '../components/CinematicList';
import { ThemedGravityStars } from '../components/ui/themed-gravity-stars';
import { useAuth } from '../context/AuthContext';
import { isRegistrationOpen } from '../lib/supabaseClient';
import { getVisibleFaqs } from '../content/faq';

const FaqPage = () => {
  const { session, registrationOpen: ctxRegOpen, prizesVisible } = useAuth();
  const registrationOpen = typeof ctxRegOpen === 'boolean' ? ctxRegOpen : isRegistrationOpen();
  const showPrizes = Boolean(prizesVisible);
  const faqItems = useMemo(
    () =>
      getVisibleFaqs(showPrizes).map((faq, idx) => ({
        id: faq.id || String(idx + 1).padStart(2, '0'),
        title: faq.question,
        location: faq.category || 'GENERAL',
        answer: <p>{faq.answer}</p>,
      })),
    [showPrizes]
  );

  return (
    <div
      className="faq-page-wrapper"
      style={{
        backgroundColor: 'var(--site-bg, #000000)',
        color: 'var(--site-fg, #ffffff)',
        minHeight: '100vh',
        paddingBottom: '80px',
        transition: 'background-color 520ms cubic-bezier(0.22, 1, 0.36, 1), color 520ms cubic-bezier(0.22, 1, 0.36, 1)',
      }}
    >
      <TitleJumbotron
        bigHeader="Frequently"
        bigHeaderCaps="Asked Questions"
        subtitle={
          showPrizes
            ? 'Answers on eligibility, competitions, prizes, and campus stay.'
            : 'Answers on eligibility, competitions, registration, and campus stay.'
        }
      />

      <ThemedGravityStars count={180}>
        <Container className="py-4 py-md-5 px-3" style={{ maxWidth: '1000px' }}>
          <div className="mb-4 text-center">
            <span
              style={{
                color: 'var(--site-accent, #BE00D7)',
                fontWeight: 700,
                letterSpacing: '2px',
                fontSize: '0.78rem',
                textTransform: 'uppercase',
              }}
            >
              Festival Help Center
            </span>
            <h2 className="display-6 fw-bold text-white mt-1">
              Participant Guide &amp; FAQs
            </h2>
          </div>

          <CinematicList items={faqItems} variant="faq" />

          <div className="text-center mt-5">
            <p className="text-white-50 small mb-3">
              Still have a question about events, stay, or group bookings?
            </p>
            <div className="d-flex justify-content-center gap-2 flex-wrap">
              <Link to="/contact" className="btn btn-outline-light rounded-pill px-4">
                Contact Helpline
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
                className="btn btn-purple rounded-pill px-4"
                style={{ backgroundColor: 'var(--site-accent, #BE00D7)', color: '#fff', border: 'none' }}
              >
                {session
                  ? registrationOpen
                    ? 'Participate Now'
                    : 'Open Dashboard'
                  : registrationOpen
                    ? 'Register Now'
                    : 'Participant Sign In'}
              </Link>
            </div>
          </div>
        </Container>
      </ThemedGravityStars>
    </div>
  );
};

export default FaqPage;
