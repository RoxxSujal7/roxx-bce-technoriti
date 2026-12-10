import { Component, lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import './App.scss';
import TitleJumbotron from './components/Title_Jumbotron';
import SliderSection from './components/slider_section';
import BigSideHeading from './components/big_side_heading';
import { getAboutUsText, about_college_text } from './content/about_us';
import Faq from './components/Faq';
import { homepage_subtitle } from './content/subtitle_texts';
import { HaloReel } from './components/HaloReel';
import { competitionsList, getHaloReelItems, mergeCompetitionsWithDb } from './content/events';
import { fetchPublicCompetitionsCatalog } from './lib/supabaseClient';
import ButtonWithIcon from './components/ui/ButtonWithIcon';
import { ThemedGravityStars } from './components/ui/themed-gravity-stars';
import { useAuth } from './context/AuthContext';
import { useMotion } from './context/MotionContext';
import bceLogo from './assets/bce-logo.webp';

const HeroCarousel = lazy(() => import('./components/ui/hero-carousel'));
const PHONE_MEDIA_QUERY = '(max-width: 767px)';

function getIsPhoneViewport() {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  const mql = window.matchMedia(PHONE_MEDIA_QUERY);
  return Boolean(mql?.matches);
}

class HeroCarouselErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          className="w-full rounded-2xl bg-black/80 d-flex align-items-center justify-content-center p-4 text-center"
          style={{ height: '80svh', minHeight: '24rem' }}
        >
          <ButtonWithIcon to="/events">Explore All 26 Arenas</ButtonWithIcon>
        </div>
      );
    }
    return this.props.children;
  }
}

function HaloFeaturedShowcase() {
  const { useStaticFallback } = useMotion();
  const [liveCompetitions, setLiveCompetitions] = useState(competitionsList);
  const haloItems = useMemo(() => getHaloReelItems(liveCompetitions), [liveCompetitions]);
  const heroCarouselItems = useMemo(
    () =>
      haloItems.map((item) => ({
        id: item.id,
        title: item.title,
        image: item.src,
        videoSrc: item.videoSrc || undefined,
        subtitle: item.subtitle,
        alt: item.alt,
        accent: item.bgColor,
      })),
    [haloItems],
  );
  const [activeArena, setActiveArena] = useState(haloItems[0] || null);
  const [isPhone, setIsPhone] = useState(getIsPhoneViewport);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return undefined;
    }
    const mql = window.matchMedia(PHONE_MEDIA_QUERY);
    if (!mql) return undefined;
    const update = (e) => setIsPhone(Boolean(e?.matches));
    setIsPhone(Boolean(mql.matches));
    if (typeof mql.addEventListener === 'function') {
      mql.addEventListener('change', update);
      return () => mql.removeEventListener?.('change', update);
    }
    if (typeof mql.addListener === 'function') {
      mql.addListener(update);
      return () => mql.removeListener?.(update);
    }
    return undefined;
  }, []);

  useEffect(() => {
    let mounted = true;
    fetchPublicCompetitionsCatalog()
      .then(({ data }) => {
        if (!mounted || !Array.isArray(data) || data.length === 0) return;
        const merged = mergeCompetitionsWithDb(data, { includeInactive: true });
        setLiveCompetitions(merged);
        setActiveArena((prev) => {
          const items = getHaloReelItems(merged);
          return items.find((item) => item.id === prev?.id) || items[0] || null;
        });
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  const handleActiveArenaChange = useCallback((item) => {
    setActiveArena(item);
  }, []);

  return (
    <div className="row approw halo-featured-section py-4 py-md-5">
      <div className="container-fluid px-3 px-md-5">
        <div className="d-flex justify-content-between align-items-end mb-3 mb-md-4 flex-wrap halo-featured-header">
          <div>
            <div className="halo-featured-eyebrow">
              3D Interactive Showcase
            </div>
            <h2 className="wrapper__heading" style={{ margin: 0, fontSize: "clamp(2rem, 5vw, 3.5rem)" }}>
              Featured Arenas<span className="dot_color">.</span>
            </h2>
          </div>
          <div className="mt-3 mt-md-0">
            <ButtonWithIcon to="/events">
              Explore All 26 Arenas
            </ButtonWithIcon>
          </div>
        </div>
        {isPhone || useStaticFallback ? (
          <HeroCarouselErrorBoundary>
            <Suspense
              fallback={
                <div
                  className="w-full rounded-2xl bg-black/80"
                  style={{ height: '80svh', minHeight: '24rem' }}
                  role="status"
                  aria-label="Loading featured arenas"
                />
              }
            >
              <HeroCarousel
                items={heroCarouselItems}
                autoplay={false}
                className={!isPhone && useStaticFallback ? 'hero-carousel-desktop-fallback' : undefined}
              />
            </Suspense>
          </HeroCarouselErrorBoundary>
        ) : (
          <>
            <div className="halo-stage-wrapper">
              <HaloReel
                items={haloItems}
                cardWidth={200}
                cardHeight={280}
                radiusXRatio={0.46}
                radiusYRatio={0.35}
                centerXRatio={0.04}
                spread={1.2}
                minScale={0.44}
                onActiveItemChange={handleActiveArenaChange}
                centerLabel={
                  <div style={{ textAlign: "center", pointerEvents: "none", maxWidth: "460px" }}>
                    {activeArena?.subtitle && (
                      <div
                        className="halo-center-subtitle"
                        style={{
                          fontSize: "0.85rem",
                          letterSpacing: "3px",
                          marginBottom: "8px",
                        }}
                      >
                        {activeArena.subtitle}
                      </div>
                    )}
                    <div
                      className="halo-center-title"
                      style={{
                        fontSize: "clamp(1.4rem, 3.2vw, 2.4rem)",
                        letterSpacing: "1.5px",
                        lineHeight: "1.2",
                        minHeight: "2.4em",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      {activeArena?.title || "TECHNORITI '27"}
                    </div>
                    <div
                      className="halo-center-hint"
                      style={{
                        fontSize: "0.85rem",
                        letterSpacing: "2px",
                        marginTop: "10px",
                      }}
                    >
                      26 TECHNICAL ARENAS · DRAG / SCROLL TO ROTATE
                    </div>
                  </div>
                }
              />
            </div>

            {/* Mobile Dynamic Arena Title (visible only on viewports < 640px) */}
            <div className="d-block d-sm-none text-center mt-2 mb-3 px-2">
              {activeArena?.subtitle && (
                <div className="halo-center-subtitle" style={{ fontSize: "0.72rem", letterSpacing: "2px" }}>
                  {activeArena.subtitle}
                </div>
              )}
              <h3 className="halo-center-title" style={{ margin: "4px 0" }}>
                {activeArena?.title || "TECHNORITI '27"}
              </h3>
              <div className="halo-center-hint" style={{ fontSize: "0.7rem", letterSpacing: "1.5px" }}>
                26 TECHNICAL ARENAS · SWIPE TO EXPLORE
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function App() {
  const { prizesVisible } = useAuth();
  const aboutUsContent = useMemo(() => getAboutUsText(Boolean(prizesVisible)), [prizesVisible]);

  return (
    <div className="App container-fluid appcont" >
      <div className="col appcol">
          <div className="row approw">
          <TitleJumbotron bigHeader={"TECHNORITI"} bigHeaderCaps={"'27"} collegeLabel={"Bhagalpur College Of Engineering"} subtitle={homepage_subtitle} useBrandWordmark />
          </div>
          <ThemedGravityStars count={160} className="overflow-clip">
            <div className="row approw">
            <SliderSection />
            </div>

            <HaloFeaturedShowcase />

            <div className="row approw about_us_section">
            <BigSideHeading
              heading1="About"
              heading2="Us"
              content={aboutUsContent}
              className='about_us_container'
            ></BigSideHeading>
            </div>
            <div className="row approw about_college_section">
            <BigSideHeading
              heading1="About"
              heading2="College"
              content={about_college_text}
              className='about_college_container'
              logoSrc={bceLogo}
              logoAlt="Bhagalpur College of Engineering Official Seal"
              reverse
            ></BigSideHeading>
            </div>
            <div className="row approw">
            <Faq className ='homepage_faq'/>
            </div>
            <div className='emptybox'></div>
          </ThemedGravityStars>
      </div>
      {/* <Speakers title={"Speakers"} /> */}
    </div>
  );
}

export default App;
